#!/usr/bin/env node
/**
 * scripts/check-app-icons.js
 *
 * Validates the Expo icon assets and (with --apply) patches app.json's tile
 * colours to match the exported artwork.
 *
 * It exists because the two mistakes that break an icon build are both
 * invisible in a design tool:
 *
 *   1. ALPHA IN THE iOS ICON. App Store Connect rejects a binary whose
 *      AppIcon has an alpha channel (ITMS-90717). All three assets in this
 *      repo currently carry one.
 *   2. ANDROID SAFE ZONE. adaptiveIcon.foregroundImage is masked to a circle
 *      or squircle by the launcher: only the central ~66% survives. Export the
 *      full tile as the foreground and Android crops the corners AND paints
 *      backgroundColor behind it, so the mark ends up cropped and double-tiled.
 *
 * No image libraries are installed here, so this decodes PNG directly: parse
 * IHDR, inflate the concatenated IDATs, reverse the per-scanline filters.
 * Supports bit depth 8, non-interlaced, colour types 0/2/3/4/6 — which covers
 * every design-tool export.
 *
 *   node scripts/check-app-icons.js            # report only
 *   node scripts/check-app-icons.js --apply    # also patch app.json colours
 */
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const ROOT = path.resolve(__dirname, '..');
const APP_JSON = path.join(ROOT, 'mobile', 'app.json');
const A = (f) => path.join(ROOT, 'mobile', 'assets', f);

function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, ihdr = null, idat = [], plte = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0), height: data.readUInt32BE(4),
        depth: data[8], colorType: data[9], interlace: data[12],
      };
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!ihdr) throw new Error('no IHDR');
  if (ihdr.depth !== 8) throw new Error(`bit depth ${ihdr.depth} unsupported (need 8)`);
  if (ihdr.interlace !== 0) throw new Error('interlaced PNG unsupported');

  const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const ch = CHANNELS[ihdr.colorType];
  if (!ch) throw new Error(`colour type ${ihdr.colorType} unsupported`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const { width: w, height: h } = ihdr;
  const stride = w * ch;
  const out = Buffer.alloc(stride * h);

  // Reverse the per-scanline filter (PNG spec 9.2). `a` = left pixel,
  // `b` = pixel above, `c` = above-left.
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= ch ? prev[i - ch] : 0;
      let v = src[i];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      cur[i] = v & 0xff;
    }
  }

  // Normalise everything to RGBA so callers need no branching.
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let r, g, bl, al = 255;
    if (ihdr.colorType === 6) { [r, g, bl, al] = out.subarray(i * 4, i * 4 + 4); }
    else if (ihdr.colorType === 2) { [r, g, bl] = out.subarray(i * 3, i * 3 + 3); }
    else if (ihdr.colorType === 0) { r = g = bl = out[i]; }
    else if (ihdr.colorType === 4) { r = g = bl = out[i * 2]; al = out[i * 2 + 1]; }
    else if (ihdr.colorType === 3) {
      const idx = out[i];
      r = plte[idx * 3]; g = plte[idx * 3 + 1]; bl = plte[idx * 3 + 2];
      if (trns && idx < trns.length) al = trns[idx];
    }
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = bl; rgba[i * 4 + 3] = al;
  }
  return { width: w, height: h, colorType: ihdr.colorType, rgba };
}

const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('');
const px = (img, x, y) => {
  const i = (y * img.width + x) * 4;
  return [img.rgba[i], img.rgba[i + 1], img.rgba[i + 2], img.rgba[i + 3]];
};

function analyse(file) {
  const img = decodePng(fs.readFileSync(file));
  const { width: w, height: h } = img;
  let minA = 255, transparent = 0;
  for (let i = 3; i < img.rgba.length; i += 4) {
    const a = img.rgba[i];
    if (a < minA) minA = a;
    if (a < 255) transparent++;
  }
  // Content bounding box = anything not fully transparent.
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px(img, x, y)[3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const corners = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(([x, y]) => px(img, x, y));
  // These are DIFFERENT things and ITMS-90717 is about the first:
  //   hasAlphaChannel   - the PNG stores an alpha sample per pixel (type 4/6)
  //   hasTransparency   - some pixel is actually not fully opaque
  // An all-opaque RGBA export still CONTAINS an alpha channel, which is what
  // App Store Connect objects to, so checking min-alpha alone misses it.
  const hasAlphaChannel = img.colorType === 4 || img.colorType === 6;
  return { img, w, h, minA, hasAlphaChannel, hasTransparency: minA < 255,
           transparentPct: (transparent / (w * h)) * 100, box: { x0, y0, x1, y1 }, corners };
}

const problems = [];
const report = [];

function checkIcon(file) {
  const r = analyse(file);
  report.push(`  icon.png            ${r.w}x${r.h}  colourType:${r.img.colorType}  alphaChannel:${r.hasAlphaChannel ? 'YES' : 'no'}  transparentPixels:${r.hasTransparency ? `yes (${r.transparentPct.toFixed(1)}%)` : 'no'}`);
  if (r.w !== 1024 || r.h !== 1024) problems.push(`icon.png must be 1024x1024, got ${r.w}x${r.h}`);
  if (r.hasAlphaChannel) problems.push('icon.png CONTAINS an alpha channel (PNG colour type ' + r.img.colorType + '). App Store Connect rejects an app icon that has one even when every pixel is opaque (ITMS-90717). Export as 24-bit RGB with no alpha.');
  if (r.hasTransparency) problems.push('icon.png also has genuinely transparent pixels — the iOS icon must be full-bleed opaque.');
  const [c0, c1, c2, c3] = r.corners;
  const same = [c1, c2, c3].every((c) => Math.abs(c[0] - c0[0]) < 10 && Math.abs(c[1] - c0[1]) < 10 && Math.abs(c[2] - c0[2]) < 10);
  if (!same || c0[3] < 250) problems.push('icon.png corners are not a uniform opaque colour — the rounded corners look pre-baked. iOS applies its own mask, so a pre-rounded icon gets dark corner halos.');
  report.push(`  tile colour         ${hex(c0[0], c0[1], c0[2])}  (sampled from all four corners)`);
  return hex(c0[0], c0[1], c0[2]);
}

function checkAdaptive(file) {
  const r = analyse(file);
  report.push(`  adaptive-icon.png   ${r.w}x${r.h}  colourType:${r.img.colorType}  alphaChannel:${r.hasAlphaChannel ? 'yes' : 'NO'}  transparentPixels:${r.hasTransparency ? 'yes' : 'NO'}`);
  if (r.w !== 1024 || r.h !== 1024) problems.push(`adaptive-icon.png must be 1024x1024, got ${r.w}x${r.h}`);
  if (!r.hasTransparency) problems.push('adaptive-icon.png is fully opaque — the Android foreground layer must be transparent with only the mark on it, or the launcher crops the tile and paints backgroundColor behind it.');
  // Android keeps the central 66%: 1024 * 0.66 => inset of ~174px each side.
  const inset = Math.round(r.w * 0.17);
  const safe = { x0: inset, y0: inset, x1: r.w - inset, y1: r.h - inset };
  const fits = r.box.x0 >= safe.x0 && r.box.y0 >= safe.y0 && r.box.x1 <= safe.x1 && r.box.y1 <= safe.y1;
  report.push(`  content box         ${r.box.x0},${r.box.y0} -> ${r.box.x1},${r.box.y1}   safe zone ${safe.x0},${safe.y0} -> ${safe.x1},${safe.y1}  ${fits ? 'FITS' : 'OVERFLOWS'}`);
  if (!fits) problems.push('adaptive-icon.png artwork leaves the Android safe zone — it will be cropped by round/squircle launcher masks. Scale the mark to ~60-66% of the canvas, centred.');
}

const ICON = A('icon.png'), ADAPTIVE = A('adaptive-icon.png');
let tile = null;
try { tile = checkIcon(ICON); } catch (e) { problems.push(`icon.png: ${e.message}`); }
try { checkAdaptive(ADAPTIVE); } catch (e) { problems.push(`adaptive-icon.png: ${e.message}`); }

console.log(report.join('\n'));
console.log();
if (problems.length) {
  console.log(`${problems.length} problem(s):`);
  problems.forEach((p, i) => console.log(`  ${i + 1}. ${p}`));
} else {
  console.log('No problems.');
}

if (APPLY && tile) {
  const j = JSON.parse(fs.readFileSync(APP_JSON, 'utf8'));
  const before = { primaryColor: j.expo.primaryColor, adaptive: j.expo.android?.adaptiveIcon?.backgroundColor };
  j.expo.primaryColor = tile;
  if (j.expo.android?.adaptiveIcon) j.expo.android.adaptiveIcon.backgroundColor = tile;
  fs.writeFileSync(APP_JSON, JSON.stringify(j, null, 2) + '\n');
  console.log(`\napp.json patched:`);
  console.log(`  primaryColor                     ${before.primaryColor} -> ${tile}`);
  console.log(`  android.adaptiveIcon.background  ${before.adaptive} -> ${tile}`);
}

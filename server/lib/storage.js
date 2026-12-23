// server/lib/storage.js
// Object storage for user uploads.
//
// WHY THIS EXISTS: uploads previously went to /tmp/uploads on Vercel, which is
// per-instance and ephemeral — every photo a user shared would disappear within
// minutes, silently. Cloudflare R2 is S3-compatible, has a generous free tier
// and, importantly for an image-heavy social app, charges no egress.
//
// Falls back to local disk when R2 isn't configured, so local development
// works with no credentials. The fallback refuses to run in production, because
// silently writing to ephemeral storage is exactly the bug this replaces.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('../config');

const BUCKET = process.env.R2_BUCKET || '';
const ACCOUNT = process.env.R2_ACCOUNT_ID || '';
const KEY_ID = process.env.R2_ACCESS_KEY_ID || '';
const SECRET = process.env.R2_SECRET_ACCESS_KEY || '';
// Public base for serving objects: an r2.dev domain or your own CDN hostname.
const PUBLIC_BASE = (process.env.R2_PUBLIC_BASE || '').replace(/\/$/, '');

const useR2 = !!(BUCKET && ACCOUNT && KEY_ID && SECRET);

if (!useR2 && config.isProd) {
  console.error(
    '[storage] R2 is not configured in production. Uploads would be written to ' +
      'ephemeral disk and lost. Set R2_BUCKET, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, ' +
      'R2_SECRET_ACCESS_KEY and R2_PUBLIC_BASE.'
  );
}

let client = null;
function s3() {
  if (client) return client;
  const { S3Client } = require('@aws-sdk/client-s3');
  client = new S3Client({
    region: 'auto',
    endpoint: `https://${ACCOUNT}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: KEY_ID, secretAccessKey: SECRET },
  });
  return client;
}

// Resolved lazily: __dirname does not exist in the Workers bundle, and this
// path is only ever used by the local-disk development fallback.
//
// Anchored to this file, not to process.cwd(). It used to be
// cwd/server/uploads, which is right only when the server is started from the
// repo root; `npm run server` starts it from server/, so uploads went to
// server/server/uploads where nothing served them.
function localUploadDir() {
  if (process.env.UPLOAD_DIR) return process.env.UPLOAD_DIR;
  return typeof __dirname !== 'undefined'
    ? path.join(__dirname, '..', 'uploads')
    : path.join(process.cwd(), 'server', 'uploads');
}

// The directories that must be mounted at /uploads for local files to load.
// A key is stored at <root>/<key>, and keys carry their own "uploads/"
// (routes/upload.js), so /uploads/u/1/x.jpg lives at <root>/uploads/u/1/x.jpg.
// Serving <root> itself at /uploads - as index.js did - looked for
// <root>/u/1/x.jpg, and every locally uploaded photo was a 404. <root> stays
// mounted second for keys stored without the prefix.
function localStaticDirs() {
  const root = localUploadDir();
  return [path.join(root, 'uploads'), root];
}

function newKey(prefix, ext) {
  const stamp = new Date().toISOString().slice(0, 10);
  return `${prefix}/${stamp}/${crypto.randomBytes(16).toString('hex')}${ext}`;
}

/**
 * Store an object and return the URL it will be served from.
 * @returns {Promise<{url: string, key: string, backend: 'r2'|'local'}>}
 */
// On Cloudflare, R2 is exposed as a native binding rather than an S3 endpoint.
// It's faster (no signing, no HTTP round trip out of the datacentre) and needs
// no credentials, so prefer it whenever the binding is present.
function r2Binding() {
  return globalThis.__CF_ENV__?.UPLOADS || null;
}

async function put(buffer, { prefix = 'uploads', ext = '.jpg', contentType = 'application/octet-stream' } = {}) {
  const key = newKey(prefix, ext);

  const binding = r2Binding();
  if (binding) {
    await binding.put(key, buffer, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
    // `key` already starts with its prefix ("uploads/…"), so the fallback base
    // must NOT add another one — that produced /uploads/uploads/… , a path
    // nothing serves.
    const base = PUBLIC_BASE || config.publicBaseUrl;
    return { url: `${base}/${key}`, key, backend: 'r2-binding' };
  }

  if (useR2) {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    await s3().send(new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      // Long cache: keys are random and content never changes under a key.
      CacheControl: 'public, max-age=31536000, immutable',
    }));
    const base = PUBLIC_BASE || config.publicBaseUrl;
    return { url: `${base}/${key}`, key, backend: 'r2' };
  }

  // Local fallback — development only.
  const full = path.join(localUploadDir(), key);
  await fs.promises.mkdir(path.dirname(full), { recursive: true });
  await fs.promises.writeFile(full, buffer);
  // Callers pass a prefix that already begins with "uploads/" so the key and
  // the served path match on Workers. Prefixing again would produce
  // /uploads/uploads/… — the exact double-prefix the r2 branch warns about.
  const localUrl = key.startsWith('uploads/') ? `/${key}` : `/uploads/${key}`;
  return { url: localUrl, key, backend: 'local' };
}

/** Remove an object. Best-effort — never throws into a request. */
async function remove(key) {
  try {
    const binding = r2Binding();
    if (binding) {
      await binding.delete(key);
    } else if (useR2) {
      const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
      await s3().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
    } else {
      await fs.promises.unlink(path.join(localUploadDir(), key)).catch(() => {});
    }
  } catch (e) {
    console.error('[storage] delete failed', key, e.message);
  }
}

/**
 * Delete every object under `prefix` except the keys in `keep`.
 * Used by account deletion: uploads live under uploads/u/<userId>/, so this
 * erases a member's photos without having to know every column that ever
 * referenced one. Best-effort like remove(): logs, never throws, returns the
 * number of objects deleted.
 *
 * On Workers each list() and delete() call is a subrequest, so keys are
 * deleted in batches of up to 1000 per call (the R2 binding's maximum), not
 * one call per photo.
 */
async function removePrefix(prefix, { keep = new Set() } = {}) {
  const p = String(prefix || '');
  // Refuse anything that is not a single member's folder: a bad caller must
  // not be able to wipe the bucket.
  if (!/^uploads\/u\/\d+\/$/.test(p)) {
    console.error('[storage] removePrefix refused unsafe prefix', p);
    return 0;
  }
  let deleted = 0;
  try {
    const binding = r2Binding();
    if (binding) {
      let cursor;
      do {
        const page = await binding.list({ prefix: p, cursor, limit: 1000 });
        const keys = page.objects.map((o) => o.key).filter((k) => !keep.has(k));
        if (keys.length) { await binding.delete(keys); deleted += keys.length; }
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
    } else if (useR2) {
      const { ListObjectsV2Command, DeleteObjectsCommand } = require('@aws-sdk/client-s3');
      let token;
      do {
        const page = await s3().send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: p, ContinuationToken: token }));
        const keys = (page.Contents || []).map((o) => o.Key).filter((k) => !keep.has(k));
        if (keys.length) {
          await s3().send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: keys.map((Key) => ({ Key })) } }));
          deleted += keys.length;
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    } else {
      const root = path.join(localUploadDir(), p);
      const walk = async (dir) => {
        let entries = [];
        try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) { await walk(full); continue; }
          const key = path.relative(localUploadDir(), full).split(path.sep).join('/');
          if (keep.has(key)) continue;
          await fs.promises.unlink(full).catch(() => {});
          deleted += 1;
        }
      };
      await walk(root);
    }
  } catch (e) {
    console.error('[storage] removePrefix failed', p, e.message);
  }
  return deleted;
}

/** The storage key inside a URL we served (…/uploads/u/1/…), or null. */
function keyFromUrl(url) {
  const m = String(url || '').match(/(?:^|\/)(uploads\/u\/\d+\/[^?#\s]+)/);
  return m ? m[1] : null;
}

// Durable when either transport is available. Checked at call time because the
// Workers binding only exists once a request has populated __CF_ENV__.
module.exports = {
  put, remove, removePrefix, keyFromUrl, useR2, localUploadDir, localStaticDirs,
  get isDurable() { return useR2 || !!r2Binding(); },
};

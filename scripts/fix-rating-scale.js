#!/usr/bin/env node
// Bring place ratings stored on a 10-point scale onto the 1-5 scale the API
// accepts (routes/ratings.js) and both apps draw as stars.
//
// scripts/seed-places.js once wrote 8-10, so mobile showed "rated 9 out of 5"
// and place averages like "9.3". Nothing a member can submit is ever above 5,
// so any rating above 5 came from that seed: it is halved and rounded
// (10 and 9 -> 5, 8 -> 4). Ratings already in range are never touched.
//
//   node scripts/fix-rating-scale.js           # dry run: lists what would change
//   node scripts/fix-rating-scale.js --apply   # one guarded UPDATE
//
// Needs TURSO_DB_URL / TURSO_DB_AUTH_TOKEN (e.g. `set -a; . ./.env.production`).
const { createClient } = require('../server/node_modules/@libsql/client');

const APPLY = process.argv.includes('--apply');

async function main() {
  const url = process.env.TURSO_DB_URL;
  if (!url) throw new Error('TURSO_DB_URL is not set');
  const c = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });

  const rows = (await c.execute(
    `SELECT r.id, r.rating, p.name AS place
       FROM place_ratings r LEFT JOIN places p ON p.id = r.place_id
      WHERE r.rating > 5 ORDER BY r.id`
  )).rows;
  if (!rows.length) { console.log('Nothing to change: every rating is already 1-5.'); return; }

  for (const r of rows) {
    const next = Math.min(5, Math.max(1, Math.round(Number(r.rating) / 2)));
    console.log(`FIX  rating #${r.id} (${r.place || 'unknown place'}): ${r.rating} -> ${next}`);
  }
  if (!APPLY) { console.log(`\nDry run: ${rows.length} rating(s) would change. Re-run with --apply.`); return; }

  // SQLite ROUND rounds halves away from zero, matching Math.round for these
  // positive values; MIN/MAX keep the result inside 1-5 regardless.
  const res = await c.execute(
    'UPDATE place_ratings SET rating = MAX(1, MIN(5, CAST(ROUND(rating / 2.0) AS INTEGER))) WHERE rating > 5'
  );
  console.log(`\nApplied: ${res.rowsAffected} rating(s) updated (expected ${rows.length}).`);
  if (Number(res.rowsAffected) !== rows.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e.message); process.exit(1); });

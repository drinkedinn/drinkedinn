#!/usr/bin/env node
// Three pieces of seeded demo content that were wrong on screen.
//
//  • "Marine Drive Promenade" had an Unsplash photo of the Gateway of India -
//    a different Mumbai landmark - so the first card in Explore and the top of
//    Trending showed the wrong place under Marine Drive's name. No free
//    Unsplash photo labelled as Marine Drive could be found, so the cover is
//    cleared: the place gets the gradient tile every place without a photo
//    has, until a member adds a real one.
//  • Post #5 and message #3 still said "sundowner" (an evening alcoholic
//    drink). scripts/refresh-demo-dates.js renamed the event they refer to,
//    "Rooftop Sundowner" -> "Rooftop Sunset Meetup", for that reason; the
//    message also gave the event's old date.
//
// Every change is guarded on the row's current value, so anything edited
// since is reported and left alone.
//
//   node scripts/fix-demo-content.js           # dry run
//   node scripts/fix-demo-content.js --apply   # one atomic batch
//
// Needs TURSO_DB_URL / TURSO_DB_AUTH_TOKEN (e.g. `set -a; . ./.env.production`).
const { createClient } = require('../server/node_modules/@libsql/client');

const APPLY = process.argv.includes('--apply');

// [label, table, column, where-sql, where-args, expected current, new value]
const CHANGES = [
  [
    'Marine Drive cover', 'places', 'cover_url', 'name = ?', ['Marine Drive Promenade'],
    'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?w=600&q=80',
    '',
  ],
  [
    'post #5 text', 'posts', 'content', 'id = ?', [5],
    'Rooftop sundowner in Bali. The sky did that thing where it turns four colours at once.\n\nMy manager kept texting. I kept watching the sunset. 🌅\n\nGuess who won. #bali #sundowner #rooftop #nowork',
    'Golden hour on a rooftop in Bali. The sky did that thing where it turns four colours at once.\n\nMy manager kept texting. I kept watching the sunset. 🌅\n\nGuess who won. #bali #goldenhour #rooftop #nowork',
  ],
  [
    'message #3 text', 'messages', 'content', 'id = ?', [3],
    'Perfect! Also coming to the rooftop sundowner on the 10th — see you there!',
    'Perfect! Also coming to the rooftop sunset meetup — see you there!',
  ],
];

async function main() {
  const url = process.env.TURSO_DB_URL;
  if (!url) throw new Error('TURSO_DB_URL is not set');
  const c = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });
  const stmts = [];

  for (const [label, table, col, where, args, from, to] of CHANGES) {
    const rows = (await c.execute({ sql: `SELECT id, ${col} AS v FROM ${table} WHERE ${where}`, args })).rows;
    if (!rows.length) { console.log(`SKIP ${label}: not found`); continue; }
    for (const r of rows) {
      if (r.v === from) {
        console.log(`FIX  ${label} (${table} #${r.id})`);
        stmts.push({ sql: `UPDATE ${table} SET ${col} = ? WHERE id = ? AND ${col} = ?`, args: [to, r.id, from] });
      } else {
        console.log(`${r.v === to ? 'DONE' : 'SKIP'} ${label} (${table} #${r.id})${r.v === to ? '' : ': changed since; left alone'}`);
      }
    }
  }

  if (!stmts.length) { console.log('Nothing to change.'); return; }
  if (!APPLY) { console.log(`\nDry run. ${stmts.length} to change; re-run with --apply.`); return; }
  const res = await c.batch(stmts, 'write');
  const changed = res.reduce((n, r) => n + r.rowsAffected, 0);
  console.log(`Applied: ${changed}/${stmts.length}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });

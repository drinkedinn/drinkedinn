#!/usr/bin/env node
// Move the seeded demo events and challenges into the future.
//
// Every demo event was dated May-June 2026 and every challenge ended
// 2026-05-31, so GET /events (date >= today) returned nothing and every
// challenge read as finished: a store reviewer would find nothing to join.
// Same rows, same hosts, new dates. One title changes with them: "Rooftop
// Sundowner" was invisible only because it was in the past, and a sundowner is
// an evening alcoholic drink.
//
// Each update is guarded on the row's current value, so anything edited since
// is reported and left alone.
//
//   node scripts/refresh-demo-dates.js           # dry run
//   node scripts/refresh-demo-dates.js --apply   # one atomic batch
//
// Needs TURSO_DB_URL / TURSO_DB_AUTH_TOKEN (e.g. `set -a; . ./.env.production`).
const { createClient } = require('../server/node_modules/@libsql/client');

const APPLY = process.argv.includes('--apply');

// [id, expected current title, expected current date, new date, new title or null]
const EVENTS = [
  [1, 'Coffee Tasting Evening', '2026-05-10', '2027-01-16', null],
  [2, 'Rooftop Sundowner', '2026-05-17', '2027-01-23', 'Rooftop Sunset Meetup'],
  [3, 'Cheese & Supper Night', '2026-05-24', '2027-02-06', null],
  [4, 'Street Food Festival', '2026-06-07', '2027-02-20', null],
];
// [id, expected current title, expected end_date, new end_date, new description or null]
const CHALLENGES = [
  [1, 'Five New Places', '2026-05-31', '2027-03-31', 'Visit 5 places you have never been to before, by the end of March'],
  [2, 'City Rooftop Tour', '2026-05-31', '2027-03-31', null],
  [3, 'Neighbourhood Explorer', '2026-05-31', '2027-03-31', null],
];

async function main() {
  const url = process.env.TURSO_DB_URL;
  if (!url) throw new Error('TURSO_DB_URL is not set');
  const c = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });
  const stmts = [];

  for (const [id, title, date, next, newTitle] of EVENTS) {
    const r = (await c.execute({ sql: 'SELECT title, date FROM events WHERE id = ?', args: [id] })).rows[0];
    if (!r) { console.log(`SKIP event #${id}: not found`); continue; }
    if (r.title !== title || r.date !== date) {
      const done = r.date === next && r.title === (newTitle || title);
      console.log(`${done ? 'DONE' : 'SKIP'} event #${id}: now "${r.title}" on ${r.date}${done ? '' : ' (changed since; left alone)'}`);
      continue;
    }
    console.log(`FIX  event #${id}: "${title}" ${date} -> ${newTitle ? `"${newTitle}" ` : ''}${next}`);
    stmts.push({ sql: 'UPDATE events SET date = ?, title = ? WHERE id = ? AND date = ? AND title = ?', args: [next, newTitle || title, id, date, title] });
  }
  for (const [id, title, end, next, desc] of CHALLENGES) {
    const r = (await c.execute({ sql: 'SELECT title, description, end_date FROM challenges WHERE id = ?', args: [id] })).rows[0];
    if (!r) { console.log(`SKIP challenge #${id}: not found`); continue; }
    if (r.title !== title || r.end_date !== end) {
      const done = r.end_date === next;
      console.log(`${done ? 'DONE' : 'SKIP'} challenge #${id}: "${r.title}" ends ${r.end_date}${done ? '' : ' (changed since; left alone)'}`);
      continue;
    }
    console.log(`FIX  challenge #${id}: "${title}" ends ${end} -> ${next}${desc ? ' (description reworded)' : ''}`);
    stmts.push(desc
      ? { sql: 'UPDATE challenges SET end_date = ?, description = ? WHERE id = ? AND end_date = ? AND title = ?', args: [next, desc, id, end, title] }
      : { sql: 'UPDATE challenges SET end_date = ? WHERE id = ? AND end_date = ? AND title = ?', args: [next, id, end, title] });
  }

  if (!stmts.length) { console.log('\nNothing to change.'); return; }
  if (!APPLY) { console.log(`\nDry run: ${stmts.length} row(s) would change. Re-run with --apply.`); return; }
  const res = await c.batch(stmts, 'write');
  const changed = res.reduce((n, r) => n + Number(r.rowsAffected || 0), 0);
  console.log(`\nApplied: ${changed}/${stmts.length} row(s) updated.`);
  if (changed !== stmts.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e.message); process.exit(1); });

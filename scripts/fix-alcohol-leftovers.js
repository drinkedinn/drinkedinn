#!/usr/bin/env node
// Two leftovers the text sweeps (remove-alcohol-content.js) could not catch.
//
// 1. PHOTOS. Replace the alcohol photos (and two dead links) on demo rows.
//
// The text sweeps (remove-alcohol-content.js) rewrote what these posts SAY, but
// a grep for words cannot see a photo of a cocktail. Every Unsplash image in the
// database was put on one contact sheet and looked at; these are the rows whose
// photo shows alcohol, plus two whose photo Unsplash has removed (HTTP 404).
// Each replacement was viewed too, and chosen to match the post's current text.
//
// Every update is guarded on the OLD photo id, so a row someone has edited since
// is left alone and reported, never overwritten.
//
// 2. users.drinks. The old db.js startup backfill (Node only, never the Worker)
//    gave every user whose `drinks` was '{}' one of six alcohol "My Bar"
//    profiles, which re-did what the cleanup had blanked. Only rows EXACTLY
//    equal to one of those six defaults are reset: `drinks` is also where mobile
//    keeps the member's terms-consent record, and a row carrying one is never
//    a pure default, so it can't be touched.
//
// 3. users.title. 'DrinkedInn Member 🥃' was the registration default (and the
//    web onboarding default) before the rebrand; it shows under the member's
//    name on every post. Exactly that value becomes 'DrinkedInn Member'.
//
//   node scripts/fix-alcohol-leftovers.js           # dry run: shows what would change
//   node scripts/fix-alcohol-leftovers.js --apply   # writes, in one atomic batch
//
// Needs TURSO_DB_URL / TURSO_DB_AUTH_TOKEN (e.g. `set -a; . ./.env.production`).
const { createClient } = require('../server/node_modules/@libsql/client');

const APPLY = process.argv.includes('--apply');
const U = (id) => (id ? `https://images.unsplash.com/${id}?w=600&q=80` : '');

// [table, column, id, old photo id, new photo id ('' = no photo), what is in each]
const FIXES = [
  ['posts', 'image_url', 1, 'photo-1527281400683-1aae777175f8', 'photo-1522936643032-5f3cde4cad06', "Jack Daniel's bottle -> barista pouring coffee (Tokyo coffee counter post)"],
  ['posts', 'image_url', 3, 'photo-1506377247377-2a5b3b417ebb', 'photo-1759405981306-ece48c1dae8a', 'wine glass over a vineyard -> old-town rooftops and countryside (Bordeaux weekend post)'],
  ['posts', 'image_url', 11, 'photo-1510812431401-41d2bd2722f3', 'photo-1673364433053-f6b07da7f9ca', 'friends toasting red wine -> Paris street at golden hour (log off before 8pm post)'],
  ['posts', 'image_url', 15, 'photo-1560148271-8b4d7df01c06', 'photo-1570077188670-e3a8d69ac5ff', 'removed from Unsplash (404) -> Oia, Santorini at dusk (find the view post)'],
  ['posts', 'image_url', 18, 'photo-1536935338788-846bb9981813', '', 'cocktail with garnish -> no photo (the only clean Mexican food photo is already on post 8)'],
  ['posts', 'image_url', 21, 'photo-1474722883778-792e7990302f', 'photo-1598817210113-a9ee4caf7a03', 'wine glass and grapes -> Tuscan village piazza (trattoria post)'],
  ['posts', 'image_url', 22, 'photo-1609345265499-2133bbeb6ce5', 'photo-1682743710558-b338ba285925', 'mojito bar with shakers -> beach terrace at night (Friday wrap-up on a terrace post)'],
  ['places', 'cover_url', 23, 'photo-1560148271-8b4d7df01c06', 'photo-1563789031959-4c02bcb41319', 'removed from Unsplash (404) -> Oia blue domes (Oia Steps)'],
];

// Verbatim from the removed backfill in server/db.js (HEAD before this change).
const DEFAULT_DRINK_SETS = [
  '{"🥃":85,"🍷":60,"🍺":90,"🍹":70}', '{"🍹":95,"🥂":80,"🍸":70,"🥃":40}',
  '{"🍷":95,"🥂":85,"🥃":50,"🍹":60}', '{"🍺":95,"🥃":75,"🍹":40,"🍷":30}',
  '{"🍸":90,"🍹":85,"🥂":70,"🍷":50}', '{"🥃":90,"🥂":80,"🍷":70,"🍺":60}',
];

async function main() {
  const url = process.env.TURSO_DB_URL;
  if (!url) throw new Error('TURSO_DB_URL is not set');
  const c = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });

  const stmts = [];
  let skipped = 0;
  for (const [table, col, id, oldId, newId, why] of FIXES) {
    const row = (await c.execute({ sql: `SELECT ${col} AS v FROM ${table} WHERE id = ?`, args: [id] })).rows[0];
    const cur = row ? String(row.v || '') : null;
    if (cur === null) { console.log(`SKIP ${table}#${id}: row not found`); skipped++; continue; }
    if (!cur.includes(oldId)) {
      const already = newId ? cur.includes(newId) : cur === '';
      console.log(`${already ? 'DONE' : 'SKIP'} ${table}#${id}: currently ${cur || "''"}${already ? '' : ' (changed since inspection; left alone)'}`);
      if (!already) skipped++;
      continue;
    }
    console.log(`FIX  ${table}#${id}: ${why}`);
    stmts.push({
      sql: `UPDATE ${table} SET ${col} = ? WHERE id = ? AND ${col} LIKE ?`,
      args: [U(newId), id, `%${oldId}%`],
      expect: 1,
    });
  }

  const marks = DEFAULT_DRINK_SETS.map(() => '?').join(',');
  const backfilled = (await c.execute({ sql: `SELECT id FROM users WHERE drinks IN (${marks}) ORDER BY id`, args: DEFAULT_DRINK_SETS })).rows.map((r) => r.id);
  const otherDrinks = (await c.execute({ sql: `SELECT COUNT(*) AS n FROM users WHERE drinks IS NOT NULL AND drinks NOT IN ('', '{}', ${marks})`, args: DEFAULT_DRINK_SETS })).rows[0].n;
  if (backfilled.length) {
    console.log(`FIX  users.drinks: ${backfilled.length} row(s) hold a backfilled alcohol profile (ids ${backfilled.join(', ')}) -> '{}'`);
    stmts.push({ sql: `UPDATE users SET drinks = '{}' WHERE drinks IN (${marks})`, args: DEFAULT_DRINK_SETS, expect: backfilled.length });
  } else {
    console.log('DONE users.drinks: no backfilled alcohol profiles');
  }
  console.log(`     users.drinks: ${otherDrinks} other non-empty value(s) left alone (member-set data, e.g. consent records)`);

  const OLD_TITLE = 'DrinkedInn Member 🥃';
  const titled = (await c.execute({ sql: 'SELECT COUNT(*) AS n FROM users WHERE title = ?', args: [OLD_TITLE] })).rows[0].n;
  if (Number(titled) > 0) {
    console.log(`FIX  users.title: ${titled} member(s) titled '${OLD_TITLE}' -> 'DrinkedInn Member'`);
    stmts.push({ sql: 'UPDATE users SET title = ? WHERE title = ?', args: ['DrinkedInn Member', OLD_TITLE], expect: Number(titled) });
  } else {
    console.log(`DONE users.title: nobody has '${OLD_TITLE}'`);
  }

  if (!stmts.length) { console.log('\nNothing to change.'); return; }
  if (!APPLY) {
    const rows = stmts.reduce((n, st) => n + st.expect, 0);
    console.log(`\nDry run: ${stmts.length} statement(s), ${rows} row(s) would change. Re-run with --apply.`);
    return;
  }

  const expected = stmts.reduce((n, st) => n + st.expect, 0);
  const res = await c.batch(stmts.map(({ sql, args }) => ({ sql, args })), 'write');
  const changed = res.reduce((n, r) => n + Number(r.rowsAffected || 0), 0);
  console.log(`\nApplied: ${changed} row(s) updated${skipped ? `, ${skipped} skipped` : ''}.`);
  if (changed !== expected) {
    // Every statement is guarded, so a difference means rows changed between
    // the dry-run reads above and the write. Report it; re-run to see the state.
    console.log(`Expected ${expected} row(s); re-run without --apply to inspect.`);
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });

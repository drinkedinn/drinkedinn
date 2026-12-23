#!/usr/bin/env node
/**
 * scripts/seed-places.js
 *
 * The Places pillar had ZERO rows in production. Collection, Bucket List,
 * Nearby and place ratings were all repointed onto places/place_visits/
 * saved_places/place_ratings, so with an empty places table four screens in the
 * shipped app render an empty state and the app reads as unfinished — exactly
 * what guideline 2.1 is for. (It also hid an N+1: /api/places measured 2
 * subrequests on an empty table and 152 on a full one.)
 *
 * Idempotent: a place is keyed on (name, city) and skipped if present, so this
 * can be re-run safely. Visits/saves/ratings use INSERT OR IGNORE or are
 * skipped when the user already has one.
 *
 *   node scripts/seed-places.js            # dry run
 *   node scripts/seed-places.js --apply
 */
const { createClient } = require('../server/node_modules/@libsql/client');

const APPLY = process.argv.includes('--apply');
const url = process.env.TURSO_DB_URL;
if (!url) { console.error('TURSO_DB_URL is not set'); process.exit(1); }

// category is free text; mobile/src/components/places/placeUtils.js regex-maps
// it to an Ionicon, so these words are chosen to hit that map.
const PLACES = [
  // No photo: the one used here showed the Gateway of India, not Marine Drive.
  ['Marine Drive Promenade',   'Viewpoint',   'Mumbai',    'India',    18.9435, 72.8234, ''],
  ['Kala Ghoda Cafe',          'Cafe',        'Mumbai',    'India',    18.9280, 72.8320, ''],
  ['Chapel Road Kitchen',      'Restaurant',  'Mumbai',    'India',    19.0600, 72.8300, ''],
  ['Carter Road Terrace',      'Rooftop',     'Mumbai',    'India',    19.0680, 72.8200, ''],
  ['Cubbon Park',              'Park',        'Bangalore', 'India',    12.9763, 77.5929, 'https://images.unsplash.com/photo-1596176530529-78163a4f7af2?w=600&q=80'],
  ['Matunga Filter Room',      'Cafe',        'Bangalore', 'India',    12.9716, 77.5946, ''],
  ['Lodhi Garden',             'Park',        'Delhi',     'India',    28.5933, 77.2197, ''],
  ['Hauz Khas Steps',          'Viewpoint',   'Delhi',     'India',    28.5535, 77.1943, ''],
  ['Koregaon Supper Club',     'Restaurant',  'Pune',      'India',    18.5362, 73.8939, ''],
  ['Shaniwar Market',          'Market',      'Pune',      'India',    18.5195, 73.8553, ''],
  ['Anjuna Cliff',             'Beach',       'Goa',       'India',    15.5870, 73.7400, 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=600&q=80'],
  ['Charminar Biryani House',  'Restaurant',  'Hyderabad', 'India',    17.3616, 78.4747, ''],
  ['Gardens by the Bay',       'Park',        'Singapore', 'Singapore', 1.2816, 103.8636, 'https://images.unsplash.com/photo-1565967511849-76a60a516170?w=600&q=80'],
  ['Telok Ayer Coffee',        'Cafe',        'Singapore', 'Singapore', 1.2812, 103.8480, ''],
  ['Shinjuku Gyoen',           'Park',        'Tokyo',     'Japan',    35.6852, 139.7100, 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?w=600&q=80'],
  ['Blue Door Coffee Counter', 'Cafe',        'Tokyo',     'Japan',    35.6938, 139.7034, ''],
  ['Miradouro da Senhora do Monte', 'Viewpoint', 'Lisbon', 'Portugal', 38.7169, -9.1333, 'https://images.unsplash.com/photo-1585208798174-6cedd86e019a?w=600&q=80'],
  ['Alfama Courtyard',         'Live music',  'Lisbon',    'Portugal', 38.7123, -9.1300, ''],
  ['Englischer Garten',        'Park',        'Munich',    'Germany',  48.1642, 11.6050, ''],
  ['Viktualienmarkt',          'Market',      'Munich',    'Germany',  48.1351, 11.5760, ''],
  ['Marche des Capucins',      'Market',      'Bordeaux',  'France',   44.8330, -0.5680, ''],
  ['Mercado 20 de Noviembre',  'Market',      'Oaxaca',    'Mexico',   17.0600, -96.7250, ''],
  ['Oia Steps',                'Viewpoint',   'Santorini', 'Greece',   36.4618, 25.3753, 'https://images.unsplash.com/photo-1560148271-8b4d7df01c06?w=600&q=80'],
  ['Val d Orcia Trattoria',    'Restaurant',  'Tuscany',   'Italy',    43.0700, 11.6100, ''],
];

// user -> [place names visited], [saved for later], [[place, rating, note]]
const VISITS = {
  1: ['Marine Drive Promenade', 'Kala Ghoda Cafe', 'Carter Road Terrace', 'Blue Door Coffee Counter', 'Shinjuku Gyoen'],
  2: ['Mercado 20 de Noviembre', 'Charminar Biryani House', 'Shaniwar Market', 'Koregaon Supper Club'],
  3: ['Marche des Capucins', 'Val d Orcia Trattoria', 'Chapel Road Kitchen'],
  4: ['Englischer Garten', 'Viktualienmarkt', 'Mercado 20 de Noviembre', 'Cubbon Park'],
  5: ['Oia Steps', 'Anjuna Cliff', 'Matunga Filter Room', 'Carter Road Terrace'],
  6: ['Miradouro da Senhora do Monte', 'Alfama Courtyard', 'Marine Drive Promenade'],
};
const SAVED = {
  1: ['Miradouro da Senhora do Monte', 'Gardens by the Bay', 'Lodhi Garden'],
  2: ['Telok Ayer Coffee', 'Oia Steps'],
  3: ['Shinjuku Gyoen', 'Viktualienmarkt', 'Hauz Khas Steps'],
  4: ['Blue Door Coffee Counter', 'Anjuna Cliff'],
  5: ['Val d Orcia Trattoria', 'Alfama Courtyard', 'Marche des Capucins'],
  6: ['Cubbon Park', 'Shaniwar Market'],
};
// Scores are 1-5, the range routes/ratings.js accepts and both apps draw as
// stars. They were 8-10 once, which showed as "9 out of 5" on mobile.
const RATINGS = {
  1: [['Marine Drive Promenade', 5, 'Go at 6:30, the light does something unreasonable.'],
      ['Blue Door Coffee Counter', 5, 'Seven seats, one record player. Sit at the counter.'],
      ['Kala Ghoda Cafe', 4, 'Corner table by the window or nothing.']],
  2: [['Mercado 20 de Noviembre', 5, 'Follow the longest queue. Always.'],
      ['Charminar Biryani House', 5, 'Worth the detour and the wait.']],
  3: [['Val d Orcia Trattoria', 5, 'No menu. Just say yes to everything.'],
      ['Marche des Capucins', 4, 'Saturday morning, early.']],
  4: [['Englischer Garten', 5, 'Walk the whole thing. Takes an afternoon.'],
      ['Cubbon Park', 4, 'Early morning before the city wakes up.']],
  5: [['Oia Steps', 5, 'Crowded, still worth it.'],
      ['Anjuna Cliff', 5, 'Stay for the whole sunset, not the photo.']],
  6: [['Miradouro da Senhora do Monte', 5, 'The best view in the city, and it is free.'],
      ['Alfama Courtyard', 5, 'Thursday, 9pm, no cover.']],
};

(async () => {
  const c = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });

  const existing = new Map();
  for (const r of (await c.execute('SELECT id, name, city FROM places')).rows) {
    existing.set(`${r.name}|${r.city}`, Number(r.id));
  }
  const toInsert = PLACES.filter(([n, , city]) => !existing.has(`${n}|${city}`));
  console.log(`places: ${existing.size} present, ${toInsert.length} to insert`);

  if (!APPLY) { console.log('\nDry run. Re-run with --apply.'); return; }

  // Insert places first, in one batch, then re-read to get their ids.
  if (toInsert.length) {
    await c.batch(toInsert.map(([name, category, city, country, lat, lng, cover], i) => ({
      sql: 'INSERT INTO places (name, category, city, country, lat, lng, cover_url, created_by) VALUES (?,?,?,?,?,?,?,?)',
      args: [name, category, city, country, lat, lng, cover, (i % 6) + 1],
    })), 'write');
  }
  const idOf = new Map();
  for (const r of (await c.execute('SELECT id, name FROM places')).rows) idOf.set(r.name, Number(r.id));

  const stmts = [];
  for (const [uid, names] of Object.entries(VISITS)) {
    for (const n of names) {
      const pid = idOf.get(n); if (!pid) continue;
      const country = (PLACES.find((p) => p[0] === n) || [])[3] || '';
      stmts.push({ sql: 'INSERT INTO place_visits (user_id, place_id, country) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM place_visits WHERE user_id=? AND place_id=?)',
                   args: [Number(uid), pid, country, Number(uid), pid] });
    }
  }
  for (const [uid, names] of Object.entries(SAVED)) {
    for (const n of names) {
      const pid = idOf.get(n); if (!pid) continue;
      stmts.push({ sql: 'INSERT OR IGNORE INTO saved_places (user_id, place_id) VALUES (?,?)', args: [Number(uid), pid] });
    }
  }
  for (const [uid, rows] of Object.entries(RATINGS)) {
    for (const [n, rating, note] of rows) {
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw new Error(`Rating for ${n} is ${rating}; routes/ratings.js accepts 1-5.`);
      }
      const pid = idOf.get(n); if (!pid) continue;
      // place_ratings has a UNIQUE(user_id, place_id); upsert matches routes/ratings.js
      stmts.push({ sql: `INSERT INTO place_ratings (user_id, place_id, rating, note) VALUES (?,?,?,?)
                         ON CONFLICT(user_id, place_id) DO UPDATE SET rating = excluded.rating, note = excluded.note`,
                   args: [Number(uid), pid, rating, note] });
    }
  }
  await c.batch(stmts, 'write');

  const n = async (t) => Number((await c.execute(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n);
  console.log(`places=${await n('places')} visits=${await n('place_visits')} saved=${await n('saved_places')} ratings=${await n('place_ratings')}`);
  console.log('applied.');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });

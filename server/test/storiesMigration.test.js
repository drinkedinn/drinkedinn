// server/test/storiesMigration.test.js
//
// Stories gained image_url and caption. A database created before that has a
// stories table without them, and CREATE TABLE IF NOT EXISTS will not touch an
// existing table — only the ALTER list in db.js init() reaches it. This runs
// init() over a stories table of the OLD shape (with a row in it) and checks
// the columns arrive, nullable, and nothing already there is lost.
//
// Its own file because it needs the old table in place BEFORE init() runs,
// and each test file gets its own database (helpers.js).

const { test, before } = require('node:test');
const assert = require('node:assert');

const { db, setup } = require('./helpers');

before(async () => {
  await db.exec(`
    CREATE TABLE stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      drink TEXT DEFAULT '🍹',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO stories (user_id, drink) VALUES (7, '🍷');
  `);
  await setup();
});

test('init() adds nullable image_url and caption to an old stories table', async () => {
  const cols = await db.all('PRAGMA table_info(stories)');
  const byName = new Map(cols.map((c) => [c.name, c]));
  for (const c of ['image_url', 'caption']) {
    assert.ok(byName.has(c), `stories.${c} was not added to an existing table`);
    assert.equal(Number(byName.get(c).notnull), 0, `stories.${c} must be nullable`);
  }
});

test('the story that was already there survives, with both fields empty', async () => {
  const rows = await db.all('SELECT user_id, drink, image_url, caption FROM stories');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, 7);
  assert.equal(rows[0].drink, '🍷');
  assert.equal(rows[0].image_url, null);
  assert.equal(rows[0].caption, null);
});

test('and a new story can carry both', async () => {
  await db.run('INSERT INTO stories (user_id, drink, image_url, caption) VALUES (?, ?, ?, ?)', [8, '✨', '/m.jpg', 'hi']);
  const row = await db.get('SELECT image_url, caption FROM stories WHERE user_id = 8');
  assert.deepEqual({ ...row }, { image_url: '/m.jpg', caption: 'hi' });
});

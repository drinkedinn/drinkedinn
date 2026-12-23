// server/test/storiesUnsynced.test.js
//
// The Worker never creates schema: stories.image_url and stories.caption reach
// production only when scripts/sync-schema.js --apply runs. If the Worker is
// deployed before that, POST /stories must not turn every share into a 500.
// It falls back to the emoji-only row that shipped before, and heals as soon
// as the columns exist (nothing is cached).
//
// Its own file because it removes the columns from this process's database
// (helpers.js gives each test file its own).

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const { db, setup, makeUser } = require('./helpers');
const config = require('../config');
const { createApp } = require('../app');

let server, port, token;

function call(method, path, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      port, method, path,
      headers: {
        authorization: `Bearer ${token}`,
        ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      let raw = '';
      res.on('data', (d) => { raw += d; });
      res.on('end', () => {
        let json = null; try { json = JSON.parse(raw); } catch {}
        resolve({ code: res.statusCode, body: json, raw });
      });
    });
    req.on('error', () => resolve({ code: 0, body: null, raw: '' }));
    if (data) req.write(data);
    req.end();
  });
}

before(async () => {
  await setup();
  // The production shape before the sync: no photo, no caption.
  await db.exec('ALTER TABLE stories DROP COLUMN caption');
  await db.exec('ALTER TABLE stories DROP COLUMN image_url');
  const u = await makeUser({});
  token = jwt.sign({ sub: u.id, tv: 0, purpose: 'session' }, config.jwtSecret, { algorithm: 'HS256' });
  server = http.createServer(createApp({ isWorker: false }));
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});

after(() => { if (server) server.close(); });

test('before the sync, a photo story still posts (emoji only) instead of a 500', async () => {
  const cols = (await db.all('PRAGMA table_info(stories)')).map((c) => c.name);
  assert.ok(!cols.includes('image_url') && !cols.includes('caption'), 'fixture must lack both columns');

  const errors = [];
  const realError = console.error;
  console.error = (...a) => { errors.push(a.join(' ')); };
  let res;
  try {
    res = await call('POST', '/api/stories', { drink: '🍷', image_url: '/uploads/u/1/m.jpg', caption: 'Lake' });
  } finally {
    console.error = realError;
  }
  assert.equal(res.code, 200, res.raw.slice(0, 160));
  assert.equal(res.body.drink, '🍷');
  assert.ok(errors.some((l) => /sync-schema/.test(l)), 'the dropped photo must be logged loudly');

  const list = await call('GET', '/api/stories');
  assert.equal(list.code, 200);
  assert.ok(list.body.some((s) => s.id === res.body.id));
});

test('a refused caption is still refused before the fallback is reached', async () => {
  const res = await call('POST', '/api/stories', { image_url: '/x.jpg', caption: 'kys' });
  assert.equal(res.code, 422);
});

test('once the columns exist, the next story keeps its photo and caption', async () => {
  await db.exec('ALTER TABLE stories ADD COLUMN image_url TEXT');
  await db.exec('ALTER TABLE stories ADD COLUMN caption TEXT');
  const res = await call('POST', '/api/stories', { drink: '🍷', image_url: '/uploads/u/1/n.jpg', caption: 'Dusk' });
  assert.equal(res.code, 200, res.raw.slice(0, 160));
  assert.equal(res.body.image_url, '/uploads/u/1/n.jpg');
  assert.equal(res.body.caption, 'Dusk');
});

// server/test/authStandingFallback.test.js
//
// requireAuth and POST /auth/login now read users.suspended_until and
// users.banned_at on the query they already make. Those columns reach
// production through scripts/sync-schema.js, not through db.init() (the
// Worker never runs it). If a deploy lands before the sync, a plain SELECT of
// a missing column would fail every authenticated request in the app.
//
// So the middleware falls back to the old SELECT on "no such column", and the
// moderation outcomes that need the columns fail loudly instead of recording
// a suspension that cannot happen. This file runs in its own process (and so
// its own database), because the fallback is remembered per process.

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');

const { db, setup, makeUser, makePost } = require('./helpers');

const http = require('http');
const jwt = require('jsonwebtoken');
const config = require('../config');
const password = require('../lib/password');
const { createApp } = require('../app');

let server;
let port;

function call(method, path, body, token) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = {};
    if (data) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(data);
    }
    if (token) headers.authorization = `Bearer ${token}`;
    const req = http.request({ port, method, path, headers }, (res) => {
      let raw = '';
      res.on('data', (d) => { raw += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch {}
        resolve({ code: res.statusCode, body: json, raw });
      });
    });
    req.on('error', () => resolve({ code: 0, body: null, raw: '' }));
    if (data) req.write(data);
    req.end();
  });
}

const tokenFor = (user) =>
  jwt.sign({ sub: user.id, tv: user.token_version ?? 0, purpose: 'session' }, config.jwtSecret);

let member, admin, reporter;

before(async () => {
  await setup();
  member = await makeUser();
  admin = await makeUser({ is_admin: 1 });
  reporter = await makeUser();
  await db.run('UPDATE users SET password = ? WHERE id = ?', [await password.hash('Password123'), member.id]);
  // A database from before enforcement existed.
  await db.run('ALTER TABLE users DROP COLUMN suspended_until');
  await db.run('ALTER TABLE users DROP COLUMN banned_at');
  // ...and from before stories carried a photo.
  await db.run('ALTER TABLE stories DROP COLUMN image_url');

  server = http.createServer(createApp({ isWorker: false }));
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});

after(() => { if (server) server.close(); });

describe('a database without the standing columns', () => {
  test('signed-in requests still work', async () => {
    const r = await call('GET', '/api/notifications', null, tokenFor(member));
    assert.equal(r.code, 200, r.raw);
  });

  test('sign-in still works', async () => {
    const r = await call('POST', '/api/auth/login', { email: member.email, password: 'Password123' });
    assert.equal(r.code, 200, r.raw);
    assert.ok(r.body.token);
  });

  test('a suspension is refused out loud rather than recorded and ignored', async () => {
    const postId = await makePost(member.id);
    await call('POST', '/api/reports', { target_type: 'post', target_id: postId, reason: 'harassment' }, tokenFor(reporter));
    const rep = await db.get('SELECT id FROM reports WHERE target_type = ? AND target_id = ?', ['post', postId]);
    const r = await call('POST', `/api/admin/moderation/${rep.id}/resolve`,
      { resolution: 'user_suspended', reason: 'Harassment of another member' }, tokenFor(admin));
    assert.equal(r.code, 503, r.raw);
    assert.match(r.body.error, /sync-schema/);
    // All-or-nothing: the post is still up and the report still open.
    assert.ok(await db.get('SELECT 1 AS x FROM posts WHERE id = ?', [postId]));
    assert.equal((await db.get('SELECT status FROM reports WHERE id = ?', [rep.id])).status, 'pending');
  });

  test('removing content does not need the columns at all', async () => {
    const postId = await makePost(member.id);
    await call('POST', '/api/reports', { target_type: 'post', target_id: postId, reason: 'spam' }, tokenFor(reporter));
    const rep = await db.get('SELECT id FROM reports WHERE target_type = ? AND target_id = ?', ['post', postId]);
    const r = await call('POST', `/api/admin/moderation/${rep.id}/resolve`,
      { resolution: 'content_removed', reason: 'Spam link, removed' }, tokenFor(admin));
    assert.equal(r.code, 200, r.raw);
    assert.equal(await db.get('SELECT 1 AS x FROM posts WHERE id = ?', [postId]), null);
  });
});

describe('the same database, once scripts/sync-schema.js has run', () => {
  const { _standing } = require('../middleware/auth');

  test('a story is still removed on a database without stories.image_url', async () => {
    const { lastInsertRowid: storyId } = await db.run(
      'INSERT INTO stories (user_id, drink) VALUES (?, ?)', [member.id, '✨']
    );
    await call('POST', '/api/reports', { target_type: 'story', target_id: storyId, reason: 'spam' }, tokenFor(reporter));
    const rep = await db.get('SELECT id FROM reports WHERE target_type = ? AND target_id = ?', ['story', storyId]);
    const r = await call('POST', `/api/admin/moderation/${rep.id}/resolve`,
      { resolution: 'content_removed', reason: 'Spam story, removed' }, tokenFor(admin));
    assert.equal(r.code, 200, r.raw);
    assert.equal(await db.get('SELECT 1 AS x FROM stories WHERE id = ?', [storyId]), null);
  });

  test('enforcement comes back on its own, without a restart', async () => {
    // What the sync does in production, while this process stays warm (a
    // Worker isolate can live for hours).
    await db.run('ALTER TABLE users ADD COLUMN suspended_until INTEGER');
    await db.run('ALTER TABLE users ADD COLUMN banned_at INTEGER');
    await db.run('UPDATE users SET suspended_until = ? WHERE id = ?', [Date.now() + 86400000, member.id]);

    const retryMs = _standing.retryMs;
    _standing.retryMs = 0; // stands in for the minute passing
    try {
      const r = await call('GET', '/api/notifications', null, tokenFor(member));
      assert.equal(r.code, 401, r.raw);
      assert.equal(r.body.code, 'account_suspended');
      const login = await call('POST', '/api/auth/login', { email: member.email, password: 'Password123' });
      assert.equal(login.code, 403, login.raw);
    } finally {
      _standing.retryMs = retryMs;
    }
  });
});

// server/test/contentRoutes.test.js
//
// Store-review fixes on the member-content routes, run over real HTTP against
// the real app (the interesting behaviour is in the SQL and the order of the
// checks, not in any one function):
//
//   - stories keep their photo and caption (they used to keep only the emoji);
//   - a photo-only moment posts, in the feed and in a group;
//   - the pre-publish filter runs on every member-written text, not only posts
//     and comments;
//   - blocking holds in groups, events, people-to-follow and profiles, at a
//     constant number of queries however many rows there are;
//   - a wrong password on account deletion is a 403, because the app signs the
//     member out on any 401.

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const { db, setup, makeUser } = require('./helpers');
const config = require('../config');
const { createApp } = require('../app');
const { hash } = require('../lib/password');

let server, port;
let alice, bob, carol, dave;
const tok = {};

// Text the filter refuses outright (HARD_BLOCK).
const BAD = 'kys';

const sign = (u) => jwt.sign({ sub: u.id, tv: 0, purpose: 'session' }, config.jwtSecret, { algorithm: 'HS256' });

function call(method, path, body, token) {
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

// Counts every database call made while `fn` runs. On the Worker each one is a
// Turso subrequest against a cap of 50, so "constant" here is the property that
// matters, not speed.
async function countQueries(fn) {
  const names = ['get', 'all', 'run', 'exec', 'batch'];
  const real = {};
  let n = 0;
  for (const k of names) {
    real[k] = db[k];
    db[k] = (...args) => { n += 1; return real[k](...args); };
  }
  try { await fn(); } finally { for (const k of names) db[k] = real[k]; }
  return n;
}

const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);

async function named(name, extra = {}) {
  const u = await makeUser({});
  await db.run('UPDATE users SET name = ?, onboarded = 1 WHERE id = ?', [name, u.id]);
  return { ...u, name, ...extra };
}

before(async () => {
  await setup();
  alice = await named('Alice');
  bob = await named('Bob');
  carol = await named('Carol');
  dave = await named('Dave');
  for (const u of [alice, bob, carol, dave]) tok[u.name] = sign(u);

  // Alice blocks Bob; Carol blocks Alice. Blocking is mutual, so Alice and Bob
  // and Alice and Carol must each be invisible to the other, whoever blocked.
  // Dave is uninvolved and must stay visible throughout.
  await db.run('INSERT INTO blocked_users (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', [alice.id, bob.id, Date.now()]);
  await db.run('INSERT INTO blocked_users (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', [carol.id, alice.id, Date.now()]);

  server = http.createServer(createApp({ isWorker: false }));
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});

after(() => { if (server) server.close(); });

// ── Stories ─────────────────────────────────────────────────────────────────
describe('stories keep their photo and caption', () => {
  test('the table has nullable image_url and caption columns', async () => {
    const cols = await db.all('PRAGMA table_info(stories)');
    const byName = new Map(cols.map((c) => [c.name, c]));
    for (const c of ['image_url', 'caption']) {
      assert.ok(byName.has(c), `stories.${c} is missing`);
      assert.equal(Number(byName.get(c).notnull), 0, `stories.${c} must be nullable`);
    }
  });

  test('a photo story stores both and GET /stories returns them', async () => {
    const res = await call('POST', '/api/stories', {
      drink: '🍷', image_url: '/uploads/u/1/moment.jpg', caption: 'Sunset at the lake',
    }, tok.Dave);
    assert.equal(res.code, 200, res.raw.slice(0, 160));
    assert.equal(res.body.image_url, '/uploads/u/1/moment.jpg');
    assert.equal(res.body.caption, 'Sunset at the lake');

    const list = await call('GET', '/api/stories', null, tok.Alice);
    assert.equal(list.code, 200);
    const mine = list.body.find((s) => s.id === res.body.id);
    assert.ok(mine, 'the story is missing from the rail');
    // StoryViewerScreen reads exactly these two fields.
    assert.equal(mine.image_url, '/uploads/u/1/moment.jpg');
    assert.equal(mine.caption, 'Sunset at the lake');
  });

  test('an emoji-only story (the web client) still posts, with neither field', async () => {
    const res = await call('POST', '/api/stories', { drink: '🍹' }, tok.Dave);
    assert.equal(res.code, 200, res.raw.slice(0, 160));
    assert.equal(res.body.drink, '🍹');
    assert.equal(res.body.image_url, null);
    assert.equal(res.body.caption, null);
  });

  test('a caption longer than the composer allows is refused', async () => {
    const res = await call('POST', '/api/stories', { image_url: '/x.jpg', caption: 'a'.repeat(141) }, tok.Dave);
    assert.equal(res.code, 400);
    assert.match(res.body.error, /140/);
  });

  test('a caption passes the pre-publish filter and nothing is stored when it fails', async () => {
    const before = await db.get('SELECT COUNT(*) AS c FROM stories');
    const res = await call('POST', '/api/stories', { image_url: '/x.jpg', caption: BAD }, tok.Dave);
    assert.equal(res.code, 422);
    assert.match(res.body.error, /That caption breaks our community guidelines/);
    const after = await db.get('SELECT COUNT(*) AS c FROM stories');
    assert.equal(after.c, before.c, 'a refused story was stored');
  });

  test("a blocked member's story stays out of the rail", async () => {
    await call('POST', '/api/stories', { image_url: '/b.jpg', caption: 'from bob' }, tok.Bob);
    const list = await call('GET', '/api/stories', null, tok.Alice);
    assert.ok(!list.body.some((s) => s.user_id === bob.id));
  });
});

// ── Photo-only posts ────────────────────────────────────────────────────────
describe('a photo on its own is a moment', () => {
  let groupId;

  before(async () => {
    const g = await call('POST', '/api/groups', { name: 'Sunday Roasts', description: 'Long lunches' }, tok.Dave);
    assert.equal(g.code, 200, g.raw.slice(0, 160));
    groupId = g.body.id;
    for (const name of ['Alice', 'Bob', 'Carol']) {
      const j = await call('POST', `/api/groups/${groupId}/join`, null, tok[name]);
      assert.equal(j.code, 200);
    }
  });

  test('POST /posts with a photo and no text creates the post', async () => {
    const res = await call('POST', '/api/posts', { content: '', image_url: '/uploads/u/4/p.jpg' }, tok.Dave);
    assert.equal(res.code, 200, res.raw.slice(0, 160));
    assert.equal(res.body.content, '');
    assert.equal(res.body.image_url, '/uploads/u/4/p.jpg');
  });

  test('POST /posts with neither text nor a photo is still a 400', async () => {
    assert.equal((await call('POST', '/api/posts', { content: '   ', image_url: '' }, tok.Dave)).code, 400);
    assert.equal((await call('POST', '/api/posts', {}, tok.Dave)).code, 400);
    assert.equal((await call('POST', '/api/posts', { content: '', image_url: '   ' }, tok.Dave)).code, 400);
  });

  test('a group post with a photo and no text is created', async () => {
    const res = await call('POST', `/api/groups/${groupId}/posts`, { image_url: '/uploads/u/4/g.jpg' }, tok.Dave);
    assert.equal(res.code, 200, res.raw.slice(0, 160));
    assert.equal(res.body.content, '');
    assert.equal(res.body.image_url, '/uploads/u/4/g.jpg');
  });

  test('a group post with neither is a 400, and a non-member is still refused', async () => {
    assert.equal((await call('POST', `/api/groups/${groupId}/posts`, { content: ' ' }, tok.Dave)).code, 400);
    const eve = await named('Eve');
    const res = await call('POST', `/api/groups/${groupId}/posts`, { content: 'hello' }, sign(eve));
    assert.equal(res.code, 403);
  });
});

// ── Pre-publish filter everywhere ───────────────────────────────────────────
describe('the pre-publish filter runs on every member-written text', () => {
  let groupId, placeId;

  before(async () => {
    const g = await call('POST', '/api/groups', { name: 'Filter Club' }, tok.Dave);
    groupId = g.body.id;
    const p = await call('POST', '/api/places', { name: 'The Lawns', category: 'bar', city: 'Kampala' }, tok.Dave);
    assert.equal(p.code, 201, p.raw.slice(0, 160));
    placeId = p.body.id;
  });

  // Each case: the request, a query counting rows that must NOT grow, and the
  // noun the refusal should use.
  const cases = () => [
    ['group name', 'POST', '/api/groups', { name: BAD }, 'SELECT COUNT(*) AS c FROM drink_groups', 'group'],
    ['group description', 'POST', '/api/groups', { name: 'Fine', description: BAD }, 'SELECT COUNT(*) AS c FROM drink_groups', 'group'],
    ['group post', 'POST', `/api/groups/${groupId}/posts`, { content: BAD }, 'SELECT COUNT(*) AS c FROM group_posts', 'post'],
    ['event title', 'POST', '/api/events', { title: BAD, date: tomorrow() }, 'SELECT COUNT(*) AS c FROM events', 'event'],
    ['event location', 'POST', '/api/events', { title: 'Fine', date: tomorrow(), location: BAD }, 'SELECT COUNT(*) AS c FROM events', 'event'],
    ['event description', 'POST', '/api/events', { title: 'Fine', date: tomorrow(), description: BAD }, 'SELECT COUNT(*) AS c FROM events', 'event'],
    ['direct message', 'POST', `/api/messages/${alice.id}`, { content: BAD }, 'SELECT COUNT(*) AS c FROM messages', 'message'],
    ['rating note', 'POST', '/api/ratings', { place_id: placeId, rating: 4, note: BAD }, 'SELECT COUNT(*) AS c FROM place_ratings', 'note'],
    ['place name', 'POST', '/api/places', { name: BAD }, 'SELECT COUNT(*) AS c FROM places', 'place'],
    ['place category', 'POST', '/api/places', { name: 'Fine', category: BAD }, 'SELECT COUNT(*) AS c FROM places', 'place'],
    ['place city', 'POST', '/api/places', { name: 'Fine', city: BAD }, 'SELECT COUNT(*) AS c FROM places', 'place'],
    ['poll option', 'POST', '/api/posts', { content: 'Which?', poll_options: ['Gin', BAD] }, 'SELECT COUNT(*) AS c FROM posts', 'poll'],
    ['story caption', 'POST', '/api/stories', { image_url: '/s.jpg', caption: BAD }, 'SELECT COUNT(*) AS c FROM stories', 'caption'],
  ];

  test('each surface refuses with 422, the post-shaped error, and stores nothing', async () => {
    const list = cases();
    assert.equal(list.length, 13);
    for (const [label, method, path, body, countSql, noun] of list) {
      const before = (await db.get(countSql)).c;
      const res = await call(method, path, body, tok.Dave);
      assert.equal(res.code, 422, `${label}: expected 422, got ${res.code} ${res.raw.slice(0, 120)}`);
      assert.deepEqual(Object.keys(res.body), ['error'], `${label}: same { error } shape as posts`);
      assert.equal(res.body.error, `That ${noun} breaks our community guidelines. Please rephrase it.`, label);
      assert.equal((await db.get(countSql)).c, before, `${label}: a refused submission was stored`);
    }
  });

  test('profile name, headline and bio are screened, and a refusal changes nothing', async () => {
    const before = await db.get('SELECT name, title, bio FROM users WHERE id = ?', [dave.id]);
    for (const body of [{ name: BAD }, { name: 'Dave', title: BAD }, { name: 'Dave', bio: BAD }]) {
      const res = await call('PUT', '/api/users/me', body, tok.Dave);
      assert.equal(res.code, 422, JSON.stringify(body));
      assert.equal(res.body.error, 'That profile breaks our community guidelines. Please rephrase it.');
    }
    const after = await db.get('SELECT name, title, bio FROM users WHERE id = ?', [dave.id]);
    assert.deepEqual(after, before);

    const ok = await call('PUT', '/api/users/me', { name: 'Dave', title: 'Gin fan', bio: 'Sundays at the lake' }, tok.Dave);
    assert.equal(ok.code, 200, ok.raw.slice(0, 160));
    assert.equal(ok.body.bio, 'Sundays at the lake');
  });

  test('only NEW profile text is screened, so stored text never blocks a save or onboarding', async () => {
    // Written before the filter existed, or given at sign-up (unscreened):
    // "Kike" is a common Spanish nickname that the slur list matches, and the
    // bio trips the minors-and-alcohol rule. Neither may refuse an unrelated
    // change, and onboarding's age-gate answers ride on this same call.
    const greg = await named('Kike Garcia');
    await db.run('UPDATE users SET bio = ?, date_of_birth = NULL WHERE id = ?', ['Dad of two kids, craft beer fan', greg.id]);
    const gregTok = sign(greg);

    const avatar = await call('PUT', '/api/users/me',
      { name: 'Kike Garcia', title: '', bio: 'Dad of two kids, craft beer fan', avatar: '/a.jpg' }, gregTok);
    assert.equal(avatar.code, 200, avatar.raw.slice(0, 160));
    assert.equal(avatar.body.avatar, '/a.jpg');

    const onboarding = await call('PUT', '/api/users/me',
      { name: 'Kike Garcia', bio: 'Dad of two kids, craft beer fan', date_of_birth: '1990-04-02', onboarded: false }, gregTok);
    assert.equal(onboarding.code, 200, onboarding.raw.slice(0, 160));
    const row = await db.get('SELECT date_of_birth FROM users WHERE id = ?', [greg.id]);
    assert.equal(row.date_of_birth, '1990-04-02', 'the age-gate answer must be recorded');

    // New text is still screened, whatever was there before.
    const changed = await call('PUT', '/api/users/me', { name: 'Kike Garcia', bio: BAD }, gregTok);
    assert.equal(changed.code, 422);
    assert.equal((await db.get('SELECT bio FROM users WHERE id = ?', [greg.id])).bio, 'Dad of two kids, craft beer fan');
  });

  test('alcohol-harm refusals name the right thing too', async () => {
    const res = await call('POST', `/api/messages/${alice.id}`, { content: 'beer bong at mine' }, tok.Dave);
    assert.equal(res.code, 422);
    assert.match(res.body.error, /^We don't allow messages that encourage/);
  });

  test('fields are screened separately, so no match is made across them', async () => {
    // Joined, these read "...a drink Ocean Drive", which the drink-driving
    // rule would refuse; neither field says anything of the kind.
    const res = await call('POST', '/api/events', { title: 'Quiz and a drink', date: tomorrow(), location: 'Ocean Drive' }, tok.Dave);
    assert.equal(res.code, 200, res.raw.slice(0, 160));
  });

  test('clean text on each surface still goes through', async () => {
    assert.equal((await call('POST', '/api/groups', { name: 'Wine Walks', description: 'Slow Saturdays' }, tok.Dave)).code, 200);
    assert.equal((await call('POST', `/api/groups/${groupId}/posts`, { content: 'See you there' }, tok.Dave)).code, 200);
    assert.equal((await call('POST', `/api/messages/${alice.id}`, { content: 'hey!' }, tok.Dave)).code, 200);
    assert.equal((await call('POST', '/api/ratings', { place_id: placeId, rating: 4, note: 'Lovely garden' }, tok.Dave)).code, 200);
    const poll = await call('POST', '/api/posts', { content: 'Which?', poll_options: ['Gin', 'Rum'] }, tok.Dave);
    assert.equal(poll.code, 200);
    assert.equal(poll.body.has_poll, 1);
    const opts = await db.all('SELECT text FROM poll_options WHERE post_id = ? ORDER BY id', [poll.body.id]);
    assert.deepEqual(opts.map((o) => o.text), ['Gin', 'Rum']);
  });
});

// ── Blocking ────────────────────────────────────────────────────────────────
describe('blocking holds in groups, events, people and profiles', () => {
  let groupId;

  before(async () => {
    const g = await call('POST', '/api/groups', { name: 'Block Test' }, tok.Dave);
    groupId = g.body.id;
    for (const name of ['Alice', 'Bob', 'Carol']) await call('POST', `/api/groups/${groupId}/join`, null, tok[name]);
    for (const name of ['Alice', 'Bob', 'Carol', 'Dave']) {
      const r = await call('POST', `/api/groups/${groupId}/posts`, { content: `hi from ${name}` }, tok[name]);
      assert.equal(r.code, 200, r.raw.slice(0, 120));
      const e = await call('POST', '/api/events', { title: `${name}'s night`, date: tomorrow() }, tok[name]);
      assert.equal(e.code, 200, e.raw.slice(0, 120));
    }
  });

  test('GET /groups/:id hides blocked members and their posts, both directions', async () => {
    const res = await call('GET', `/api/groups/${groupId}`, null, tok.Alice);
    assert.equal(res.code, 200);
    const authors = new Set(res.body.posts.map((p) => p.user_id));
    const members = new Set(res.body.members.map((m) => m.id));
    for (const hidden of [bob.id, carol.id]) {
      assert.ok(!authors.has(hidden), 'a blocked member\'s group post is visible');
      assert.ok(!members.has(hidden), 'a blocked member is listed');
    }
    assert.ok(authors.has(dave.id) && members.has(dave.id), 'uninvolved member must stay');
    assert.ok(authors.has(alice.id), 'your own posts must stay');

    const asBob = await call('GET', `/api/groups/${groupId}`, null, tok.Bob);
    assert.ok(!asBob.body.posts.some((p) => p.user_id === alice.id), 'mutual: Bob must not see Alice either');

    const asDave = await call('GET', `/api/groups/${groupId}`, null, tok.Dave);
    assert.equal(asDave.body.posts.length, 4, 'someone outside the block sees everyone');
  });

  test('GET /events leaves out events hosted across a block', async () => {
    const res = await call('GET', '/api/events', null, tok.Alice);
    assert.equal(res.code, 200);
    const hosts = new Set(res.body.map((e) => e.user_id));
    assert.ok(!hosts.has(bob.id) && !hosts.has(carol.id));
    assert.ok(hosts.has(dave.id) && hosts.has(alice.id));
    const asCarol = await call('GET', '/api/events', null, tok.Carol);
    assert.ok(!asCarol.body.some((e) => e.user_id === alice.id), 'mutual');
  });

  test('GET /users/discover and /users/suggestions leave out both sides of a block', async () => {
    for (const path of ['/api/users/discover', '/api/users/suggestions']) {
      const res = await call('GET', path, null, tok.Alice);
      assert.equal(res.code, 200, path);
      const ids = new Set(res.body.map((u) => u.id));
      assert.ok(!ids.has(bob.id) && !ids.has(carol.id), `${path} suggests a blocked member`);
      const asBob = await call('GET', path, null, tok.Bob);
      assert.ok(!asBob.body.some((u) => u.id === alice.id), `${path}: mutual`);
    }
    const discover = await call('GET', '/api/users/discover', null, tok.Alice);
    assert.ok(discover.body.some((u) => u.id === dave.id), 'uninvolved member must stay suggested');
  });

  test('a profile between blocked members is a 404, like a missing account', async () => {
    const missing = await call('GET', '/api/users/999999', null, tok.Alice);
    assert.equal(missing.code, 404);
    for (const [viewer, target] of [['Alice', bob], ['Bob', alice], ['Alice', carol], ['Carol', alice]]) {
      const res = await call('GET', `/api/users/${target.id}`, null, tok[viewer]);
      assert.equal(res.code, 404, `${viewer} could open ${target.name}'s profile`);
      assert.deepEqual(res.body, missing.body, 'must be indistinguishable from a missing account');
    }
    const ok = await call('GET', `/api/users/${dave.id}`, null, tok.Alice);
    assert.equal(ok.code, 200);
    const self = await call('GET', `/api/users/${alice.id}`, null, tok.Alice);
    assert.equal(self.code, 200);
    assert.ok(self.body.email, 'your own profile still shows your email');
  });

  test("the profile's tagged, places, trips and ratings tabs respect the block too", async () => {
    assert.equal((await call('GET', `/api/users/${bob.id}/tagged`, null, tok.Alice)).code, 404);

    // Bob tags Dave; Alice must not see Bob's post among Dave's tagged posts.
    await db.run('INSERT INTO posts (user_id, content, drink) VALUES (?, ?, ?)', [bob.id, 'with @Dave', '🍺']);
    await db.run('INSERT INTO posts (user_id, content, drink) VALUES (?, ?, ?)', [carol.id, 'also @Dave', '🍺']);
    const tagged = await call('GET', `/api/users/${dave.id}/tagged`, null, tok.Alice);
    assert.equal(tagged.code, 200);
    assert.ok(!tagged.body.some((p) => p.user_id === bob.id || p.user_id === carol.id));
    const taggedAsDave = await call('GET', `/api/users/${dave.id}/tagged`, null, tok.Dave);
    assert.ok(taggedAsDave.body.some((p) => p.user_id === bob.id), 'outside the block it is listed');

    const place = await db.run("INSERT INTO places (name, city, country) VALUES ('Bob Bar', 'Kampala', 'UG')");
    await db.run('INSERT INTO place_visits (user_id, place_id, country) VALUES (?, ?, ?)', [bob.id, place.lastInsertRowid, 'UG']);
    await db.run('INSERT INTO place_ratings (user_id, place_id, rating, note) VALUES (?, ?, ?, ?)', [bob.id, place.lastInsertRowid, 5, 'great']);

    for (const path of [`/api/users/${bob.id}/places`, `/api/users/${bob.id}/trips`, `/api/ratings?user_id=${bob.id}`]) {
      const blocked = await call('GET', path, null, tok.Alice);
      assert.equal(blocked.code, 200, path);
      assert.deepEqual(blocked.body, [], `${path} shows a blocked member's data`);
      const open = await call('GET', path, null, tok.Dave);
      assert.equal(open.body.length, 1, `${path} must still work outside the block`);
    }
  });
});

// ── Constant query counts ───────────────────────────────────────────────────
describe('block filtering costs a constant number of queries', () => {
  test('GET /groups/:id, /events, /users/discover, /users/:id and /stories do not grow with rows', async () => {
    const g = await call('POST', '/api/groups', { name: 'Big Group' }, tok.Dave);
    const groupId = g.body.id;

    const paths = [
      `/api/groups/${groupId}`, '/api/events', '/api/users/discover',
      `/api/users/${dave.id}`, '/api/stories',
    ];
    const measure = async () => {
      const out = {};
      for (const p of paths) {
        out[p] = await countQueries(async () => {
          const r = await call('GET', p, null, tok.Alice);
          assert.equal(r.code, 200, p);
        });
      }
      return out;
    };

    const small = await measure();

    // Grow every list: thirty more members, group posts, events, posts and
    // stories, half of them by people in a block relationship with the viewer.
    const stmts = [];
    for (let i = 0; i < 30; i++) {
      const u = await named(`Extra ${i}`);
      if (i % 2) stmts.push({ sql: 'INSERT INTO blocked_users (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', args: [alice.id, u.id, Date.now()] });
      stmts.push({ sql: 'INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)', args: [groupId, u.id, 'member'] });
      stmts.push({ sql: 'INSERT INTO group_posts (group_id, user_id, content) VALUES (?, ?, ?)', args: [groupId, u.id, `post ${i}`] });
      stmts.push({ sql: 'INSERT INTO events (user_id, title, date) VALUES (?, ?, ?)', args: [u.id, `event ${i}`, tomorrow()] });
      stmts.push({ sql: 'INSERT INTO posts (user_id, content, drink) VALUES (?, ?, ?)', args: [dave.id, `pour ${i}`, '🍷'] });
      stmts.push({ sql: 'INSERT INTO stories (user_id, drink, image_url, caption) VALUES (?, ?, ?, ?)', args: [u.id, '✨', '/x.jpg', 'hi'] });
    }
    await db.batch(stmts);

    const big = await measure();
    assert.deepEqual(big, small, 'a route made more queries once there were more rows');
    for (const [p, n] of Object.entries(big)) assert.ok(n <= 10, `${p} made ${n} queries`);
  });
});

// ── Account deletion ────────────────────────────────────────────────────────
describe('a wrong password on account deletion does not sign the member out', () => {
  let frank, frankTok;

  before(async () => {
    frank = await named('Frank');
    await db.run('UPDATE users SET password = ? WHERE id = ?', [await hash('right horse battery'), frank.id]);
    frankTok = sign(frank);
  });

  test('wrong password answers 403 with the same message, never 401', async () => {
    const res = await call('DELETE', '/api/users/me', { password: 'wrong' }, frankTok);
    assert.notEqual(res.code, 401, 'the app treats any 401 as an expired session and signs out');
    assert.equal(res.code, 403);
    assert.equal(res.body.error, 'That password is incorrect.');
    assert.ok(await db.get('SELECT id FROM users WHERE id = ?', [frank.id]), 'the account must still exist');
    // And the session is intact: the next request still works.
    assert.equal((await call('GET', '/api/users/me', null, frankTok)).code, 200);
  });

  test('a missing password is still a 400', async () => {
    const res = await call('DELETE', '/api/users/me', {}, frankTok);
    assert.equal(res.code, 400);
  });
});

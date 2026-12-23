// server/test/moderationEnforcement.test.js
//
// The moderation queue could record an outcome but not carry one out:
// "content_removed" left the content up, "user_suspended" and "user_banned"
// left the account signed in, and a reported group post showed the moderator
// a different member's feed post. App Store guideline 1.2 asks for reported
// content to be removed and abusive users ejected, so these tests drive the
// real routes over HTTP and check the database afterwards: an outcome counts
// only if the row is gone or the account is actually refused.

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');

// helpers must load FIRST: it sets TURSO_DB_URL and JWT_SECRET.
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

const REASON = 'Harassment of another member';

async function report(reporter, target_type, target_id, reason = 'harassment') {
  const r = await call('POST', '/api/reports', { target_type, target_id, reason }, tokenFor(reporter));
  assert.equal(r.code, 200, `report of ${target_type} refused: ${r.raw}`);
  const row = await db.get(
    'SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? ORDER BY id DESC',
    [reporter.id, target_type, target_id]
  );
  return row.id;
}

async function queue(token, status = 'pending') {
  const r = await call('GET', `/api/admin/moderation/queue?status=${status}`, null, token);
  assert.equal(r.code, 200, r.raw);
  return r.body;
}

const exists = async (table, id) => !!(await db.get(`SELECT 1 AS x FROM ${table} WHERE id = ?`, [id]));

async function makeGroup(ownerId, name = 'Rooftop Club') {
  const { lastInsertRowid } = await db.run(
    'INSERT INTO drink_groups (name, description, created_by) VALUES (?, ?, ?)',
    [name, 'Sunsets and small tables', ownerId]
  );
  return lastInsertRowid;
}

async function makePlace(ownerId, name = 'Sky Lounge') {
  const { lastInsertRowid } = await db.run(
    'INSERT INTO places (name, city, country, created_by) VALUES (?, ?, ?, ?)',
    [name, 'Kampala', 'UG', ownerId]
  );
  return lastInsertRowid;
}

async function setPassword(user, plain) {
  await db.run('UPDATE users SET password = ? WHERE id = ?', [await password.hash(plain), user.id]);
}

let admin, adminToken, moderator, moderatorToken, reporter;

before(async () => {
  await setup();
  admin = await makeUser({ is_admin: 1 }); // super_admin through loadAdmin's migration path
  adminToken = tokenFor(admin);
  moderator = await makeUser();
  await db.run('INSERT INTO admin_roles (user_id, role, granted_at) VALUES (?, ?, ?)',
    [moderator.id, 'moderator', Date.now()]);
  moderatorToken = tokenFor(moderator);
  reporter = await makeUser();

  server = http.createServer(createApp({ isWorker: false }));
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});

after(() => { if (server) server.close(); });

describe('reporting (S7, S8)', () => {
  test("'rating' and 'group_post' are accepted, 'post' still is, nonsense is not", async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    for (const type of ['rating', 'group_post', 'post']) {
      const r = await call('POST', '/api/reports', { target_type: type, target_id: postId, reason: 'spam' }, tokenFor(reporter));
      assert.equal(r.code, 200, `${type}: ${r.raw}`);
    }
    const bad = await call('POST', '/api/reports', { target_type: 'review', target_id: 1, reason: 'spam' }, tokenFor(reporter));
    assert.equal(bad.code, 400);
  });

  test('a group_post report shows the GROUP post, not the feed post sharing its id', async () => {
    const feedAuthor = await makeUser({ });
    const groupAuthor = await makeUser();
    const feedPostId = await makePost(feedAuthor.id, 'an innocent feed post');
    const groupId = await makeGroup(groupAuthor.id, 'Night Owls');
    // Same numeric id in both tables: exactly the collision that misled moderators.
    await db.run(
      'INSERT INTO group_posts (id, group_id, user_id, content) VALUES (?, ?, ?, ?)',
      [feedPostId, groupId, groupAuthor.id, 'the abusive group post']
    );
    const id = await report(reporter, 'group_post', feedPostId);
    const row = (await queue(adminToken)).find((r) => r.id === id);
    assert.ok(row, 'report is in the queue');
    assert.equal(row.target_content, 'the abusive group post');
    assert.equal(row.target_author_id, groupAuthor.id);
    assert.equal(row.target_author_name, groupAuthor.name);
    assert.equal(row.target_context, 'In Night Owls');
    assert.equal(row.target_exists, true);
    assert.equal(row.post_content, null, 'must not borrow the feed post with the same id');
  });

  test("an old 'post' report still resolves against the feed", async () => {
    const author = await makeUser();
    const postId = await makePost(author.id, 'legacy feed post');
    const id = await report(reporter, 'post', postId, 'spam');
    const row = (await queue(adminToken)).find((r) => r.id === id);
    assert.equal(row.post_content, 'legacy feed post');
    assert.equal(row.target_content, 'legacy feed post');
    assert.equal(row.target_author_id, author.id);
  });

  test('a rating report shows the note, the place and the author', async () => {
    const author = await makeUser();
    const placeId = await makePlace(author.id, 'Terrace 9');
    const { lastInsertRowid: ratingId } = await db.run(
      'INSERT INTO place_ratings (user_id, place_id, rating, note) VALUES (?, ?, ?, ?)',
      [author.id, placeId, 1, 'a nasty note about the staff']
    );
    const id = await report(reporter, 'rating', ratingId);
    const row = (await queue(adminToken)).find((r) => r.id === id);
    assert.equal(row.target_content, 'a nasty note about the staff');
    assert.equal(row.target_context, '1/5 for Terrace 9');
    assert.equal(row.target_author_name, author.name);
  });

  test('a reported message names its sender but never shows its text', async () => {
    const sender = await makeUser();
    const { lastInsertRowid: msgId } = await db.run(
      'INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)',
      [sender.id, reporter.id, 'private words']
    );
    const id = await report(reporter, 'message', msgId);
    const row = (await queue(adminToken)).find((r) => r.id === id);
    assert.equal(row.target_author_id, sender.id);
    assert.equal(row.target_content, null);
    assert.ok(!JSON.stringify(row).includes('private words'));
  });

  test('the older admin list resolves every type too', async () => {
    const r = await call('GET', '/api/reports', null, adminToken);
    assert.equal(r.code, 200, r.raw);
    const ratingRow = r.body.find((x) => x.target_type === 'rating' && x.target_content);
    assert.ok(ratingRow, 'rating report carries its note');
  });
});

describe('content_removed removes the content (S9)', () => {
  async function resolve(id, body, token = adminToken) {
    return call('POST', `/api/admin/moderation/${id}/resolve`, { reason: REASON, ...body }, token);
  }

  test('a feed post goes, with its poll, cheers, comments and featured slot', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id, 'remove me');
    // Both of these hold FOREIGN KEYs to posts(id): leave either behind and
    // the delete fails on an enforcing database.
    await db.run('INSERT INTO poll_options (post_id, text) VALUES (?, ?)', [postId, 'yes']);
    await db.run('INSERT INTO featured_posts (post_id, featured_date) VALUES (?, ?)', [postId, '2026-12-23']);
    await db.run('INSERT INTO cheers (user_id, post_id) VALUES (?, ?)', [reporter.id, postId]);
    await db.run('INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)', [reporter.id, postId, 'hm']);

    const id = await report(reporter, 'post', postId);
    const r = await resolve(id, { resolution: 'content_removed' });
    assert.equal(r.code, 200, r.raw);
    assert.equal(r.body.removed, true);
    assert.equal(await exists('posts', postId), false);
    for (const t of ['poll_options', 'featured_posts', 'cheers', 'comments']) {
      const left = await db.get(`SELECT COUNT(*) AS c FROM ${t} WHERE post_id = ?`, [postId]);
      assert.equal(left.c, 0, `${t} left behind`);
    }
    const rep = await db.get('SELECT status, resolution, resolved_by FROM reports WHERE id = ?', [id]);
    assert.equal(rep.status, 'resolved');
    assert.match(rep.resolution, /^content_removed/);
    assert.equal(rep.resolved_by, admin.id);
  });

  test('every other single item type is deleted from its own table', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    const groupId = await makeGroup(author.id);
    const placeId = await makePlace(author.id);
    const items = {
      comment: ['comments', (await db.run('INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)', [author.id, postId, 'x'])).lastInsertRowid],
      group_post: ['group_posts', (await db.run('INSERT INTO group_posts (group_id, user_id, content) VALUES (?, ?, ?)', [groupId, author.id, 'x'])).lastInsertRowid],
      rating: ['place_ratings', (await db.run('INSERT INTO place_ratings (user_id, place_id, rating, note) VALUES (?, ?, ?, ?)', [author.id, placeId, 2, 'x'])).lastInsertRowid],
      story: ['stories', (await db.run('INSERT INTO stories (user_id, drink) VALUES (?, ?)', [author.id, '✨'])).lastInsertRowid],
      message: ['messages', (await db.run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', [author.id, reporter.id, 'x'])).lastInsertRowid],
      event: ['events', (await db.run('INSERT INTO events (user_id, title, date) VALUES (?, ?, ?)', [author.id, 'Bad event', '2027-01-01'])).lastInsertRowid],
    };
    await db.run('INSERT INTO event_rsvps (event_id, user_id) VALUES (?, ?)', [items.event[1], reporter.id]);

    for (const [type, [table, itemId]] of Object.entries(items)) {
      const id = await report(reporter, type, itemId);
      const r = await resolve(id, { resolution: 'content_removed' });
      assert.equal(r.code, 200, `${type}: ${r.raw}`);
      assert.equal(await exists(table, itemId), false, `${type} still in ${table}`);
    }
    const rsvps = await db.get('SELECT COUNT(*) AS c FROM event_rsvps WHERE event_id = ?', [items.event[1]]);
    assert.equal(rsvps.c, 0);
  });

  test('a group goes with its posts and members; a place with its ratings, saves and visits', async () => {
    const author = await makeUser();
    const groupId = await makeGroup(author.id);
    await db.run('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', [groupId, author.id]);
    await db.run('INSERT INTO group_posts (group_id, user_id, content) VALUES (?, ?, ?)', [groupId, author.id, 'x']);
    const placeId = await makePlace(author.id);
    await db.run('INSERT INTO place_ratings (user_id, place_id, rating) VALUES (?, ?, ?)', [reporter.id, placeId, 4]);
    await db.run('INSERT INTO saved_places (user_id, place_id) VALUES (?, ?)', [reporter.id, placeId]);
    await db.run('INSERT INTO place_visits (user_id, place_id) VALUES (?, ?)', [reporter.id, placeId]);
    const postId = await makePost(reporter.id, 'was there');
    await db.run('UPDATE posts SET place_id = ? WHERE id = ?', [placeId, postId]);

    const g = await resolve(await report(reporter, 'group', groupId), { resolution: 'content_removed' });
    assert.equal(g.code, 200, g.raw);
    assert.equal(await exists('drink_groups', groupId), false);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM group_posts WHERE group_id = ?', [groupId])).c, 0);

    const p = await resolve(await report(reporter, 'place', placeId), { resolution: 'content_removed' });
    assert.equal(p.code, 200, p.raw);
    assert.equal(await exists('places', placeId), false);
    assert.equal(await exists('posts', postId), true, "a member's post survives its venue");
    assert.equal((await db.get('SELECT place_id FROM posts WHERE id = ?', [postId])).place_id, null);
  });

  test('a reported profile is cleared, not deleted', async () => {
    const author = await makeUser();
    await db.run("UPDATE users SET bio = 'abusive bio', title = 'abusive title' WHERE id = ?", [author.id]);
    const r = await resolve(await report(reporter, 'user', author.id), { resolution: 'content_removed' });
    assert.equal(r.code, 200, r.raw);
    const u = await db.get('SELECT bio, title FROM users WHERE id = ?', [author.id]);
    assert.equal(u.bio, '');
    assert.equal(u.title, 'DrinkedInn Member');
  });

  test('content already gone still closes the report, and says so', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    const id = await report(reporter, 'post', postId);
    await db.run('DELETE FROM posts WHERE id = ?', [postId]);
    const r = await resolve(id, { resolution: 'content_removed' });
    assert.equal(r.code, 200, r.raw);
    assert.equal(r.body.already_gone, true);
    assert.equal(r.body.removed, false);
  });

  test('an Innkeeper reply has nothing to remove', async () => {
    const id = await report(reporter, 'ai_output', 424242, 'unsafe_advice: x');
    const r = await resolve(id, { resolution: 'content_removed' });
    assert.equal(r.code, 400);
    assert.match(r.body.error, /nothing to remove/);
  });

  test('removal needs a written reason', async () => {
    const author = await makeUser();
    const id = await report(reporter, 'post', await makePost(author.id));
    const r = await call('POST', `/api/admin/moderation/${id}/resolve`, { resolution: 'content_removed' }, adminToken);
    assert.equal(r.code, 400);
    assert.equal(r.body.required_field, 'reason');
  });

  test("the web console's `note` counts as the reason", async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    const id = await report(reporter, 'post', postId);
    const r = await call('POST', `/api/admin/moderation/${id}/resolve`,
      { resolution: 'content_removed', note: 'Hate speech, removed' }, adminToken);
    assert.equal(r.code, 200, r.raw);
    assert.equal(await exists('posts', postId), false);
  });

  test('a moderator can remove a post but not a whole group', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    const ok = await resolve(await report(reporter, 'post', postId), { resolution: 'content_removed' }, moderatorToken);
    assert.equal(ok.code, 200, ok.raw);
    const groupId = await makeGroup(author.id);
    const no = await resolve(await report(reporter, 'group', groupId), { resolution: 'content_removed' }, moderatorToken);
    assert.equal(no.code, 403);
    assert.equal(no.body.required, 'groups.remove');
    assert.equal(await exists('drink_groups', groupId), true);
  });
});

describe('suspension and ban take effect (S9)', () => {
  const PW = 'CorrectHorse99';

  async function resolve(id, body, token = adminToken) {
    return call('POST', `/api/admin/moderation/${id}/resolve`, { reason: REASON, ...body }, token);
  }

  test('suspending removes the reported item and refuses the account', async () => {
    const author = await makeUser();
    await setPassword(author, PW);
    const commentPost = await makePost(reporter.id);
    const { lastInsertRowid: commentId } = await db.run(
      'INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)', [author.id, commentPost, 'hate']
    );
    const authorToken = tokenFor(author);
    assert.equal((await call('GET', '/api/notifications', null, authorToken)).code !== 401, true, 'signed in before');

    const id = await report(reporter, 'comment', commentId);
    const r = await resolve(id, { resolution: 'user_suspended', days: 3 });
    assert.equal(r.code, 200, r.raw);
    assert.equal(r.body.user_id, author.id);
    assert.equal(r.body.removed, true);
    assert.equal(await exists('comments', commentId), false);
    const row = await db.get('SELECT suspended_until, moderation_note FROM users WHERE id = ?', [author.id]);
    const days = (row.suspended_until - Date.now()) / 86400000;
    assert.ok(days > 2.9 && days <= 3, `suspended for ${days} days`);
    assert.match(row.moderation_note, new RegExp(`Report #${id}`));

    // Every request is refused, and the 401 ends the session in both apps.
    const blocked = await call('GET', '/api/notifications', null, authorToken);
    assert.equal(blocked.code, 401);
    assert.equal(blocked.body.code, 'account_suspended');
    assert.match(blocked.body.error, /suspended until/);

    // Sign-in says why — but only to someone who knows the password.
    const login = await call('POST', '/api/auth/login', { email: author.email, password: PW });
    assert.equal(login.code, 403);
    assert.equal(login.body.code, 'account_suspended');
    assert.match(login.body.error, /suspended until \d{1,2} \w+ \d{4}/);
    assert.ok(!login.body.token);
    const guess = await call('POST', '/api/auth/login', { email: author.email, password: 'wrong-guess' });
    assert.equal(guess.code, 401);
    assert.equal(guess.body.error, 'Invalid email or password');
  });

  test('a suspension ends by itself', async () => {
    const author = await makeUser();
    await setPassword(author, PW);
    await db.run('UPDATE users SET suspended_until = ? WHERE id = ?', [Date.now() - 1000, author.id]);
    const r = await call('GET', '/api/notifications', null, tokenFor(author));
    assert.notEqual(r.code, 401, r.raw);
    const login = await call('POST', '/api/auth/login', { email: author.email, password: PW });
    assert.equal(login.code, 200, login.raw);
    assert.ok(login.body.token);
    assert.equal('suspended_until' in login.body.user, false, 'standing columns stay out of the login response');
  });

  test('a shorter suspension never cuts a longer one short', async () => {
    const author = await makeUser();
    const later = Date.now() + 30 * 86400000;
    await db.run('UPDATE users SET suspended_until = ? WHERE id = ?', [later, author.id]);
    const r = await resolve(await report(reporter, 'user', author.id), { resolution: 'user_suspended', days: 1 });
    assert.equal(r.code, 200, r.raw);
    assert.equal(r.body.suspended_until, later);
    assert.equal((await db.get('SELECT suspended_until FROM users WHERE id = ?', [author.id])).suspended_until, later);
  });

  test('banning removes the reported item and closes the account for good', async () => {
    const author = await makeUser();
    await setPassword(author, PW);
    const groupId = await makeGroup(reporter.id);
    const { lastInsertRowid: gpId } = await db.run(
      'INSERT INTO group_posts (group_id, user_id, content) VALUES (?, ?, ?)', [groupId, author.id, 'threat']
    );
    const r = await resolve(await report(reporter, 'group_post', gpId), { resolution: 'user_banned' });
    assert.equal(r.code, 200, r.raw);
    assert.ok(r.body.banned_at > 0);
    assert.equal(await exists('group_posts', gpId), false);
    assert.ok((await db.get('SELECT banned_at FROM users WHERE id = ?', [author.id])).banned_at > 0);

    const blocked = await call('GET', '/api/notifications', null, tokenFor(author));
    assert.equal(blocked.code, 401);
    assert.equal(blocked.body.code, 'account_banned');

    const login = await call('POST', '/api/auth/login', { email: author.email, password: PW });
    assert.equal(login.code, 403);
    assert.equal(login.body.code, 'account_banned');
    assert.match(login.body.error, /safety@drinkedinn\.com/);

    // The row is kept, so the address stays taken.
    const again = await call('POST', '/api/auth/register', {
      name: 'Again', email: author.email, password: 'whatever123', date_of_birth: '1990-01-01', country_code: 'GB',
    });
    assert.equal(again.code, 409);
  });

  test('banning the founder of a group does not take the whole group down', async () => {
    const author = await makeUser();
    const groupId = await makeGroup(author.id);
    const r = await resolve(await report(reporter, 'group', groupId), { resolution: 'user_banned' });
    assert.equal(r.code, 200, r.raw);
    assert.equal(r.body.removed, false);
    assert.equal(await exists('drink_groups', groupId), true);
  });

  test('a moderator cannot suspend or ban', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    const id = await report(reporter, 'post', postId);
    const r = await resolve(id, { resolution: 'user_suspended' }, moderatorToken);
    assert.equal(r.code, 403);
    assert.equal(r.body.required, 'users.suspend');
    assert.equal(await exists('posts', postId), true, 'nothing half-done');
    assert.equal((await db.get('SELECT status FROM reports WHERE id = ?', [id])).status, 'pending');
  });

  test('an admin cannot be suspended, and nobody can suspend themselves', async () => {
    const otherAdmin = await makeUser({ is_admin: 1 });
    const a = await resolve(await report(reporter, 'user', otherAdmin.id), { resolution: 'user_suspended' });
    assert.equal(a.code, 403);
    const self = await resolve(await report(reporter, 'user', admin.id), { resolution: 'user_banned' });
    assert.ok([400, 403].includes(self.code), self.raw);
    assert.equal((await db.get('SELECT banned_at FROM users WHERE id = ?', [admin.id])).banned_at, null);
  });

  test('when the content is gone, user_id names the account', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    const id = await report(reporter, 'post', postId);
    await db.run('DELETE FROM posts WHERE id = ?', [postId]);
    const without = await resolve(id, { resolution: 'user_suspended' });
    assert.equal(without.code, 400);
    const withId = await resolve(id, { resolution: 'user_suspended', user_id: author.id });
    assert.equal(withId.code, 200, withId.raw);
    assert.equal(withId.body.user_id, author.id);
  });
});

describe('admin removal and account routes (S8, S9)', () => {
  test('DELETE /admin/content/:type/:id removes a group post, and asks for a reason', async () => {
    const author = await makeUser();
    const groupId = await makeGroup(author.id);
    const { lastInsertRowid: gpId } = await db.run(
      'INSERT INTO group_posts (group_id, user_id, content) VALUES (?, ?, ?)', [groupId, author.id, 'x']
    );
    const noReason = await call('DELETE', `/api/admin/content/group_post/${gpId}`, null, adminToken);
    assert.equal(noReason.code, 400);
    const r = await call('DELETE', `/api/admin/content/group_post/${gpId}`, { reason: REASON }, adminToken);
    assert.equal(r.code, 200, r.raw);
    assert.equal(await exists('group_posts', gpId), false);
    const again = await call('DELETE', `/api/admin/content/group_post/${gpId}`, { reason: REASON }, adminToken);
    assert.equal(again.code, 404);
    const bad = await call('DELETE', '/api/admin/content/user/1', { reason: REASON }, adminToken);
    assert.equal(bad.code, 400);
  });

  test('DELETE /admin/posts/:id clears a poll and a featured slot first', async () => {
    const author = await makeUser();
    const postId = await makePost(author.id);
    await db.run('INSERT INTO poll_options (post_id, text) VALUES (?, ?)', [postId, 'a']);
    await db.run('INSERT INTO featured_posts (post_id, featured_date) VALUES (?, ?)', [postId, '2026-12-24']);
    const r = await call('DELETE', `/api/admin/posts/${postId}`, { reason: REASON }, adminToken);
    assert.equal(r.code, 200, r.raw);
    assert.equal(await exists('posts', postId), false);
  });

  test('suspend, ban and restore act on an account directly', async () => {
    const member = await makeUser();
    const token = tokenFor(member);
    const s = await call('POST', `/api/admin/users/${member.id}/suspend`, { days: 2, reason: REASON }, adminToken);
    assert.equal(s.code, 200, s.raw);
    assert.equal((await call('GET', '/api/notifications', null, token)).body.code, 'account_suspended');

    const b = await call('POST', `/api/admin/users/${member.id}/ban`, { reason: REASON }, adminToken);
    assert.equal(b.code, 200, b.raw);
    assert.equal((await call('GET', '/api/notifications', null, token)).body.code, 'account_banned');

    const back = await call('POST', `/api/admin/users/${member.id}/restore`, { reason: 'Appeal upheld' }, adminToken);
    assert.equal(back.code, 200, back.raw);
    assert.notEqual((await call('GET', '/api/notifications', null, token)).code, 401);

    const noReason = await call('POST', `/api/admin/users/${member.id}/ban`, {}, adminToken);
    assert.equal(noReason.code, 400);
    const asMod = await call('POST', `/api/admin/users/${member.id}/ban`, { reason: REASON }, moderatorToken);
    assert.equal(asMod.code, 403);
  });
});

describe('a wrong current password is not an expired session (S10, S29)', () => {
  test('change-password answers 403 for a wrong current password, 200 with a token for the right one', async () => {
    const member = await makeUser();
    await setPassword(member, 'OldPassword123');
    const token = tokenFor(member);
    const wrong = await call('POST', '/api/auth/change-password',
      { currentPassword: 'nope-nope', newPassword: 'NewPassword456' }, token);
    assert.equal(wrong.code, 403);
    assert.equal(wrong.body.error, 'Current password is incorrect');
    // The session survived the typo.
    assert.notEqual((await call('GET', '/api/notifications', null, token)).code, 401);

    const right = await call('POST', '/api/auth/change-password',
      { currentPassword: 'OldPassword123', newPassword: 'NewPassword456' }, token);
    assert.equal(right.code, 200, right.raw);
    assert.ok(right.body.token);
  });
});

// ── Added by the independent check ──────────────────────────────────────────
describe('what the first pass missed', () => {
  const storage = require('../lib/storage');

  test("a removed story's photo is deleted from storage, not just its row", async () => {
    const author = await makeUser();
    const url = `https://www.drinkedinn.com/uploads/u/${author.id}/2026-12-23/abc123.jpg`;
    const { lastInsertRowid: storyId } = await db.run(
      'INSERT INTO stories (user_id, drink, image_url, caption) VALUES (?, ?, ?, ?)',
      [author.id, '✨', url, 'a photo nobody should see']
    );
    const removedKeys = [];
    const original = storage.remove;
    storage.remove = async (key) => { removedKeys.push(key); return true; };
    try {
      const id = await report(reporter, 'story', storyId, 'csae: photo of a child');
      const r = await call('POST', `/api/admin/moderation/${id}/resolve`,
        { resolution: 'content_removed', reason: 'Removed under the child-safety policy' }, adminToken);
      assert.equal(r.code, 200, r.raw);
      assert.equal(await exists('stories', storyId), false);
      assert.deepEqual(removedKeys, [`uploads/u/${author.id}/2026-12-23/abc123.jpg`]);
    } finally {
      storage.remove = original;
    }
  });

  test('a child-safety report with an unknown type does not point at the account sharing its id', async () => {
    const bystander = await makeUser();
    const r = await call('POST', '/api/reports/child-safety',
      { details: 'Something I saw on a rating note', target_type: 'review', target_id: bystander.id },
      tokenFor(reporter));
    assert.equal(r.code, 200, r.raw);
    const row = await db.get(
      "SELECT target_type, target_id FROM reports WHERE reporter_id = ? AND reason LIKE 'csae: Something I saw%'",
      [reporter.id]
    );
    assert.equal(row.target_type, 'user');
    assert.equal(row.target_id, 0, 'the id of an unknown type must not become an account id');

    // A known type keeps its id.
    const postId = await makePost(bystander.id);
    const ok = await call('POST', '/api/reports/child-safety',
      { details: 'This post shows a child at risk', target_type: 'post', target_id: postId }, tokenFor(reporter));
    assert.equal(ok.code, 200, ok.raw);
    const kept = await db.get(
      "SELECT target_type, target_id FROM reports WHERE reporter_id = ? AND reason LIKE 'csae: This post shows%'",
      [reporter.id]
    );
    assert.equal(kept.target_type, 'post');
    assert.equal(kept.target_id, postId);
  });

  test('the audit log records what KIND of thing an admin removed', async () => {
    const author = await makeUser();
    const groupId = await makeGroup(author.id);
    const { lastInsertRowid: gpId } = await db.run(
      'INSERT INTO group_posts (group_id, user_id, content) VALUES (?, ?, ?)', [groupId, author.id, 'x']
    );
    const r = await call('DELETE', `/api/admin/content/group_post/${gpId}`, { reason: REASON }, adminToken);
    assert.equal(r.code, 200, r.raw);
    // auditAdmin writes after the response has finished.
    let row = null;
    for (let i = 0; i < 40 && !row; i++) {
      row = await db.get(
        "SELECT target_type, target_id FROM admin_audit WHERE action = 'DELETE /api/admin/content/:type/:id' AND target_id = ?",
        [String(gpId)]
      );
      if (!row) await new Promise((res) => setTimeout(res, 25));
    }
    assert.ok(row, 'audit row written');
    assert.equal(row.target_type, 'group_post');
  });
});

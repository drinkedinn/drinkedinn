const express = require('express');
const db = require('../db');
const { requirePermission, permissionProblem } = require('../middleware/adminAuth');
const { isMissingColumn } = require('../middleware/auth');
const { deleteUserCompletely } = require('../lib/deleteUser');
const { logAdminAction } = require('../lib/audit');
const moderation = require('./moderation');

const router = express.Router();

// requireAuth + loadAdmin + auditAdmin are applied at the mount in app.js,
// so every route below already has req.admin and is audited. Each still needs
// its own permission — being an admin is not the same as being allowed.

// ─── Platform Stats ────────────────────────────────────────────────────────────
router.get('/stats', requirePermission('analytics.read'), async (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const [usersRow, postsRow, cheersRow, commentsRow, connectionsRow, messagesRow, storiesRow, postsTodayRow, usersTodayRow, groupsRow, challengesRow, reportsRow] = await Promise.all([
      db.get('SELECT COUNT(*) as c FROM users'),
      db.get('SELECT COUNT(*) as c FROM posts'),
      db.get('SELECT COUNT(*) as c FROM cheers'),
      db.get('SELECT COUNT(*) as c FROM comments'),
      db.get('SELECT COUNT(*) as c FROM connections'),
      db.get('SELECT COUNT(*) as c FROM messages'),
      db.get('SELECT COUNT(*) as c FROM stories'),
      db.get('SELECT COUNT(*) as c FROM posts WHERE date(created_at) = ?', [today]),
      db.get('SELECT COUNT(*) as c FROM users WHERE date(created_at) = ?', [today]),
      db.get('SELECT COUNT(*) as c FROM groups').catch(() => ({ c: 0 })),
      db.get('SELECT COUNT(*) as c FROM challenges').catch(() => ({ c: 0 })),
      db.get("SELECT COUNT(*) as c FROM reports WHERE status = 'pending'").catch(() => ({ c: 0 })),
    ]);

    const topPosters = await db.all(`
      SELECT u.id, u.name, u.avatar, u.title, COUNT(p.id) as post_count
      FROM users u LEFT JOIN posts p ON p.user_id = u.id
      GROUP BY u.id ORDER BY post_count DESC LIMIT 5
    `);

    const recentSignups = await db.all(`
      SELECT id, name, email, title, avatar, created_at, onboarded
      FROM users ORDER BY created_at DESC LIMIT 8
    `);

    res.json({
      users: usersRow?.c || 0,
      posts: postsRow?.c || 0,
      cheers: cheersRow?.c || 0,
      comments: commentsRow?.c || 0,
      connections: connectionsRow?.c || 0,
      messages: messagesRow?.c || 0,
      stories: storiesRow?.c || 0,
      postsToday: postsTodayRow?.c || 0,
      usersToday: usersTodayRow?.c || 0,
      groups: groupsRow?.c || 0,
      challenges: challengesRow?.c || 0,
      pendingReports: reportsRow?.c || 0,
      topPosters,
      recentSignups
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// ─── Users ─────────────────────────────────────────────────────────────────────
router.get('/users', requirePermission('users.read'), async (req, res) => {
  const { search = '', page = 1 } = req.query;
  const offset = (parseInt(page) - 1) * 30;
  const like = `%${search}%`;
  try {
    const users = await db.all(`
      SELECT u.id, u.name, u.email, u.title, u.avatar, u.onboarded, u.created_at,
        u.badge, u.verified, u.premium,
        (SELECT COUNT(*) FROM posts WHERE user_id = u.id) as post_count,
        (SELECT COUNT(*) FROM connections WHERE user_id = u.id) as connection_count,
        (SELECT COUNT(*) FROM cheers WHERE user_id = u.id) as cheer_count
      FROM users u
      WHERE u.name LIKE ? OR u.email LIKE ? OR u.title LIKE ?
      ORDER BY u.created_at DESC
      LIMIT 30 OFFSET ?
    `, [like, like, like, offset]);
    const totalRow = await db.get('SELECT COUNT(*) as c FROM users WHERE name LIKE ? OR email LIKE ? OR title LIKE ?', [like, like, like]);
    res.json({ users, total: totalRow?.c || 0, page: parseInt(page) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

router.delete('/users/:id', requirePermission('users.delete'), async (req, res) => {
  const id = parseInt(req.params.id);
  if (id === req.user.id) {
    return res.status(400).json({ error: 'Delete your own account from Settings instead.' });
  }
  try {
    const target = await db.get('SELECT is_admin FROM users WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.is_admin === 1) {
      return res.status(403).json({ error: 'Demote this admin before deleting the account.' });
    }
    // Same erasure path as self-service deletion — no orphaned rows left behind.
    await deleteUserCompletely(id);
    await logAdminAction(req.user.id, 'user.delete', { targetType: 'user', targetId: id });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin] delete user failed:', err.message);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ─── Posts ─────────────────────────────────────────────────────────────────────
router.get('/posts', requirePermission('content.read'), async (req, res) => {
  const { page = 1 } = req.query;
  const offset = (parseInt(page) - 1) * 30;
  try {
    const posts = await db.all(`
      SELECT p.id, p.content, p.drink, p.location, p.image_url, p.created_at,
        u.id as user_id, u.name, u.avatar,
        (SELECT COUNT(*) FROM cheers WHERE post_id = p.id) as cheer_count,
        (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comment_count,
        (SELECT COUNT(*) FROM reports r WHERE r.target_type = 'post' AND r.target_id = p.id) as report_count
      FROM posts p JOIN users u ON p.user_id = u.id
      ORDER BY p.created_at DESC LIMIT 30 OFFSET ?
    `, [offset]);
    const totalRow = await db.get('SELECT COUNT(*) as c FROM posts');
    res.json({ posts, total: totalRow?.c || 0, page: parseInt(page) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch posts' });
  }
});

// Same removal as the moderation queue's content_removed, so the two cannot
// drift. This one used to delete cheers, comments and the post as three
// separate round trips and leave poll options, repours, the featured slot and
// the post's notifications behind — and the poll options and featured row
// hold foreign keys to the post, so on an enforcing database the delete
// failed outright for any post that had a poll or had been featured.
router.delete('/posts/:id', requirePermission('content.remove'), async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Which post?' });
  try {
    const result = await moderation.removeContent('post', id);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[admin] delete post failed:', err.message);
    res.status(500).json({ error: 'Failed to delete post' });
  }
});

// ─── Any other reported content ────────────────────────────────────────────────
// Feed posts and whole accounts were the only things an admin could remove.
// A reported comment, group post, rating, story, message, event, group or
// place could be looked at and nothing more. One route covers every type the
// report queue knows (TARGETS in routes/moderation.js).
//
// Removing a group or a place needs groups.remove / places.remove, because
// other members' posts, ratings and saves go with it. Everything else needs
// content.remove. A reason is always required and goes to the audit log.
const REMOVABLE_TYPES = Object.keys(moderation.TARGETS).filter((t) => t !== 'user');

router.delete('/content/:type/:id', async (req, res) => {
  const type = String(req.params.type);
  const id = parseInt(req.params.id, 10);
  if (!REMOVABLE_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of: ${REMOVABLE_TYPES.join(', ')}` });
  }
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Which item?' });
  const problem = permissionProblem(req, moderation.removePermission(type), { reasonRequired: true });
  if (problem) return res.status(problem.status).json(problem.body);
  try {
    const result = await moderation.removeContent(type, id);
    if (result.already_gone) return res.status(404).json({ error: 'That has already been removed.', ...result });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[admin] remove content failed:', type, err.message);
    res.status(500).json({ error: 'Could not remove that.' });
  }
});

// ─── Recent activity feed ──────────────────────────────────────────────────────
router.get('/activity', requirePermission('analytics.read'), async (req, res) => {
  try {
    const posts = await db.all(`
      SELECT 'post' as type, p.id, p.content as detail, u.name, u.avatar, p.created_at as ts
      FROM posts p JOIN users u ON p.user_id = u.id ORDER BY p.created_at DESC LIMIT 20
    `);
    const signups = await db.all(`
      SELECT 'signup' as type, u.id, u.email as detail, u.name, u.avatar, u.created_at as ts
      FROM users u ORDER BY u.created_at DESC LIMIT 10
    `);
    const all = [...posts, ...signups].sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 30);
    res.json(all);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch activity' });
  }
});

// ─── Suspend, ban, restore ─────────────────────────────────────────────────────
// The moderation queue suspends or bans the account behind a report. These act
// on an account directly: when the reported content is already gone, when the
// behaviour spans many reports, and — restore — when a decision is reversed on
// appeal. A ban with no way back is a support problem, not a policy.
//
// requireAuth refuses a suspended or banned account on every request and
// POST /auth/login says why (middleware/auth.js). Neither deletes anything, so
// the email stays taken and the person cannot simply sign up again.
async function enforceOnAccount(req, res, kind) {
  const account = await moderation.loadAccount(parseInt(req.params.id, 10));
  const refusal = moderation.enforcementRefusal(account, req.user.id);
  if (refusal) return res.status(refusal.status).json({ error: refusal.error });

  const now = Date.now();
  const note = String(req.adminReason || '').slice(0, 500);
  if (kind === 'suspend') {
    const until = now + moderation.suspensionDays(req.body.days) * moderation.DAY_MS;
    await db.batch([moderation.enforcementStatement('suspend', account.id, { until, note })]);
    return res.json({ ok: true, user_id: account.id, suspended_until: Math.max(Number(account.suspended_until || 0), until) });
  }
  await db.batch([moderation.enforcementStatement('ban', account.id, { now, note })]);
  return res.json({ ok: true, user_id: account.id, banned_at: Number(account.banned_at || 0) || now });
}

const enforcementRoute = (kind) => async (req, res) => {
  try {
    await enforceOnAccount(req, res, kind);
  } catch (err) {
    console.error(`[admin] ${kind} failed:`, err.message);
    if (isMissingColumn(err)) return res.status(503).json({ error: moderation.MISSING_COLUMNS_ERROR });
    res.status(500).json({ error: `Could not ${kind} that account.` });
  }
};

router.post('/users/:id/suspend', requirePermission('users.suspend'), enforcementRoute('suspend'));
router.post('/users/:id/ban', requirePermission('users.ban'), enforcementRoute('ban'));

router.post('/users/:id/restore', requirePermission('users.restore'), async (req, res) => {
  try {
    const account = await moderation.loadAccount(parseInt(req.params.id, 10));
    if (!account) return res.status(404).json({ error: "We couldn't find that account." });
    await db.run(
      'UPDATE users SET suspended_until = NULL, banned_at = NULL, moderation_note = ? WHERE id = ?',
      [String(req.body?.reason || 'Restored').slice(0, 500), account.id]
    );
    res.json({ ok: true, user_id: account.id });
  } catch (err) {
    console.error('[admin] restore failed:', err.message);
    if (isMissingColumn(err)) return res.status(503).json({ error: moderation.MISSING_COLUMNS_ERROR });
    res.status(500).json({ error: 'Could not restore that account.' });
  }
});

// ─── User management actions ──────────────────────────────────────────────────
router.put('/users/:id/badge', requirePermission('users.warn'), async (req, res) => {
  const { badge } = req.body; // e.g. '🏆', '⭐', '🔥', '🥇', null to remove
  try {
    await db.run('UPDATE users SET badge = ? WHERE id = ?', [badge || null, req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update badge' });
  }
});

router.put('/users/:id/verify', requirePermission('users.warn'), async (req, res) => {
  const { verified } = req.body; // 1 or 0
  try {
    await db.run('UPDATE users SET verified = ? WHERE id = ?', [verified ? 1 : 0, req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update verification' });
  }
});

router.put('/users/:id/premium', requirePermission('users.warn'), async (req, res) => {
  const { premium } = req.body; // 1 or 0
  try {
    await db.run('UPDATE users SET premium = ? WHERE id = ?', [premium ? 1 : 0, req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update premium status' });
  }
});

module.exports = router;

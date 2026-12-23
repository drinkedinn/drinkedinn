// server/routes/moderation.js
// The report queue. Mounted under /api/admin/moderation.
//
// The queue is ordered by SEVERITY, then age — not by arrival. A chronological
// list is how a child-safety report ends up behind four hundred spam reports,
// which is the specific failure this exists to prevent.
//
// P0  immediate safety or legal risk — child safety, credible threats, self-harm
// P1  serious harassment, underage concerns, dangerous behaviour
// P2  spam, impersonation, inappropriate content (default)
// P3  minor community-quality issues

const express = require('express');
const db = require('../db');
const storage = require('../lib/storage');
const { requirePermission, permissionProblem } = require('../middleware/adminAuth');
const { isMissingColumn } = require('../middleware/auth');

const router = express.Router();

// ── What a report points at ─────────────────────────────────────────────────
// One entry per reportable target type: the table its id lives in, the column
// naming the member behind it, the text a moderator needs in order to judge
// it, some context, and any picture we host for it. Every place that reads or
// removes a reported thing works from this table, so a new target type is one
// entry here rather than a CASE in four queries.
//
// Before this, the queue resolved only 'post', 'user' and 'comment'. A group
// post was reported as 'post' with a group_posts id, so the moderator was
// shown the FEED post that happened to share its number — someone else's
// words — and the real one was never seen. Group posts now arrive as
// 'group_post' and resolve against group_posts. Old 'post' reports still
// resolve against posts, as they always did: nothing in the row says which
// table a legacy id came from.
//
// `text` and `context` are SQL over alias `t` (the target row). Private
// message text is deliberately NOT selected (text: null): the console shows
// who sent a reported message, never what it said.
const TARGETS = {
  post:       { table: 'posts',         author: 'user_id',    image: 'image_url', text: 't.content' },
  group_post: { table: 'group_posts',   author: 'user_id',    image: 'image_url', text: 't.content',
                context: "'In ' || COALESCE((SELECT g.name FROM drink_groups g WHERE g.id = t.group_id), 'a deleted group')" },
  comment:    { table: 'comments',      author: 'user_id',    text: 't.content',
                context: "'On post #' || t.post_id" },
  rating:     { table: 'place_ratings', author: 'user_id',    text: 't.note',
                context: "printf('%g', t.rating) || '/5 for ' || COALESCE((SELECT p.name FROM places p WHERE p.id = t.place_id), 'a deleted place')" },
  // A story's photo is read only by loadTarget (never by the queue), and
  // loadTarget copes with a database that predates stories.image_url.
  story:      { table: 'stories',       author: 'user_id',    image: 'image_url', text: "COALESCE(NULLIF(t.caption, ''), t.drink)" },
  message:    { table: 'messages',      author: 'sender_id',  text: null },
  event:      { table: 'events',        author: 'user_id',    text: 't.title',
                context: "t.date || CASE WHEN COALESCE(t.location, '') <> '' THEN ' · ' || t.location ELSE '' END" },
  group:      { table: 'drink_groups',  author: 'created_by', image: 'avatar',
                text: "t.name || CASE WHEN COALESCE(t.description, '') <> '' THEN char(10) || t.description ELSE '' END" },
  place:      { table: 'places',        author: 'created_by', image: 'cover_url', text: 't.name',
                context: "TRIM(COALESCE(t.city, '') || ' ' || COALESCE(t.country, ''))" },
  user:       { table: 'users',         author: 'id',         image: 'avatar',
                text: "TRIM(COALESCE(t.title, '') || char(10) || COALESCE(t.bio, ''))" },
};

// CASE r.target_type WHEN 'post' THEN (SELECT … FROM posts t WHERE t.id = r.target_id) … END
// Everything stays inside ONE statement, so resolving every row of the queue
// is still a single Turso subrequest however many types there are.
function targetCase(pick) {
  const whens = Object.entries(TARGETS)
    .map(([type, t]) => {
      const expr = pick(t);
      return expr ? `WHEN '${type}' THEN (SELECT ${expr} FROM ${t.table} t WHERE t.id = r.target_id)` : '';
    })
    .filter(Boolean);
  return `CASE r.target_type ${whens.join(' ')} END`;
}

// Generic columns describing the reported thing, for any target type. Used by
// this queue and by the older GET /api/reports list (routes/reports.js).
const TARGET_COLUMNS = [
  `${targetCase(() => '1')} AS target_exists`,
  `${targetCase((t) => t.text)} AS target_content`,
  `${targetCase((t) => t.context)} AS target_context`,
  `${targetCase((t) => `t.${t.author}`)} AS target_author_id`,
  `${targetCase((t) => `(SELECT u.name FROM users u WHERE u.id = t.${t.author})`)} AS target_author_name`,
].join(',\n              ');

/** Turn the raw target_exists column into true/false (null: nothing to look up). */
function withTargetFlags(row) {
  return { ...row, target_exists: TARGETS[row.target_type] ? row.target_exists === 1 : null };
}

// ── Carrying out an outcome ─────────────────────────────────────────────────
// A group or a place is shared — other members' posts, ratings and saves hang
// off it — so taking one down needs the permission for that kind of thing,
// not merely the right to remove a post.
const REMOVE_PERMISSION = { group: 'groups.remove', place: 'places.remove' };
const removePermission = (type) => REMOVE_PERMISSION[type] || 'content.remove';

const DEFAULT_TITLE = 'DrinkedInn Member';
const initialsAvatar = (name) =>
  `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || 'Member')}&backgroundColor=b45309,d97706`;

/**
 * The statements that take one piece of content down, children first:
 * foreign keys are enforced, and nothing cascades by itself.
 * Returns null for a type that has nothing to remove.
 */
function removalStatements(type, id, target = {}) {
  const s = (sql) => ({ sql, args: [id] });
  switch (type) {
    case 'post': return [
      s('DELETE FROM poll_votes WHERE post_id = ?'),
      s('DELETE FROM poll_options WHERE post_id = ?'),
      s('DELETE FROM cheers WHERE post_id = ?'),
      s('DELETE FROM repours WHERE post_id = ?'),
      s('DELETE FROM comments WHERE post_id = ?'),
      s('DELETE FROM featured_posts WHERE post_id = ?'),
      s('DELETE FROM notifications WHERE post_id = ?'),
      s('DELETE FROM posts WHERE id = ?'),
    ];
    case 'group_post': return [s('DELETE FROM group_posts WHERE id = ?')];
    case 'comment':    return [s('DELETE FROM comments WHERE id = ?')];
    case 'rating':     return [s('DELETE FROM place_ratings WHERE id = ?')];
    case 'story':      return [s('DELETE FROM stories WHERE id = ?')];
    case 'message':    return [s('DELETE FROM messages WHERE id = ?')];
    case 'event': return [
      s('DELETE FROM event_rsvps WHERE event_id = ?'),
      s('DELETE FROM events WHERE id = ?'),
    ];
    case 'group': return [
      s('DELETE FROM group_posts WHERE group_id = ?'),
      s('DELETE FROM group_members WHERE group_id = ?'),
      s('DELETE FROM drink_groups WHERE id = ?'),
    ];
    case 'place': return [
      // Posts keep their words; they just stop pointing at the removed venue.
      s('UPDATE posts SET place_id = NULL WHERE place_id = ?'),
      s('DELETE FROM place_ratings WHERE place_id = ?'),
      s('DELETE FROM saved_places WHERE place_id = ?'),
      s('DELETE FROM place_visits WHERE place_id = ?'),
      s('DELETE FROM places WHERE id = ?'),
    ];
    // A profile's content is its words and its photo. The account itself is
    // what a suspension or a ban is for.
    case 'user': return [{
      sql: "UPDATE users SET bio = '', title = ?, avatar = ? WHERE id = ?",
      args: [DEFAULT_TITLE, initialsAvatar(target.name), id],
    }];
    default: return null;
  }
}

/**
 * The reported row, the member behind it, and (when asked) their standing —
 * one query. Null when the row no longer exists.
 */
async function loadTarget(type, id, { standing = false } = {}) {
  const t = TARGETS[type];
  if (!t || !Number.isInteger(id) || id <= 0) return null;
  const query = (withImage) => {
    const cols = [
      `t.${t.author} AS author_id`,
      withImage && t.image ? `t.${t.image} AS image` : 'NULL AS image',
      type === 'user' ? 't.name AS name' : 'NULL AS name',
      'u.id AS author_user_id',
      'u.name AS author_name',
      'u.is_admin AS author_is_admin',
      '(SELECT a.role FROM admin_roles a WHERE a.user_id = u.id) AS author_role',
    ];
    if (standing) cols.push('u.suspended_until AS author_suspended_until', 'u.banned_at AS author_banned_at');
    return db.get(
      `SELECT ${cols.join(', ')} FROM ${t.table} t LEFT JOIN users u ON u.id = t.${t.author} WHERE t.id = ?`,
      [id]
    );
  };
  try {
    return await query(true);
  } catch (e) {
    // A picture column newer than this database (stories.image_url arrives
    // through scripts/sync-schema.js) must not block the removal itself: the
    // row still goes, there is just no file to clean up. Any other missing
    // column — the standing ones — fails again below and surfaces as a 503.
    if (!t.image || !isMissingColumn(e)) throw e;
    return query(false);
  }
}

/** An account and its standing, for acting on a person directly. */
async function loadAccount(id) {
  if (!Number.isInteger(id) || id <= 0) return null;
  return db.get(
    `SELECT u.id, u.name, u.is_admin, u.suspended_until, u.banned_at,
            (SELECT a.role FROM admin_roles a WHERE a.user_id = u.id) AS admin_role
       FROM users u WHERE u.id = ?`,
    [id]
  );
}

/** Why this account may not be suspended or banned by this admin, or null. */
function enforcementRefusal(account, actorId) {
  if (!account || account.id == null) {
    return { status: 404, error: "We couldn't find that account. It may already have been deleted." };
  }
  if (Number(account.id) === Number(actorId)) {
    return { status: 400, error: "You can't suspend or ban your own account." };
  }
  if (account.is_admin === 1 || account.admin_role) {
    return { status: 403, error: "This person has an admin role. Remove it before suspending or banning them." };
  }
  return null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_SUSPENSION_DAYS = 7;
const MAX_SUSPENSION_DAYS = 365;

function suspensionDays(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return DEFAULT_SUSPENSION_DAYS;
  return Math.min(Math.max(n, 1), MAX_SUSPENSION_DAYS);
}

/**
 * The UPDATE that suspends or bans an account. A shorter suspension never cuts
 * a longer one short, and a second ban keeps the original date.
 * requireAuth and POST /auth/login read both columns (middleware/auth.js).
 */
function enforcementStatement(kind, userId, { until, now, note }) {
  if (kind === 'suspend') {
    return {
      sql: 'UPDATE users SET suspended_until = MAX(COALESCE(suspended_until, 0), ?), moderation_note = ? WHERE id = ?',
      args: [until, note, userId],
    };
  }
  return {
    sql: 'UPDATE users SET banned_at = COALESCE(banned_at, ?), moderation_note = ? WHERE id = ?',
    args: [now, note, userId],
  };
}

/**
 * Delete a removed item's hosted picture, unless something still uses it.
 * Best-effort: storage.remove never throws, and a failure here must not turn
 * a completed removal into an error.
 */
async function removeImageIfUnused(url) {
  const key = storage.keyFromUrl(url);
  if (!key) return false;
  try {
    const row = await db.get(
      `SELECT (SELECT COUNT(*) FROM posts WHERE image_url = ?)
            + (SELECT COUNT(*) FROM group_posts WHERE image_url = ?)
            + (SELECT COUNT(*) FROM places WHERE cover_url = ?)
            + (SELECT COUNT(*) FROM drink_groups WHERE avatar = ?)
            + (SELECT COUNT(*) FROM users WHERE avatar = ?) AS c`,
      [url, url, url, url, url]
    );
    if (Number(row?.c || 0) > 0) return false;
    await storage.remove(key);
    return true;
  } catch (e) {
    console.error('[moderation] image cleanup failed:', e.message);
    return false;
  }
}

/**
 * Remove one piece of content outright (the admin delete routes).
 * @returns {Promise<{removed: boolean, already_gone: boolean}>}
 */
async function removeContent(type, id) {
  const target = await loadTarget(type, id);
  if (!target) return { removed: false, already_gone: true };
  const stmts = removalStatements(type, id, target);
  if (!stmts) return { removed: false, already_gone: false };
  await db.batch(stmts);
  if (target.image) await removeImageIfUnused(target.image);
  return { removed: true, already_gone: false };
}

const MISSING_COLUMNS_ERROR =
  'The database is missing the suspension columns. Run scripts/sync-schema.js --apply, then try again.';

const PRIORITIES = ['P0', 'P1', 'P2', 'P3'];

// Reason prefixes that must never be triaged below P0/P1, whatever a moderator
// sets. Derived from the reason the REPORTER chose, so severity is decided by
// the claim, not by whoever picks the ticket up.
const FLOOR = [
  { test: /^csae/i, priority: 'P0' },
  { test: /self[_-]?harm|suicide/i, priority: 'P0' },
  { test: /threat|violence/i, priority: 'P1' },
  { test: /underage|minor/i, priority: 'P1' },
  { test: /harassment|hate/i, priority: 'P1' },
  { test: /unsafe_drinking/i, priority: 'P1' },
];

function flooredPriority(reason, requested) {
  for (const f of FLOOR) {
    if (f.test.test(String(reason || ''))) return f.priority;
  }
  return PRIORITIES.includes(requested) ? requested : 'P2';
}

// GET /api/admin/moderation/queue?status=&priority=&assigned=
router.get('/queue', requirePermission('reports.read'), async (req, res) => {
  try {
    const status = String(req.query.status || 'pending');
    const clauses = ['r.status = ?'];
    const args = [status];
    if (PRIORITIES.includes(req.query.priority)) {
      clauses.push('r.priority = ?');
      args.push(req.query.priority);
    }
    if (req.query.assigned === 'me') {
      clauses.push('r.assigned_to = ?');
      args.push(req.user.id);
    } else if (req.query.assigned === 'none') {
      clauses.push('r.assigned_to IS NULL');
    }

    const rows = await db.all(
      `SELECT r.*,
              rep.name  AS reporter_name,
              asg.name  AS assignee_name,
              CASE WHEN r.target_type = 'post' THEN (SELECT content FROM posts WHERE id = r.target_id) END AS post_content,
              CASE WHEN r.target_type = 'user' THEN (SELECT name    FROM users WHERE id = r.target_id) END AS target_user_name,
              -- Comment reports arrived with nothing attached: the queue resolved
              -- only 'post' and 'user', so a moderator saw a reason and no content
              -- to judge it against. The client can report comments now, so the
              -- queue has to be able to read them.
              CASE WHEN r.target_type = 'comment' THEN (SELECT content FROM comments WHERE id = r.target_id) END AS comment_content,
              CASE WHEN r.target_type = 'comment' THEN (SELECT u.name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = r.target_id) END AS comment_author_name,
              -- The same for EVERY target type (group posts, rating notes,
              -- events, groups, places, stories, profiles): what it says, where
              -- it sits, and who is behind it. The columns above stay for the
              -- clients that already read them.
              ${TARGET_COLUMNS},
              (SELECT COUNT(*) FROM reports x
                WHERE x.target_type = r.target_type AND x.target_id = r.target_id) AS reports_on_target
         FROM reports r
    LEFT JOIN users rep ON rep.id = r.reporter_id
    LEFT JOIN users asg ON asg.id = r.assigned_to
        WHERE ${clauses.join(' AND ')}
     ORDER BY CASE r.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END,
              r.created_at ASC
        LIMIT 200`,
      args
    );

    // Recompute the floor on read as well as write, so a queue built before the
    // floor existed still surfaces its P0s at the top.
    const withFloor = rows.map((r) => ({ ...withTargetFlags(r), priority: flooredPriority(r.reason, r.priority) }));
    withFloor.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
    res.json(withFloor);
  } catch (e) {
    console.error('[moderation] queue', e.message);
    res.status(500).json({ error: 'Could not load the queue.' });
  }
});

// Counts for the command centre.
router.get('/counts', requirePermission('reports.read'), async (req, res) => {
  try {
    const rows = await db.all(
      `SELECT priority, status, COUNT(*) AS c FROM reports GROUP BY priority, status`
    );
    const open = await db.get("SELECT COUNT(*) AS c FROM reports WHERE status = 'pending'");
    const csae = await db.get(
      "SELECT COUNT(*) AS c FROM reports WHERE status = 'pending' AND reason LIKE 'csae%'"
    );
    const unassigned = await db.get(
      "SELECT COUNT(*) AS c FROM reports WHERE status = 'pending' AND assigned_to IS NULL"
    );
    res.json({ open: open?.c || 0, csae: csae?.c || 0, unassigned: unassigned?.c || 0, breakdown: rows });
  } catch (e) {
    console.error('[moderation] counts', e.message);
    res.status(500).json({ error: 'Could not load counts.' });
  }
});

router.post('/:id/assign', requirePermission('reports.assign'), async (req, res) => {
  try {
    const to = req.body.user_id === null ? null : parseInt(req.body.user_id ?? req.user.id, 10);
    await db.run('UPDATE reports SET assigned_to = ? WHERE id = ?', [to, req.params.id]);
    res.json({ ok: true, assigned_to: to });
  } catch (e) {
    console.error('[moderation] assign', e.message);
    res.status(500).json({ error: 'Could not assign that.' });
  }
});

router.post('/:id/priority', requirePermission('reports.action'), async (req, res) => {
  try {
    const report = await db.get('SELECT reason FROM reports WHERE id = ?', [req.params.id]);
    if (!report) return res.status(404).json({ error: 'No such report.' });
    // A moderator cannot triage a child-safety report down the queue.
    const priority = flooredPriority(report.reason, req.body.priority);
    await db.run('UPDATE reports SET priority = ? WHERE id = ?', [priority, req.params.id]);
    res.json({ ok: true, priority, floored: priority !== req.body.priority });
  } catch (e) {
    console.error('[moderation] priority', e.message);
    res.status(500).json({ error: 'Could not set priority.' });
  }
});

// Resolve: what was done, and why — and now, DOING it.
//
// This used to write a label and nothing else. "content_removed" left the
// content up; "user_suspended" and "user_banned" left the account signed in,
// because nothing read suspended_until or banned_at. App Store guideline 1.2
// asks for reported content to be removed and abusive users ejected within 24
// hours, and the Terms promise it. So each outcome now carries itself out:
//
//   content_removed  the reported thing is deleted (a profile is cleared)
//   user_suspended   the account behind it is suspended for `days` (default 7)
//                    and the reported item is removed
//   user_banned      the account is banned and the reported item is removed
//
// ("The reported item" is a post, comment, group post, rating, story, message
// or event. A group or place is never removed as a side effect of acting on
// its creator.)
//
// Removal, enforcement and the report update go out as ONE batch: one
// subrequest, and all-or-nothing, so a report can never say "removed" about
// something that is still up.
//
// Each outcome needs the permission for what it does, on top of
// reports.action, and a written reason (`reason`, or `note` as the web console
// sends it) that lands in the audit log.
const ALLOWED = ['no_action', 'content_removed', 'user_warned', 'user_suspended', 'user_banned', 'escalated'];
const SHARED_TARGETS = new Set(['user', 'group', 'place']);

router.post('/:id/resolve', requirePermission('reports.action'), async (req, res) => {
  const resolution = String(req.body.resolution || '').trim();
  if (!ALLOWED.includes(resolution)) {
    return res.status(400).json({ error: `resolution must be one of: ${ALLOWED.join(', ')}` });
  }
  const note = String(req.body.note || '').trim().slice(0, 500);
  const reasonText = String(req.body.reason || req.body.note || '').trim();

  try {
    const report = await db.get('SELECT id, target_type, target_id FROM reports WHERE id = ?', [req.params.id]);
    if (!report) return res.status(404).json({ error: 'No such report.' });

    const type = String(report.target_type);
    const targetId = Number(report.target_id);
    const pointsAtSomething = !!TARGETS[type] && Number.isInteger(targetId) && targetId > 0;

    const suspend = resolution === 'user_suspended';
    const ban = resolution === 'user_banned';
    const enforce = suspend || ban;
    // A suspension or ban takes down the one item that earned it. Not a whole
    // group or place, though: other members' posts and ratings live in those,
    // and removing them is a separate, deliberate content_removed.
    const remove = resolution === 'content_removed'
      || (enforce && pointsAtSomething && !SHARED_TARGETS.has(type));

    if (resolution === 'content_removed' && !pointsAtSomething) {
      return res.status(400).json({
        error: type === 'ai_output'
          ? "Innkeeper replies aren't stored, so there's nothing to remove. Record no action, or escalate it."
          : "This report doesn't point at one item, so there's nothing to remove.",
      });
    }

    const needed = [];
    if (remove) needed.push(removePermission(type));
    if (suspend) needed.push('users.suspend');
    if (ban) needed.push('users.ban');
    for (const permission of needed) {
      const problem = permissionProblem(req, permission, { reasonText, reasonRequired: true });
      if (problem) return res.status(problem.status).json(problem.body);
    }

    const target = (remove || enforce) && pointsAtSomething
      ? await loadTarget(type, targetId, { standing: enforce })
      : null;

    // Whose account. Taken from the reported row; `user_id` in the body is
    // only consulted when the row is gone and nothing else can say.
    let account = null;
    if (enforce) {
      if (target && target.author_user_id != null) {
        account = {
          id: Number(target.author_user_id),
          is_admin: target.author_is_admin,
          admin_role: target.author_role,
          suspended_until: target.author_suspended_until,
          banned_at: target.author_banned_at,
        };
      } else if (req.body.user_id != null) {
        account = await loadAccount(parseInt(req.body.user_id, 10));
      } else {
        return res.status(400).json({
          error: "We couldn't tell whose account this is. The content may already be gone. Send user_id to name the account.",
        });
      }
      const refusal = enforcementRefusal(account, req.user.id);
      if (refusal) return res.status(refusal.status).json({ error: refusal.error });
    }

    const now = Date.now();
    const stmts = [];
    let removed = false;
    if (remove && target) {
      stmts.push(...removalStatements(type, targetId, target));
      removed = true;
    }

    let suspendedUntil = null;
    let bannedAt = null;
    if (enforce) {
      const modNote = `Report #${report.id}: ${reasonText}`.slice(0, 500);
      if (suspend) {
        const until = now + suspensionDays(req.body.days) * DAY_MS;
        suspendedUntil = Math.max(Number(account.suspended_until || 0), until);
        stmts.push(enforcementStatement('suspend', account.id, { until, note: modNote }));
      } else {
        bannedAt = Number(account.banned_at || 0) || now;
        stmts.push(enforcementStatement('ban', account.id, { now, note: modNote }));
      }
    }

    stmts.push({
      sql: `UPDATE reports SET status = ?, resolution = ?, resolved_by = ?, resolved_at = ?
             WHERE id = ?`,
      args: [resolution === 'escalated' ? 'escalated' : 'resolved', `${resolution}${note ? `: ${note}` : ''}`,
        req.user.id, now, report.id],
    });

    await db.batch(stmts);
    if (removed && target.image) await removeImageIfUnused(target.image);

    res.json({
      ok: true,
      resolution,
      removed,
      // Removal was asked for and the row was already gone: nothing left to do.
      already_gone: remove && !target,
      user_id: account ? account.id : null,
      suspended_until: suspendedUntil,
      banned_at: bannedAt,
    });
  } catch (e) {
    console.error('[moderation] resolve', e.message);
    if (isMissingColumn(e)) return res.status(503).json({ error: MISSING_COLUMNS_ERROR });
    res.status(500).json({ error: 'Could not resolve that.' });
  }
});

module.exports = router;
module.exports.flooredPriority = flooredPriority;
module.exports.TARGETS = TARGETS;
module.exports.TARGET_COLUMNS = TARGET_COLUMNS;
module.exports.withTargetFlags = withTargetFlags;
module.exports.removalStatements = removalStatements;
module.exports.removePermission = removePermission;
module.exports.removeContent = removeContent;
module.exports.loadAccount = loadAccount;
module.exports.enforcementRefusal = enforcementRefusal;
module.exports.enforcementStatement = enforcementStatement;
module.exports.suspensionDays = suspensionDays;
module.exports.DAY_MS = DAY_MS;
module.exports.MISSING_COLUMNS_ERROR = MISSING_COLUMNS_ERROR;

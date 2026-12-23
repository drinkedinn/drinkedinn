// server/middleware/auth.js
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');

// ── Account standing ────────────────────────────────────────────────────────
// A moderator's suspension or ban is a fact on the users row
// (suspended_until, banned_at). Until now nothing read either column, so the
// moderation queue could record "user_banned" while the account carried on as
// normal. They are read here, on the SAME query requireAuth already makes, so
// enforcement costs no extra Turso subrequest.
//
// Both columns arrive through db.js's ALTER list and scripts/sync-schema.js.
// A database that has not been synced yet would make every authenticated
// request fail with "no such column", so such an error drops back to the old
// SELECT and says so loudly in the log. Nothing can be suspended on such a
// database either: the moderation resolve writes the same columns and fails
// visibly.
//
// The fallback is retried, not remembered for good. A Worker isolate can live
// for hours, and the expected order is "deploy, then run sync-schema": had the
// first failure switched enforcement off for the life of the process, every
// isolate warmed before the sync would have kept letting banned accounts in
// long after the columns existed. Retrying costs one failed query per minute
// per isolate, and only while the columns are actually missing.
const standing = { missingSince: 0, retryMs: 60 * 1000 };

function isMissingColumn(err) {
  return /no such column/i.test(String(err?.message || ''));
}

/**
 * SELECT <columns>, suspended_until, banned_at FROM users WHERE <where>.
 * Falls back to the bare column list on a database that predates enforcement.
 */
async function getUserWithStanding(columns, where, args) {
  const due = !standing.missingSince || Date.now() - standing.missingSince >= standing.retryMs;
  if (due) {
    try {
      const row = await db.get(
        `SELECT ${columns}, suspended_until, banned_at FROM users WHERE ${where}`,
        args
      );
      if (standing.missingSince) {
        standing.missingSince = 0;
        console.error('[auth] users.suspended_until / banned_at found. Suspensions and bans are enforced again.');
      }
      return row;
    } catch (e) {
      if (!isMissingColumn(e)) throw e;
      standing.missingSince = Date.now();
      console.error(
        '[auth] users.suspended_until / banned_at are missing. Suspensions and bans ' +
        'are NOT enforced until scripts/sync-schema.js --apply has run.'
      );
    }
  }
  return db.get(`SELECT ${columns} FROM users WHERE ${where}`, args);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

function formatDay(ms) {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const APPEAL = 'If you think we got this wrong, email safety@drinkedinn.com.';

/**
 * Why this account may not be used right now, or null if it may.
 * Shared by requireAuth and POST /auth/login so both say the same thing.
 */
function accountBlock(user, now = Date.now()) {
  if (!user) return null;
  if (user.banned_at) {
    return {
      code: 'account_banned',
      error: `This account has been closed for breaking our community rules. ${APPEAL}`,
    };
  }
  const until = Number(user.suspended_until || 0);
  if (until > now) {
    return {
      code: 'account_suspended',
      until,
      error: `This account is suspended until ${formatDay(until)} for breaking our community rules. ${APPEAL}`,
    };
  }
  return null;
}

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

async function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let payload;
  try {
    // Algorithms pinned: without this, verify accepts whatever the token's own
    // header asks for.
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // A valid signature is not enough — the token must be a SESSION token.
  //
  // Other parts of the app sign single-purpose tokens with this same secret;
  // lib/lifecycle.js mints { sub, purpose: 'digest_unsub' } for the unsubscribe
  // link in every re-engagement email, valid for 60 days. Without this check
  // that link was a full bearer token for the account: anyone holding the URL
  // (a forwarded email, a shared inbox, a mail-security link scanner, browser
  // history) could send it as `Authorization: Bearer …` and read the user's
  // profile, messages and email address.
  //
  // routes/jobs.js already refuses a session token at the unsubscribe endpoint;
  // this is the same rule in the opposite direction.
  //
  // Tokens issued before `purpose` existed carry none, so they are still
  // accepted — only an explicitly non-session purpose is rejected.
  if (payload.purpose !== undefined && payload.purpose !== 'session') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // Support both new { sub } and legacy { id } token shapes during migration
  const userId = payload.sub ?? payload.id ?? payload.userId;
  const user = await getUserWithStanding(
    'id, email, is_admin, email_verified, token_version',
    'id = ?',
    [userId]
  );
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  // Revocation check: bump token_version in DB to log user out everywhere.
  //
  // A token with no `tv` counts as version 0 rather than skipping the check.
  // Skipping it meant any token predating the claim — including the 60-day
  // unsubscribe token above — survived "sign out everywhere" and a password
  // change indefinitely. Legacy sessions are unaffected while token_version is
  // still 0, and correctly die the moment it is bumped.
  if ((payload.tv ?? 0) !== (user.token_version ?? 0)) {
    return res.status(401).json({ error: 'Token revoked' });
  }

  // Suspended or banned: the session ends here. 401 rather than 403 on
  // purpose — both apps treat 401 as "sign out", which is what ejecting an
  // account has to mean; a 403 would leave the member signed in to an app
  // where every screen fails. The sign-in screen then shows the reason in
  // full, because POST /auth/login answers with the same message. `code` lets
  // a client say it straight away instead of "session expired".
  const block = accountBlock(user);
  if (block) return res.status(401).json(block);

  // The standing columns are an enforcement detail, not part of req.user.
  delete user.suspended_until;
  delete user.banned_at;
  req.user = user;
  next();
}

function requireVerified(req, res, next) {
  if (!req.user || req.user.email_verified !== 1) {
    return res.status(403).json({ error: 'Email not verified' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.is_admin !== 1) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}

// Default export is requireAuth for backward compat: const auth = require('../middleware/auth')
module.exports = requireAuth;
module.exports.requireAuth = requireAuth;
module.exports.requireVerified = requireVerified;
module.exports.requireAdmin = requireAdmin;
module.exports.accountBlock = accountBlock;
module.exports.getUserWithStanding = getUserWithStanding;
module.exports.isMissingColumn = isMissingColumn;
// Test hook: how long the missing-column fallback waits before asking again.
module.exports._standing = standing;

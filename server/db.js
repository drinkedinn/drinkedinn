const { createClient } = require('@libsql/client');
const bcrypt = require('bcryptjs');

// Created lazily, not at module load.
//
// Cloudflare validates a Worker by importing it at deploy time, before secrets
// are readable. Building the client eagerly meant TURSO_DB_URL was undefined,
// the 'file:' fallback kicked in, and the web client — which only speaks
// http/https/libsql — rejected it, failing the whole deploy.
//
// Deferring until first query also means an unconfigured database surfaces as a
// clear runtime error on one request rather than a crash at import.
let _client = null;
function client_() {
  if (_client) return _client;

  const url = process.env.TURSO_DB_URL
    || (typeof globalThis.WebSocketPair === 'undefined' ? 'file:./drinkeden.db' : null);

  if (!url) {
    throw new Error('[db] TURSO_DB_URL is not set. Workers cannot use a local file database.');
  }

  _client = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });
  return _client;
}

// ── Async helpers ──────────────────────────────────────────────────────────────

// get - returns first row or null
async function get(sql, args = []) {
  const r = await client_().execute({ sql, args });
  return r.rows[0] || null;
}

// all - returns array of rows
async function all(sql, args = []) {
  const r = await client_().execute({ sql, args });
  return r.rows;
}

// run - returns { lastInsertRowid, changes }
async function run(sql, args = []) {
  const r = await client_().execute({ sql, args });
  return { lastInsertRowid: Number(r.lastInsertRowid), changes: r.rowsAffected };
}

// exec - run raw SQL (for CREATE TABLE etc.)
async function exec(sql) {
  await client_().executeMultiple(sql);
}

// batch - multiple statements atomically
async function batch(stmts) {
  return client_().batch(stmts, 'write');
}

// ── init() — create tables and run migrations ─────────────────────────────────


// Seeded events and challenges are dated relative to the day the seed runs.
// Fixed dates went stale: every demo event fell into the past (GET /events
// shows only upcoming ones) and every challenge read as finished.
function seedDate(daysFromNow) {
  return new Date(Date.now() + daysFromNow * 86400000).toISOString().slice(0, 10);
}

async function init() {
  await exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      title TEXT DEFAULT 'DrinkedInn Member',
      avatar TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      drinks TEXT DEFAULT '{}',
      onboarded INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      drink TEXT DEFAULT '🥃',
      location TEXT DEFAULT '',
      lat REAL DEFAULT NULL,
      lng REAL DEFAULT NULL,
      image_url TEXT DEFAULT '',
      has_poll INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS cheers (
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, post_id)
    );
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS connections (
      user_id INTEGER NOT NULL,
      target_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, target_id)
    );
    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      drink TEXT DEFAULT '🍹',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      -- The photo and caption of a 24-hour moment. Both nullable: an
      -- emoji-only story (the web client's kind) has neither.
      image_url TEXT,
      caption TEXT
    );
    CREATE TABLE IF NOT EXISTS repours (
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, post_id)
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      actor_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      post_id INTEGER,
      read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      location TEXT DEFAULT '',
      drink TEXT DEFAULT '🥃',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS poll_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES posts(id)
    );
    CREATE TABLE IF NOT EXISTS poll_votes (
      user_id INTEGER NOT NULL,
      option_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, post_id)
    );
    CREATE TABLE IF NOT EXISTS drink_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      drink_name TEXT NOT NULL,
      distillery TEXT DEFAULT '',
      drink_type TEXT DEFAULT '',
      rating REAL NOT NULL,
      nose TEXT DEFAULT '',
      palate TEXT DEFAULT '',
      finish TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS collection (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      distillery TEXT DEFAULT '',
      drink_type TEXT DEFAULT '',
      vintage TEXT DEFAULT '',
      rating REAL DEFAULT 0,
      image_url TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS bucket_list (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      drink_name TEXT NOT NULL,
      checked INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS drink_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      drink_type TEXT DEFAULT '🥃',
      avatar TEXT DEFAULT '',
      -- NULLABLE on purpose: when the founder deletes their account the group
      -- survives for its members, with ownership orphaned rather than the
      -- group destroyed. While this was NOT NULL, deleting such a user hit a
      -- FOREIGN KEY violation and account deletion failed outright — see
      -- lib/deleteUser.js. Existing databases are migrated by
      -- scripts/sync-schema.js.
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (created_by) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS group_members (
      group_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT DEFAULT 'member',
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (group_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS group_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      drink TEXT DEFAULT '🥃',
      image_url TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (group_id) REFERENCES drink_groups(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id),
      FOREIGN KEY (receiver_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS event_rsvps (
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (event_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS challenges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      drink_emoji TEXT DEFAULT '🥃',
      end_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS challenge_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      challenge_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(challenge_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS agent_configs (
      key TEXT PRIMARY KEY,
      config_json TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS agent_decisions (
      id TEXT PRIMARY KEY,
      agent_role TEXT,
      agent_category TEXT,
      task TEXT,
      tier INTEGER,
      status TEXT,
      reasoning TEXT,
      action TEXT,
      guardrails TEXT,
      owner_feedback TEXT,
      decision_json TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME
    );
    CREATE TABLE IF NOT EXISTS agent_activities (
      id TEXT PRIMARY KEY,
      type TEXT,
      data_json TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_id INTEGER NOT NULL,
      code TEXT UNIQUE NOT NULL,
      referred_id INTEGER DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (referrer_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (reporter_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS featured_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL UNIQUE,
      featured_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (post_id) REFERENCES posts(id)
    );
    CREATE TABLE IF NOT EXISTS notification_prefs (
      user_id INTEGER PRIMARY KEY,
      cheers INTEGER DEFAULT 1,
      comments INTEGER DEFAULT 1,
      connections INTEGER DEFAULT 1,
      messages INTEGER DEFAULT 1,
      challenges INTEGER DEFAULT 1,
      digest_email INTEGER DEFAULT 1,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    -- ── Places pillar ────────────────────────────────────────────────────
    -- Canonical venues. A post's place_id points at one of these; multiple
    -- posts about the same "Sky Lounge, Kampala" collapse into one profile.
    CREATE TABLE IF NOT EXISTS places (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      category      TEXT DEFAULT '',
      city          TEXT DEFAULT '',
      country       TEXT DEFAULT '',
      lat           REAL DEFAULT NULL,
      lng           REAL DEFAULT NULL,
      cover_url     TEXT DEFAULT '',
      created_by    INTEGER,
      created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (created_by) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_places_name ON places(name);
    CREATE INDEX IF NOT EXISTS idx_places_city ON places(city);
    CREATE INDEX IF NOT EXISTS idx_places_country ON places(country);

    -- "Want to go" — one row per user/place pair (existence = saved).
    -- What a member thought of a place they went to.
    --
    -- Replaces drink_ratings, which scored a bottle on nose/palate/finish. The
    -- subject is the place now, so the vocabulary is a score and a note — the
    -- tasting-note fields had no meaning for a rooftop or a dining room.
    --
    -- UNIQUE on (user_id, place_id): a rating is an opinion, not a log. Going
    -- back and changing your mind should replace the old score rather than
    -- leave two.
    CREATE TABLE IF NOT EXISTS place_ratings (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL,
      place_id   INTEGER NOT NULL,
      rating     REAL NOT NULL,
      note       TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (place_id) REFERENCES places(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_place_rating_one_per_user ON place_ratings(user_id, place_id);
    CREATE INDEX IF NOT EXISTS idx_place_rating_place ON place_ratings(place_id);

    CREATE TABLE IF NOT EXISTS saved_places (
      user_id    INTEGER NOT NULL,
      place_id   INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, place_id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (place_id) REFERENCES places(id)
    );

    -- Been-here history. Multiple rows per user/place allowed (revisits).
    -- The country column is denormalised so the Trips grouping is a single scan.
    CREATE TABLE IF NOT EXISTS place_visits (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL,
      place_id   INTEGER NOT NULL,
      country    TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (place_id) REFERENCES places(id)
    );
    CREATE INDEX IF NOT EXISTS idx_visits_user ON place_visits(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_visits_place ON place_visits(place_id);

    -- ── Admin ────────────────────────────────────────────────────────────
    -- Role assignment. One role per admin; the role names and the permissions
    -- each carries live in lib/permissions.js, not here, so re-scoping a role
    -- does not need a migration.
    CREATE TABLE IF NOT EXISTS admin_roles (
      user_id    INTEGER PRIMARY KEY,
      role       TEXT NOT NULL,
      granted_by INTEGER,
      granted_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    -- Feature flags with a kill switch. An enabled=0 beats any targeting, so
    -- turning something off is one write and takes effect on the next
    -- evaluation — no App Store release needed to stop a bad feature.
    CREATE TABLE IF NOT EXISTS feature_flags (
      key         TEXT PRIMARY KEY,
      enabled     INTEGER NOT NULL DEFAULT 0,
      rollout_pct INTEGER NOT NULL DEFAULT 0,
      targeting   TEXT DEFAULT '{}',
      description TEXT DEFAULT '',
      updated_by  INTEGER,
      updated_at  INTEGER NOT NULL
    );

    -- Remote config: non-sensitive app behaviour changeable without a release
    -- (minimum supported version, upload limits, maintenance mode).
    CREATE TABLE IF NOT EXISTS app_config (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_by INTEGER,
      updated_at INTEGER NOT NULL
    );
  `);

  // Safe migrations for existing DBs
  const migrations = [
    `ALTER TABLE users ADD COLUMN drinks TEXT DEFAULT '{}'`,
    `ALTER TABLE users ADD COLUMN onboarded INTEGER DEFAULT 0`,
    `ALTER TABLE posts ADD COLUMN has_poll INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0`,
    `ALTER TABLE posts ADD COLUMN lat REAL DEFAULT NULL`,
    `ALTER TABLE posts ADD COLUMN lng REAL DEFAULT NULL`,
    `ALTER TABLE users ADD COLUMN referral_code TEXT DEFAULT NULL`,
    `ALTER TABLE users ADD COLUMN referred_by INTEGER DEFAULT NULL`,
    `ALTER TABLE users ADD COLUMN badge TEXT DEFAULT NULL`,
    `ALTER TABLE users ADD COLUMN verified INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN premium INTEGER DEFAULT 0`,
    // Security hardening columns
    `ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN verify_token TEXT`,
    `ALTER TABLE users ADD COLUMN verify_sent_at INTEGER`,
    `ALTER TABLE users ADD COLUMN date_of_birth TEXT`,
    `ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN locked_until INTEGER`,
    // Engagement engine — streaks (community participation, NOT drink volume)
    `ALTER TABLE users ADD COLUMN current_streak INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN longest_streak INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN streak_date TEXT`,
    `ALTER TABLE users ADD COLUMN last_active_date TEXT`,
    // Engagement engine — responsible push throttle state
    `ALTER TABLE users ADD COLUMN tz_offset_minutes INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN push_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN push_count_date TEXT`,
    // Engagement engine — batch duplicate notifications ("X and N others cheered")
    `ALTER TABLE notifications ADD COLUMN count INTEGER NOT NULL DEFAULT 1`,
    // Lifecycle email — last day we sent a re-engagement digest (yyyy-mm-dd)
    `ALTER TABLE users ADD COLUMN last_digest_date TEXT`,
    // Jurisdiction — drives the age gate, ad eligibility and assurance level.
    `ALTER TABLE users ADD COLUMN country_code TEXT`,
    // Age assurance: 0 self-declared, 1 age-estimated, 2 document-verified.
    // We store only the outcome — never an identity document.
    `ALTER TABLE users ADD COLUMN age_assurance_level INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN age_assurance_at INTEGER`,
    `ALTER TABLE users ADD COLUMN age_assurance_ref TEXT`,
    // Users can refuse brand content outright — a personal setting the ad
    // delivery gate checks before anything commercial.
    `ALTER TABLE users ADD COLUMN brand_content_opt_out INTEGER NOT NULL DEFAULT 0`,
    // Places pillar. Each post can anchor to a canonical place row. Nullable
    // during transition — free-text posts.location keeps working.
    `ALTER TABLE posts ADD COLUMN place_id INTEGER DEFAULT NULL`,
    // Interests-first onboarding — comma-separated slugs drive suggestions and
    // Explore's editorial sections when the account is too new for real signal.
    `ALTER TABLE users ADD COLUMN interests TEXT DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN home_city TEXT DEFAULT ''`,
    // Moderation queue. P0 is reserved for child-safety and immediate-harm
    // reports, which must never sit behind a pile of spam in a chronological
    // list — the whole point of a priority is that severity beats arrival time.
    `ALTER TABLE reports ADD COLUMN priority TEXT NOT NULL DEFAULT 'P2'`,
    `ALTER TABLE reports ADD COLUMN assigned_to INTEGER`,
    `ALTER TABLE reports ADD COLUMN resolved_by INTEGER`,
    `ALTER TABLE reports ADD COLUMN resolved_at INTEGER`,
    `ALTER TABLE reports ADD COLUMN resolution TEXT`,
    // Enforcement state, so a suspension is a fact on the account rather than
    // something implied by a missing row.
    `ALTER TABLE users ADD COLUMN suspended_until INTEGER`,
    `ALTER TABLE users ADD COLUMN banned_at INTEGER`,
    `ALTER TABLE users ADD COLUMN moderation_note TEXT`,
    // Stories kept only the emoji: the app uploaded a photo and sent a caption
    // and both were dropped, so every moment showed as a glyph on a gradient.
    `ALTER TABLE stories ADD COLUMN image_url TEXT`,
    `ALTER TABLE stories ADD COLUMN caption TEXT`,
  ];
  for (const sql of migrations) {
    try { await exec(sql); } catch {}
  }

  // Admin audit trail and password reset tables
  const securityTables = [
    `CREATE TABLE IF NOT EXISTS admin_audit (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       actor_id INTEGER NOT NULL,
       action TEXT NOT NULL,
       target_type TEXT,
       target_id TEXT,
       detail TEXT,
       created_at INTEGER NOT NULL
     )`,
    `CREATE TABLE IF NOT EXISTS password_resets (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       user_id INTEGER NOT NULL,
       token TEXT NOT NULL,
       expires_at INTEGER NOT NULL,
       used INTEGER NOT NULL DEFAULT 0
     )`,
    // ── Brand advertising ────────────────────────────────────────────────
    // A brand is a legal entity we have a contract with. `verified` is set by
    // an admin after checking they are who they claim — never self-serve.
    `CREATE TABLE IF NOT EXISTS brands (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       slug TEXT UNIQUE NOT NULL,
       legal_entity TEXT,
       contact_email TEXT,
       website TEXT,
       avatar TEXT DEFAULT '',
       bio TEXT DEFAULT '',
       verified INTEGER NOT NULL DEFAULT 0,
       status TEXT NOT NULL DEFAULT 'pending',
       created_at INTEGER NOT NULL
     )`,
    // Which platform users may act on behalf of a brand.
    `CREATE TABLE IF NOT EXISTS brand_members (
       brand_id INTEGER NOT NULL,
       user_id INTEGER NOT NULL,
       role TEXT NOT NULL DEFAULT 'manager',
       created_at INTEGER NOT NULL,
       PRIMARY KEY (brand_id, user_id)
     )`,
    // A campaign carries the commercial terms and the market list.
    // target_countries is a JSON array of ISO codes; delivery re-checks each
    // one against the jurisdiction rules at serve time regardless.
    `CREATE TABLE IF NOT EXISTS ad_campaigns (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       brand_id INTEGER NOT NULL,
       name TEXT NOT NULL,
       status TEXT NOT NULL DEFAULT 'draft',
       target_countries TEXT NOT NULL DEFAULT '[]',
       min_age_override INTEGER,
       daily_impression_cap INTEGER,
       starts_at INTEGER,
       ends_at INTEGER,
       created_at INTEGER NOT NULL
     )`,
    // Creative is reviewed by a human before it can ever serve.
    `CREATE TABLE IF NOT EXISTS ad_creatives (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       campaign_id INTEGER NOT NULL,
       headline TEXT NOT NULL,
       body TEXT DEFAULT '',
       image_url TEXT DEFAULT '',
       cta_label TEXT DEFAULT 'Learn more',
       cta_url TEXT,
       factual_only INTEGER NOT NULL DEFAULT 0,
       review_status TEXT NOT NULL DEFAULT 'pending',
       review_note TEXT,
       reviewed_by INTEGER,
       reviewed_at INTEGER,
       created_at INTEGER NOT NULL
     )`,
    // Delivery log — powers frequency capping and the composition reporting
    // brands require under the industry codes.
    `CREATE TABLE IF NOT EXISTS ad_events (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       creative_id INTEGER NOT NULL,
       campaign_id INTEGER NOT NULL,
       user_id INTEGER NOT NULL,
       kind TEXT NOT NULL,
       country_code TEXT,
       age_assured INTEGER NOT NULL DEFAULT 0,
       created_at INTEGER NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS idx_adev_user_day ON ad_events (user_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_adev_campaign ON ad_events (campaign_id, kind)`,

    // Age assurance attempts. We record the OUTCOME of a check and the
    // provider's opaque reference — never a document, image, or ID number.
    `CREATE TABLE IF NOT EXISTS age_checks (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       user_id INTEGER NOT NULL,
       provider TEXT NOT NULL,
       provider_ref TEXT NOT NULL,
       method TEXT,
       status TEXT NOT NULL DEFAULT 'pending',
       age_band TEXT,
       level INTEGER NOT NULL DEFAULT 0,
       country_code TEXT,
       created_at INTEGER NOT NULL,
       resolved_at INTEGER
     )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_agecheck_ref ON age_checks (provider, provider_ref)`,
    `CREATE INDEX IF NOT EXISTS idx_agecheck_user ON age_checks (user_id, status)`,

    // Blocking — required by Apple guideline 1.2 and Google Play's UGC policy.
    // blocker_id no longer sees, or is seen by, blocked_id anywhere in the app.
    `CREATE TABLE IF NOT EXISTS blocked_users (
       blocker_id INTEGER NOT NULL,
       blocked_id INTEGER NOT NULL,
       created_at INTEGER NOT NULL,
       PRIMARY KEY (blocker_id, blocked_id)
     )`,
    `CREATE INDEX IF NOT EXISTS idx_blocked_by ON blocked_users (blocker_id)`,
    `CREATE INDEX IF NOT EXISTS idx_blocked_of ON blocked_users (blocked_id)`,

    // Error reports from the server and the apps. Grouped by fingerprint so a
    // hundred occurrences of one bug are one row with a count, not a hundred
    // rows nobody reads.
    `CREATE TABLE IF NOT EXISTS error_reports (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       fingerprint TEXT NOT NULL UNIQUE,
       source TEXT NOT NULL,
       message TEXT NOT NULL,
       stack TEXT,
       route TEXT,
       platform TEXT,
       app_version TEXT,
       count INTEGER NOT NULL DEFAULT 1,
       users_affected INTEGER NOT NULL DEFAULT 0,
       status TEXT NOT NULL DEFAULT 'open',
       first_seen INTEGER NOT NULL,
       last_seen INTEGER NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS idx_err_status ON error_reports (status, last_seen)`,
    // Which users hit which error, so users_affected is a real count rather
    // than a guess. Kept separate so the group row stays small.
    `CREATE TABLE IF NOT EXISTS error_occurrences (
       fingerprint TEXT NOT NULL,
       user_id INTEGER,
       created_at INTEGER NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS idx_errocc ON error_occurrences (fingerprint, user_id)`,

    // Product analytics. First-party by design: no third-party SDK, no data
    // leaving our infrastructure, nothing to add to the privacy policy beyond
    // "we measure how the product is used".
    //
    // Deliberately NOT stored: IP addresses, post content, message text, or any
    // free-text a user typed. Events are a name plus small structured props.
    `CREATE TABLE IF NOT EXISTS analytics_events (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       user_id INTEGER,
       anon_id TEXT,
       name TEXT NOT NULL,
       props TEXT,
       platform TEXT,
       country_code TEXT,
       session_id TEXT,
       created_at INTEGER NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS idx_ae_name_time ON analytics_events (name, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_ae_user_time ON analytics_events (user_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_ae_day ON analytics_events (created_at)`,

    // Native push tokens (Expo). Separate from push_subscriptions because web
    // push needs an endpoint + key pair, while Expo is a single opaque token.
    `CREATE TABLE IF NOT EXISTS device_tokens (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       user_id INTEGER NOT NULL,
       token TEXT NOT NULL UNIQUE,
       platform TEXT,
       created_at INTEGER NOT NULL,
       last_seen INTEGER
     )`,
    `CREATE INDEX IF NOT EXISTS idx_devtok_user ON device_tokens (user_id)`,

    // Engagement engine — Web Push subscriptions (one row per device/endpoint)
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       user_id INTEGER NOT NULL,
       endpoint TEXT NOT NULL UNIQUE,
       p256dh TEXT NOT NULL,
       auth TEXT NOT NULL,
       created_at INTEGER NOT NULL
     )`,
  ];
  for (const sql of securityTables) {
    try { await exec(sql); } catch (e) {
      if (!/already exists/i.test(String(e.message))) console.error('[db] security table error:', e.message);
    }
  }

  // Admin is granted only via scripts/promoteAdmin.js — no email-based escalation here

  // Seed demo data
  const row = await get('SELECT COUNT(*) as count FROM users');
  const count = row?.count || 0;

  // Demo seeding is expensive (bcrypt for every account) and has no place in a
  // real deployment. Skipped on Workers, where it would also risk the CPU limit
  // on whichever unlucky request triggers first-run initialisation.
  const skipSeed = process.env.SKIP_DEMO_SEED === '1'
    || (typeof globalThis.WebSocketPair !== 'undefined');

  if (count === 0 && !skipSeed) {
    // Every value below mirrors what production holds after
    // scripts/remove-alcohol-content.js, so a fresh database looks like the live
    // app rather than the retired whisky journal. Emoji are limited to the
    // compose picker set (mobile/src/components/compose/DrinkPicker.js): a seeded
    // row must never show something a real user could not pick. Post images are
    // blank or reuse the place covers vetted in scripts/seed-places.js.
    // Places themselves come from scripts/seed-places.js.
    const seedUsers = [
      { name: 'Arjun Sharma',   email: 'arjun@demo.com',  pass: 'demo123', title: 'CFO @ Boring Corp | Chief Fun Officer @ Weekends', avatar: 'https://i.pravatar.cc/150?img=51' },
      { name: 'Priya Kapoor',   email: 'priya@demo.com',  pass: 'demo123', title: "Head of Legal | Rooftop Correspondent", avatar: 'https://i.pravatar.cc/150?img=47' },
      { name: 'Meera Lakhani',  email: 'meera@demo.com',  pass: 'demo123', title: "Director of Operations | Table-for-six Specialist", avatar: 'https://i.pravatar.cc/150?img=32' },
      { name: 'Dev Patel',      email: 'dev@demo.com',    pass: 'demo123', title: "Senior Engineer | Street Food Analyst", avatar: 'https://i.pravatar.cc/150?img=59' },
      { name: 'Sneha Rao',      email: 'sneha@demo.com',  pass: 'demo123', title: "Product Manager | Sunset Chaser", avatar: 'https://i.pravatar.cc/150?img=25' },
      { name: 'Vikram Tiwari',  email: 'vikram@demo.com', pass: 'demo123', title: "CEO | Big Plans, Small Tables", avatar: 'https://i.pravatar.cc/150?img=68' },
    ];

    const userIds = [];
    for (let i = 0; i < seedUsers.length; i++) {
      const u = seedUsers[i];
      const hash = bcrypt.hashSync(u.pass, 10);
      // drinks stays '{}': the taste profile it used to hold was retired.
      const { lastInsertRowid } = await run(
        'INSERT INTO users (name, email, password, title, avatar, drinks, onboarded) VALUES (?, ?, ?, ?, ?, ?, 1)',
        [u.name, u.email, hash, u.title, u.avatar, '{}']
      );
      userIds.push(lastInsertRowid);
    }

    const seedPosts = [
      { uid: userIds[0], content: "Found the best seven-seat coffee counter in Shinjuku. One record player, one owner, no menu.\n\nI've had better conversations in 2 hours here than in 10 years of corporate meetings.\n\nReminder: Life is short. Sit at the counter. ✨ #tokyo #shinjuku #lifeisshort", drink: "☕", loc: "🇯🇵 Tokyo, Japan", img: '' },
      { uid: userIds[1], content: "3 things I've learned from street food markets that no MBA could teach me:\n\n1. Always check the queue — locals know\n2. The process matters more than the result\n3. Good company makes everything better\n\nGreetings from Oaxaca 🌵 #streetfood #oaxaca #lifelessons #travel", drink: "🍽️", loc: "🇲🇽 Mexico City", img: '' },
      { uid: userIds[2], content: "Spent a weekend in the countryside outside Bordeaux. No emails. No Slack. No synergy. Just long lunches, good cheese, and actual human conversations.\n\nI forgot that trees exist. Highly recommend. #bordeaux #digitaldetox #france", drink: "🍽️", loc: "🇫🇷 Bordeaux, France", img: '' },
      { uid: userIds[3], content: "Five days in Munich and I have not debugged a single line of code. My brain is running on pretzels and long walks through the Englischer Garten.\n\nThis is what work-life balance actually looks like. 🥨 #munich #nocode #slowtravel", drink: "🧭", loc: "🇩🇪 Munich, Germany", img: '' },
      { uid: userIds[4], content: "Golden hour on a rooftop in Bali. The sky did that thing where it turns four colours at once.\n\nMy manager kept texting. I kept watching the sunset. 🌅\n\nGuess who won. #bali #goldenhour #rooftop #nowork", drink: "🌇", loc: "🇮🇩 Bali, Indonesia", img: '' },
      { uid: userIds[5], content: "Finally got the table I have been trying to book for a year.\n\nTook the whole team after we closed the deal. Not the business deal — the deal where we all agreed to stop pretending we enjoy networking events. ✨ #mumbai #thetable #nosmalltalk", drink: "🍽️", loc: "📍 Mumbai, India", img: '' },
    ];

    const postIds = [];
    for (const p of seedPosts) {
      const { lastInsertRowid } = await run(
        'INSERT INTO posts (user_id, content, drink, location, image_url) VALUES (?, ?, ?, ?, ?)',
        [p.uid, p.content, p.drink, p.loc, p.img]
      );
      postIds.push(lastInsertRowid);
    }

    for (let i = 0; i < postIds.length; i++) {
      for (let j = 0; j < userIds.length; j++) {
        if (j !== i && Math.random() > 0.35) {
          try { await run('INSERT OR IGNORE INTO cheers (user_id, post_id) VALUES (?, ?)', [userIds[j], postIds[i]]); } catch {}
        }
      }
    }

    const storyEmoji = ["🌇","☕","🍽️","🧭","🌙","🎉"];
    for (let i = 0; i < userIds.length; i++) {
      await run('INSERT INTO stories (user_id, drink) VALUES (?, ?)', [userIds[i], storyEmoji[i]]);
    }

    const seedEvents = [
      [userIds[0], "Coffee Tasting Evening", seedDate(24), 'Mumbai, India',    "☕"],
      [userIds[1], "Rooftop Sunset Meetup", seedDate(31), 'Bangalore, India', "🌇"],
      [userIds[2], "Cheese & Supper Night", seedDate(45), 'Delhi, India',     "🍽️"],
      [userIds[3], "Street Food Festival", seedDate(59), 'Pune, India',      "🍽️"],
    ];
    const eventIds = [];
    for (const e of seedEvents) {
      const { lastInsertRowid } = await run(
        'INSERT INTO events (user_id, title, date, location, drink) VALUES (?, ?, ?, ?, ?)', e
      );
      eventIds.push(lastInsertRowid);
    }
    for (let i = 0; i < eventIds.length; i++) {
      await run('INSERT OR IGNORE INTO event_rsvps (event_id, user_id) VALUES (?, ?)', [eventIds[i], seedEvents[i][0]]);
    }

    const seedGroups = [
      ["Rooftop Society 🌇", "For people who plan an evening around the view", "🌇", userIds[0]],
      ["Mumbai Table Circle 🍽️", "The city's best long lunches, meeting monthly", "🍽️", userIds[2]],
      ["Coffee Geeks ☕", "Hand-brewed, old-school filter, the lot", "☕", userIds[3]],
      ["Night Walkers 🌙", "Late streets, live music, nowhere to be", "🌙", userIds[4]],
    ];
    const groupIds = [];
    for (const g of seedGroups) {
      const { lastInsertRowid } = await run(
        'INSERT INTO drink_groups (name, description, drink_type, created_by) VALUES (?, ?, ?, ?)', g
      );
      groupIds.push(lastInsertRowid);
    }
    for (let gi = 0; gi < groupIds.length; gi++) {
      for (let ui = 0; ui < userIds.length; ui++) {
        const role = userIds[ui] === seedGroups[gi][3] ? 'admin' : (Math.random() > 0.4 ? 'member' : null);
        if (role) {
          try { await run('INSERT OR IGNORE INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)', [groupIds[gi], userIds[ui], role]); } catch {}
        }
      }
    }

    await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [groupIds[0], userIds[0], "Anyone been up to the terrace on Carter Road at sunset? Went last week — the light at 6:30 is unreal. 🌇", "🌇"]);
    await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [groupIds[0], userIds[5], "The quiet rooftop behind the old post office is criminally underrated. Fight me.", "🌇"]);
    await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [groupIds[1], userIds[2], "Bandra supper report: exceptional. If you see a table free at the corner place on Chapel Road, take it. #food", "🍽️"]);
    await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [groupIds[2], userIds[3], "The new filter coffee spot in Matunga → absolutely crushes it. 9/10, and the steel tumbler is correct. ☕", "☕"]);
    await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [groupIds[3], userIds[4], "Thursday live-music tip: the courtyard place in Lower Parel, 9pm, no cover. Summer in one evening. 🎶", "🎶"]);

    // drink_ratings, collection and bucket_list are not seeded: they belonged to
    // the retired taste hub, production has purged them, and nothing reads them.
    // Ratings, visits and saves now live in place_ratings / place_visits /
    // saved_places, seeded by scripts/seed-places.js.

    await run('INSERT INTO challenges (title, description, drink_emoji, end_date) VALUES (?, ?, ?, ?)', ["Five New Places", "Visit 5 places you have never been to before", "🧭", seedDate(100)]);
    await run('INSERT INTO challenges (title, description, drink_emoji, end_date) VALUES (?, ?, ?, ?)', ["City Rooftop Tour", "Find a great view in 3 different neighbourhoods", "🌇", seedDate(100)]);
    await run('INSERT INTO challenges (title, description, drink_emoji, end_date) VALUES (?, ?, ?, ?)', ["Neighbourhood Explorer", "Discover 3 independent spots near you", "✨", seedDate(100)]);

    const challenges = await all('SELECT id FROM challenges');
    if (challenges.length > 0) {
      for (const uid of userIds.slice(0, 4)) {
        try { await run('INSERT OR IGNORE INTO challenge_entries (challenge_id, user_id) VALUES (?, ?)', [challenges[0].id, uid]); } catch {}
      }
      for (const uid of userIds.slice(0, 2)) {
        try { await run('INSERT OR IGNORE INTO challenge_entries (challenge_id, user_id) VALUES (?, ?)', [challenges[1].id, uid]); } catch {}
      }
    }

    await run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', [userIds[1], userIds[0], "Hey Arjun! That Shinjuku coffee counter post was incredible. Where is it exactly?"]);
    await run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', [userIds[0], userIds[1], "Thanks Priya! It's the seven-seater off Golden Gai — no sign, just a blue door. Go before 11am 🌇"]);
    await run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', [userIds[1], userIds[0], "Perfect! Also coming to the rooftop sunset meetup — see you there!"]);

    console.log('✅ Database seeded with full demo data');
  }

  // Re-seed events/groups/challenges for existing DBs missing them
  try {
    const evRow = await get('SELECT COUNT(*) as count FROM events');
    if ((evRow?.count || 0) === 0) {
      for (const e of [[1, "Coffee Tasting Evening", seedDate(24), 'Mumbai, India', "☕"], [2, "Rooftop Sunset Meetup", seedDate(31), 'Bangalore, India', "🌇"], [3, "Cheese & Supper Night", seedDate(45), 'Delhi, India', "🍽️"], [4, "Street Food Festival", seedDate(59), 'Pune, India', "🍽️"]]) {
        await run('INSERT INTO events (user_id, title, date, location, drink) VALUES (?, ?, ?, ?, ?)', e);
      }
    }

    const gcRow = await get('SELECT COUNT(*) as count FROM drink_groups');
    if ((gcRow?.count || 0) === 0) {
      const gids = [];
      for (const g of [["Rooftop Society 🌇", "For people who plan an evening around the view", "🌇", 1], ["Mumbai Table Circle 🍽️", "The city's best long lunches, meeting monthly", "🍽️", 3], ["Coffee Geeks ☕", "Hand-brewed, old-school filter, the lot", "☕", 4], ["Night Walkers 🌙", "Late streets, live music, nowhere to be", "🌙", 5]]) {
        const { lastInsertRowid } = await run('INSERT INTO drink_groups (name, description, drink_type, created_by) VALUES (?, ?, ?, ?)', g);
        gids.push(lastInsertRowid);
      }
      const uids = (await all('SELECT id FROM users LIMIT 6')).map(u => u.id);
      for (let gi = 0; gi < gids.length; gi++) {
        for (let ui = 0; ui < uids.length; ui++) {
          try { await run('INSERT OR IGNORE INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)', [gids[gi], uids[ui], ui === gi ? 'admin' : 'member']); } catch {}
        }
      }
      await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [gids[0], 1, "Anyone been up to the terrace on Carter Road at sunset? Went last week — the light at 6:30 is unreal. 🌇", "🌇"]);
      await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [gids[1], 3, "Bandra supper report: exceptional. If you see a table free at the corner place on Chapel Road, take it. #food", "🍽️"]);
      await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [gids[2], 4, "The new filter coffee spot in Matunga → absolutely crushes it. 9/10, and the steel tumbler is correct. ☕", "☕"]);
      await run('INSERT INTO group_posts (group_id, user_id, content, drink) VALUES (?, ?, ?, ?)', [gids[3], 5, "Thursday live-music tip: the courtyard place in Lower Parel, 9pm, no cover. Summer in one evening. 🎶", "🎶"]);
    }

    const ccRow = await get('SELECT COUNT(*) as count FROM challenges');
    if ((ccRow?.count || 0) === 0) {
      await run('INSERT INTO challenges (title, description, drink_emoji, end_date) VALUES (?, ?, ?, ?)', ["Five New Places", "Visit 5 places you have never been to before", "🧭", seedDate(100)]);
      await run('INSERT INTO challenges (title, description, drink_emoji, end_date) VALUES (?, ?, ?, ?)', ["City Rooftop Tour", "Find a great view in 3 different neighbourhoods", "🌇", seedDate(100)]);
      await run('INSERT INTO challenges (title, description, drink_emoji, end_date) VALUES (?, ?, ?, ?)', ["Neighbourhood Explorer", "Discover 3 independent spots near you", "✨", seedDate(100)]);
    }

    // No re-seed for drink_ratings / collection / bucket_list. These blocks
    // refilled the purged taste-hub tables with whisky rows on every Node start.

    const msgcRow = await get('SELECT COUNT(*) as count FROM messages');
    if ((msgcRow?.count || 0) === 0) {
      await run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', [2, 1, "Hey Arjun! That Shinjuku coffee counter post was incredible. Where is it exactly?"]);
      await run('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)', [1, 2, "Thanks Priya! It's the seven-seater off Golden Gai — no sign, just a blue door. Go before 11am 🌇"]);
    }

    // Removed: a one-off migration that ran on EVERY Node start. It marked every
    // user onboarded and stamped an alcohol taste profile into users.drinks for
    // anyone whose value was '{}' (undoing scripts/remove-alcohol-content.js).
    // Forcing `onboarded` is the worse half: onboarding is where a new member
    // gives their date of birth and accepts the terms, so any Node process on the
    // production database (an old Vercel deployment, a local run with prod env)
    // let half-signed-up members skip the age gate. Onboarding is finished only
    // by the member now, the same as on the Worker, which never ran this.

    // Seed lat/lng for existing posts with known locations
    const locCoords = {
      '🇯🇵 Tokyo, Japan':       [35.6762, 139.6503],
      '🇲🇽 Mexico City':        [19.4326, -99.1332],
      '🇫🇷 Bordeaux, France':   [44.8378, -0.5792],
      '🇩🇪 Munich, Germany':    [48.1351, 11.5820],
      '🇮🇩 Bali, Indonesia':    [-8.3405, 115.0920],
      '📍 Mumbai, India':        [19.0760,  72.8777],
      '🇬🇧 London, UK':         [51.5074,  -0.1278],
      '📍 Bangalore, India':     [12.9716,  77.5946],
      '🇫🇷 Paris, France':      [48.8566,   2.3522],
      '🇬🇷 Santorini, Greece':  [36.3932,  25.4615],
      '🇮🇹 Tuscany, Italy':     [43.7711,  11.2486],
      '🇲🇽 Oaxaca, Mexico':     [17.0732,  -96.7266],
      '📍 Hyderabad, India':     [17.3850,  78.4867],
      '📍 Delhi, India':         [28.6139,  77.2090],
      '📍 Pune, India':          [18.5204,  73.8567],
      '📍 Goa, India':           [15.2993,  74.1240],
      '🇵🇹 Lisbon, Portugal':   [38.7223,  -9.1393],
    };
    for (const [loc, [lat, lng]] of Object.entries(locCoords)) {
      await run('UPDATE posts SET lat=?, lng=? WHERE location=? AND lat IS NULL', [lat, lng, loc]);
    }

  } catch (e) { console.error('Migration error:', e.message); }

  // Backchodi posts — add if fewer than 15 posts exist
  try {
    const pcRow = await get('SELECT COUNT(*) as count FROM posts');
    if ((pcRow?.count || 0) < 15) {
      const uids = (await all('SELECT id FROM users LIMIT 6')).map(u => u.id);
      const [u1, u2, u3, u4, u5, u6] = uids;

      // Production ids 7-23, same text as scripts/remove-alcohol-content.js.
      const backchodiPosts = [
        [u1, "Just submitted my Q3 performance review.\n\nKey achievements:\n✅ Found the rooftop with the best sunset in the city\n✅ Learned every barista's name at my local\n✅ Convinced my team that a 'walking meeting' should end somewhere with a view\n\nSeeking salary appraisal. DMs open. 🌇\n\n#performance #leadership #results #places", "🌇", "📍 Mumbai, India", ""],
        [u2, "Hot take: the best way to 'disrupt the industry' is to take the client somewhere with character instead of a beige meeting room.\n\nSuddenly everyone is 'aligned.' The deck 'makes sense.' The budget gets approved.\n\nI have 11 years of qualitative data. Will share it over dinner. 🌵\n\n#thoughtleadership #disruption #data", "🧭", "🇲🇽 Mexico City", ""],
        [u4, "My startup pitch:\n\nAn app that replaces your Monday standup with one good question and a change of scenery.\n\nSame amount of actual work gets done. Team morale goes from 2/10 to 9/10. Burnout drops 100%.\n\nSeeking $2M seed. I already have 6 co-founders. We are all out at the same table right now. 🍽️\n\n#startup #funding #innovation #novc", "🍽️", "🇬🇧 London, UK", ""],
        [u5, "Day 1 of my new rule: no laptops at dinner.\n\nLost 2 arguments. Missed a 'quick sync'. Got asked if I was okay three times.\n\nDay 2: best evening I have had in months. The rule stays. 📵\n\n#boundaries #bangalore #noscreens", "🌙", "📍 Bangalore, India", ""],
        [u6, "CEO update:\n\nQ1 goals were:\n1. Scale the product ✅\n2. Grow the team ✅\n3. Log off before 8pm ❌\n\n2 out of 3 ain't bad. Investors are very excited about our vision. Board dinner is somewhere with a view. Progress. ✨\n\n#leadership #transparency #vision", "🌇", "🇫🇷 Paris, France", ""],
        [u1, "My therapist asked what makes me feel at peace.\n\nI showed her a photo of the corner table at my local — 7pm, nobody in a hurry, the good light.\n\nShe said that is considered a healthy answer. ✨\n\n#mentalhealth #localspot", "☕", "📍 Mumbai, India", ""],
        [u2, "Unpopular opinion:\n\n'Networking events' would have 400% better ROI if they were held somewhere with actual character instead of a beige ballroom with lukewarm coffee in plastic cups.\n\nI have slides. I have data. I have receipts from 47 networking events.\n\nPing me. Let's disrupt the industry. 🌵\n\n#networking #thoughtleadership", "👥", "📍 Delhi, India", ""],
        [u4, "Bought a ₹40,000 Japanese chef's knife.\n\nImmediately used it to cut limes for a round of fresh lemonade.\n\nNo regrets. Zero. The knife understands its true calling. It has never been happier.\n\nThis is what finding purpose looks like. 🍽️\n\n#japaneseknife #priorities #invest", "🍽️", "📍 Pune, India", ""],
        [u5, "My 5-year plan:\n\nYear 1: Find the view\nYear 2: The view, but in nicer places\nYear 3: Places where the view is the whole point\nYear 4: Be known for having good taste in views\nYear 5: Write a LinkedIn post about my view journey\n\nCurrently on Year 3. Absolutely crushing it. 🌇\n\n#goals #planning #vision", "🌇", "🇬🇷 Santorini, Greece", "https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?w=600&q=80"],
        [u3, "Types of restaurant person:\n\nA) Actually knows food\nB) Pretends to know food\nC) Just really likes eating and doesn't care about A or B\n\nI am C. I have been C for 12 years. I will die C.\n\nC is the best type. Find yourself a C. Be the C.\n\n🍽️\n\n#food #bordeaux #authentic", "🍽️", "🇫🇷 Bordeaux, France", ""],
        [u1, "Life hack nobody asked for:\n\nReplace 'synergy' with 'dinner' in any corporate email and re-read it.\n\n\"Let's create some synergy\" → \"Let's create some dinner\"\n\"We need synergy across teams\" → \"We need dinner across teams\"\n\"Our synergy is off the charts\" → absolute poetry\n\nYou're welcome. ✨\n\n#productivity #corporate #synergy #lifehack", "✨", "📍 Mumbai, India", ""],
        [u2, "Just learned the actual difference between a tlayuda and a memela.\n\nI have been ordering the wrong one for 6 years.\n\nThis is the single most valuable piece of knowledge I have acquired in my entire 14-year career. My MBA has nothing on this moment.\n\n🌵 #oaxaca #streetfood #learning #nevertoolate", "🍽️", "🇲🇽 Oaxaca, Mexico", ""],
        [u4, "Wrote 400 lines of code. Deployed to prod. Everything worked on first try.\n\nClosed laptop.\n\nWalked to the biryani place.\n\nIn exactly that order.\n\nThis is what peak developer performance looks like. Nobody talks about this in engineering bootcamps. 🍽️\n\n#coding #biryani #developer #peakperformance", "🍽️", "📍 Hyderabad, India", ""],
        [u6, "Asked ChatGPT where to take someone who has had a hard week.\n\nIt said: \"Perhaps a good book and a fireplace.\"\n\nI closed the tab. Called Arjun. We figured it out ourselves.\n\nAI has limits. Friends with good taste do not. 👥\n\n#ai #friendship #mumbai", "👥", "📍 Mumbai, India", ""],
        [u3, "The 5 stages of ordering at a trattoria with no menu:\n\n1. \"I'm definitely getting something with tomatoes\"\n2. \"Actually... is that rabbit?\"\n3. \"I'm getting pecorino. Is anyone else getting pecorino?\"\n4. \"I think this is the greatest thing I've ever tasted\"\n5. \"Can I have more please\"\n\nRepeat until enlightened. 🍽️\n\n#tuscany #trattoria #italy #food", "🍽️", "🇮🇹 Tuscany, Italy", ""],
        [u5, "Convinced my entire team that our Friday wrap-up is better somewhere with a terrace.\n\nWe are now 45 minutes into a heated debate about whether pineapple belongs on a pizza.\n\nAll the work got done first. Morale is the highest it has ever been.\n\nBest. Friday. Ever. 🍍\n\n#teamwork #friday #pineapple", "🎉", "📍 Goa, India", "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=600&q=80"],
        [u6, "Honest out-of-office reply I want to send:\n\n\"I am on leave. I am on a rooftop in Lisbon. The food is excellent. There is a view of the Tagus. I am not checking email. I am not 'looping back'. I am not 'circling'.\n\nReturn date: when the view gets boring.\n\nUrgent matters: still not my problem.\"\n\n🌇✈️ #pto #outofoffice #lisbon #nosynergy", "🌇", "🇵🇹 Lisbon, Portugal", "https://images.unsplash.com/photo-1585208798174-6cedd86e019a?w=600&q=80"],
      ];

      for (const [uid, content, drink, loc, img] of backchodiPosts) {
        const { lastInsertRowid: pid } = await run(
          'INSERT INTO posts (user_id, content, drink, location, image_url) VALUES (?, ?, ?, ?, ?)',
          [uid, content, drink, loc, img]
        );
        for (const cuid of uids) {
          if (cuid !== uid && Math.random() > 0.3) {
            try { await run('INSERT OR IGNORE INTO cheers (user_id, post_id) VALUES (?, ?)', [cuid, pid]); } catch {}
          }
        }
      }
      console.log('✅ Backchodi posts seeded');
    }
  } catch (e) { console.error('Backchodi seed error:', e.message); }

  console.log('✅ DB init complete');
}

// `client` is exposed as a getter so callers still work, but nothing is
// constructed until it is actually touched.
module.exports = {
  get client() { return client_(); },
  get, all, run, exec, batch, init,
};

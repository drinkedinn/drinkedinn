const express = require('express');
const db = require('../db');
const auth = require('../middleware/auth');

const { excludeBlocked } = require('../lib/blocking');
const { screenContent } = require('../lib/contentFilter');

const router = express.Router();

// Matches CAPTION_MAX in the app's story composer, so the server never refuses
// a caption the composer let through.
const CAPTION_MAX = 140;

router.get('/', auth, async (req, res) => {
  try {
    // Blocking has to hold here too. This query took no parameters at all, so
    // a blocked member's story stayed in the blocker's rail — the one surface
    // in the app you cannot scroll past without seeing, since the rail sits at
    // the top of Home. Every other feed already filters (places, search,
    // messages, onboarding); stories was simply missed.
    //
    // s.* carries image_url and caption, which the story viewer reads.
    const stories = await db.all(`
      SELECT s.*, u.name, u.avatar FROM stories s
      JOIN users u ON s.user_id = u.id
      WHERE s.created_at > datetime('now', '-24 hours')
        AND ${excludeBlocked('s.user_id')}
      ORDER BY s.created_at DESC
    `, [req.user.id, req.user.id]);
    res.json(stories);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stories' });
  }
});

// The app's composer requires a photo, uploads it, then sends
// { drink, image_url, caption }. Only `drink` used to be stored, so every
// moment showed as an emoji on a gradient while the app said "Shared". The web
// client still sends `drink` alone, so the photo stays optional here.
router.post('/', auth, async (req, res) => {
  const { drink, image_url, caption } = req.body || {};
  const photo = typeof image_url === 'string' ? image_url.trim().slice(0, 500) : '';
  const words = typeof caption === 'string' ? caption.trim() : '';

  if (words.length > CAPTION_MAX) {
    return res.status(400).json({ error: `Captions are up to ${CAPTION_MAX} characters.` });
  }
  // Same pre-publish gate as posts: a caption is shown to everyone who opens
  // the story.
  const screen = screenContent(words, { noun: 'caption' });
  if (!screen.allowed) return res.status(422).json({ error: screen.reason });

  const glass = (typeof drink === 'string' && drink) || '✨';
  try {
    let lastInsertRowid;
    try {
      ({ lastInsertRowid } = await db.run(
        'INSERT INTO stories (user_id, drink, image_url, caption) VALUES (?, ?, ?, ?)',
        [req.user.id, glass, photo || null, words || null]
      ));
    } catch (e) {
      // The Worker never creates schema (server/worker.js): the two columns
      // reach production only through scripts/sync-schema.js --apply. If the
      // Worker is deployed first, every story share would 500. Fall back to
      // the old emoji-only row, which is what shipped before, and say so in
      // the log on every occurrence. Not cached, so it heals the moment the
      // sync has run.
      if (!/has no column named|no such column/i.test(String(e?.message || ''))) throw e;
      console.error(
        '[stories] stories.image_url / caption are missing: the photo and caption were NOT saved. ' +
        'Run node scripts/sync-schema.js --apply.'
      );
      ({ lastInsertRowid } = await db.run(
        'INSERT INTO stories (user_id, drink) VALUES (?, ?)', [req.user.id, glass]
      ));
    }
    const story = await db.get('SELECT s.*, u.name, u.avatar FROM stories s JOIN users u ON s.user_id = u.id WHERE s.id = ?', [lastInsertRowid]);
    res.json(story);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create story' });
  }
});

module.exports = router;

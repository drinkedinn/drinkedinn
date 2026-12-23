const express = require('express');
const db = require('../db');
const auth = require('../middleware/auth');
const { excludeBlocked } = require('../lib/blocking');
const { screenContent, screenFields } = require('../lib/contentFilter');
const router = express.Router();

// List all groups with membership info.
//
// LEFT JOIN on the founder in both reads: when a founder deletes their account
// lib/deleteUser.js sets created_by to NULL so the group survives for its
// members. An inner join dropped exactly those groups from the list and made
// their page 404, which undid the point of keeping them.
router.get('/', auth, async (req, res) => {
  try {
    const groups = await db.all(`
      SELECT g.*, u.name as creator_name, u.avatar as creator_avatar,
        (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) as member_count,
        (SELECT COUNT(*) FROM group_members WHERE group_id = g.id AND user_id = ?) as is_member
      FROM drink_groups g LEFT JOIN users u ON g.created_by = u.id
      ORDER BY member_count DESC
    `, [req.user.id]);
    res.json(groups);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
});

// Get single group with posts
router.get('/:id', auth, async (req, res) => {
  try {
    const group = await db.get(`
      SELECT g.*, u.name as creator_name,
        (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) as member_count,
        (SELECT COUNT(*) FROM group_members WHERE group_id = g.id AND user_id = ?) as is_member,
        (SELECT role FROM group_members WHERE group_id = g.id AND user_id = ?) as my_role
      FROM drink_groups g LEFT JOIN users u ON g.created_by = u.id WHERE g.id = ?
    `, [req.user.id, req.user.id, req.params.id]);
    if (!group) return res.status(404).json({ error: 'Group not found' });

    // Blocking is mutual (lib/blocking.js) and has to hold inside a group too.
    // Without these filters the app could only hide a blocked member's group
    // posts until the screen remounted; reopening the group brought them all
    // back. Filtered in SQL, so the page still costs the same three queries
    // however many posts or members there are.
    const posts = await db.all(`
      SELECT gp.*, u.name, u.avatar, u.title FROM group_posts gp
      JOIN users u ON gp.user_id = u.id
      WHERE gp.group_id = ? AND ${excludeBlocked('gp.user_id')}
      ORDER BY gp.created_at DESC LIMIT 50
    `, [req.params.id, req.user.id, req.user.id]);

    const members = await db.all(`
      SELECT u.id, u.name, u.avatar, u.title, gm.role FROM group_members gm
      JOIN users u ON gm.user_id = u.id
      WHERE gm.group_id = ? AND ${excludeBlocked('u.id')}
      ORDER BY gm.joined_at ASC LIMIT 20
    `, [req.params.id, req.user.id, req.user.id]);

    res.json({ ...group, posts, members });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch group' });
  }
});

// Create group
router.post('/', auth, async (req, res) => {
  const { name, description, drink_type } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Name required' });
  // The name and description are shown to everyone browsing groups, so they
  // pass the same pre-publish gate as a post.
  const screen = screenFields([name, description], { noun: 'group' });
  if (!screen.allowed) return res.status(422).json({ error: screen.reason });
  try {
    const { lastInsertRowid } = await db.run(
      'INSERT INTO drink_groups (name, description, drink_type, created_by) VALUES (?, ?, ?, ?)',
      [name.trim(), typeof description === 'string' ? description : '', drink_type || '👥', req.user.id]
    );
    await db.run('INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)', [lastInsertRowid, req.user.id, 'admin']);
    const group = await db.get('SELECT * FROM drink_groups WHERE id = ?', [lastInsertRowid]);
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create group' });
  }
});

// Join / leave group
router.post('/:id/join', auth, async (req, res) => {
  try {
    const exists = await db.get('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (exists) {
      const g = await db.get('SELECT created_by FROM drink_groups WHERE id = ?', [req.params.id]);
      if (g?.created_by === req.user.id) return res.status(400).json({ error: 'Cannot leave your own group' });
      await db.run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [req.params.id, req.user.id]);
      res.json({ joined: false });
    } else {
      await db.run('INSERT OR IGNORE INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)', [req.params.id, req.user.id, 'member']);
      res.json({ joined: true });
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to update group membership' });
  }
});

// Post in group
router.post('/:id/posts', auth, async (req, res) => {
  const { content, drink, image_url } = req.body || {};
  // A photo on its own is a post, as in the main feed. The group composer
  // allows it and uploads the photo before this call, so refusing empty text
  // threw the photo away and showed "Content required".
  const text = typeof content === 'string' ? content.trim() : '';
  const photo = typeof image_url === 'string' ? image_url.trim() : '';
  if (!text && !photo) return res.status(400).json({ error: 'Write something or add a photo.' });
  const screen = screenContent(text);
  if (!screen.allowed) return res.status(422).json({ error: screen.reason });
  try {
    const member = await db.get('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!member) return res.status(403).json({ error: 'Join the group first' });
    const { lastInsertRowid } = await db.run(
      'INSERT INTO group_posts (group_id, user_id, content, drink, image_url) VALUES (?, ?, ?, ?, ?)',
      [req.params.id, req.user.id, text, drink || '✨', photo]
    );
    const post = await db.get('SELECT gp.*, u.name, u.avatar, u.title FROM group_posts gp JOIN users u ON gp.user_id = u.id WHERE gp.id = ?', [lastInsertRowid]);
    res.json(post);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create group post' });
  }
});

module.exports = router;

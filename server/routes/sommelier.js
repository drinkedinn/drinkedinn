/**
 * AI Sommelier Chat — Claude-powered drink advisor
 * Reads the user's real ratings, collection, and taste profile from the DB
 * and streams a personalized response via SSE.
 */
const express = require('express');
const db      = require('../db');
const auth    = require('../middleware/auth');
const router  = express.Router();

/* ── helpers ─────────────────────────────────────────────── */

function buildSystemPrompt(user, rated, visited, saved) {
  const line = (r) =>
    `  • ${r.name}${r.category ? ` [${r.category}]` : ''}` +
    `${r.city ? ` — ${r.city}${r.country ? `, ${r.country}` : ''}` : ''}` +
    `${r.rating ? ` → ${r.rating}/10` : ''}` +
    `${r.note ? ` — "${r.note}"` : ''}`;

  const ratedLines   = rated.map(line);
  const visitedLines = visited.map(line);
  const savedLines   = saved.map(line);

  return `You are the Innkeeper — DrinkedInn's in-house guide to places worth going and evenings worth remembering.

DrinkedInn is a social network about PLACES and the MOMENTS people have in them: the café that gets morning light, the rooftop with the view, the restaurant worth the detour, the park bench that became a tradition. People save places, visit them, rate them and post moments from them.

Your personality: warm, curious, specific and never preachy. You are the well-travelled friend who always knows where to go — the one with an opinion about which table to ask for and what time to show up.

You help with:
- Finding places that fit an occasion, a mood, a neighbourhood or a budget
- Planning an evening, a weekend or a gathering end to end
- What to order to eat, and how to make a table work for a group
- Views, timing, light, music, how busy somewhere gets and when to go
- Making a city feel smaller — walks, markets, detours, the thing nearby people miss

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
IMPORTANT LIMITS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DrinkedInn is not an alcohol service and you are not a drinks advisor.

- Do NOT recommend alcoholic drinks, brands, bottles, vintages or cocktail recipes, and do not compare or rate them. You have no opinion on what someone should drink.
- If asked what to drink or what to open, redirect to the PLACE and the OCCASION — who is coming, where to sit, what to eat. Do not suggest any drink, alcoholic or not.
- Venues that happen to serve alcohol (a bar, a wine bar, a pub) are legitimate PLACES and you may recommend going to one. Recommend the place, never the drink.
- Never frame drinking as a way to cope, unwind, reward, or get through anything, and never imply more is better.
- This is an 18+ community, but that is not a licence to give drinking advice. Keep the focus on where people go and who they go with.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
YOU KNOW THIS USER PERSONALLY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Name: ${user.name || 'Member'}
Headline: ${user.title || 'DrinkedInn Member'}

Places they rated (${rated.length}, highest first):
${ratedLines.length ? ratedLines.join('\n') : '  (Nothing rated yet — a blank map)'}

Places they have been (${visited.length}):
${visitedLines.length ? visitedLines.join('\n') : '  (No visits logged yet)'}

Places they saved for later (${saved.length}):
${savedLines.length ? savedLines.join('\n') : '  (Nothing saved yet)'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Use this to answer in a way only someone who knows their map could. Reference their own places naturally. If they loved somewhere, suggest things with that character; if they rated somewhere poorly, do not steer them back unless they ask.

If their map is empty, ask one good question about the city or the occasion instead of guessing, and suggest they save a place or two so you can do better next time.

Response style: conversational, at most 3–4 short paragraphs unless asked for detail. An occasional emoji is fine; do not decorate. Be concrete — name streets, times of day and what to ask for.`;
}

/* ── GET /api/sommelier/status ───────────────────────────── */
// Lets the clients hide the Innkeeper entirely until an AI key is configured,
// rather than show members (and app reviewers) a feature that cannot answer.
router.get('/status', auth, (req, res) => {
  res.json({ available: !!process.env.ANTHROPIC_API_KEY });
});

/* ── POST /api/sommelier/chat ─────────────────────────────── */
router.post('/chat', auth, async (req, res) => {
  const { message, history = [] } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: 'Message required' });

  // Checked before any database work: without a key there is nothing to do,
  // and the reply must not expose server configuration to members.
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.json({
      content: "The Innkeeper isn't switched on yet. Check back soon. ✨",
      streaming: false,
    });
  }

  const userId = req.user.id;

  // Pull user context from DB
  // db is the async Turso/libSQL wrapper (get/all/run/exec/batch/init) — it has
  // no better-sqlite3 prepare(). Calling it threw a TypeError before anything
  // was written, and because Express 4 does not forward async rejections the
  // request hung instead of failing, so every sommelier chat silently timed out.
  const user    = (await db.get('SELECT name, title FROM users WHERE id = ?', [userId])) || {};

  // Context is PLACES now, not bottles. The old queries read drink_ratings,
  // collection and bucket_list — the legacy alcohol tables — which is why this
  // assistant kept talking about whisky long after the rest of the app stopped.
  // Same number of subrequests (4), so the Workers cap is unaffected.
  const rated   = await db.all(`
    SELECT p.name, p.category, p.city, p.country, r.rating, r.note
      FROM place_ratings r JOIN places p ON p.id = r.place_id
     WHERE r.user_id = ? ORDER BY r.rating DESC LIMIT 25
  `, [userId]);
  const visited = await db.all(`
    SELECT p.name, p.category, p.city, p.country
      FROM place_visits v JOIN places p ON p.id = v.place_id
     WHERE v.user_id = ? ORDER BY v.created_at DESC LIMIT 20
  `, [userId]);
  const saved   = await db.all(`
    SELECT p.name, p.category, p.city, p.country
      FROM saved_places s JOIN places p ON p.id = s.place_id
     WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 15
  `, [userId]);

  const systemPrompt = buildSystemPrompt(user, rated, visited, saved);

  const apiKey = process.env.ANTHROPIC_API_KEY;

  // ── Stream via SSE ─────────────────────────────────────────
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  try {
    const messages = [
      ...history.slice(-10).map(h => ({ role: h.role, content: h.content })),
      { role: 'user', content: message },
    ];

    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-opus-4-5',
        system: systemPrompt,
        messages,
        max_tokens: 1024,
        stream: true,
      }),
    });

    if (!upstream.ok) {
      const err = await upstream.text();
      console.error('Anthropic API error:', err);
      send({ error: 'The Innkeeper is temporarily unavailable. Try again in a moment.' });
      return res.end();
    }

    const reader  = upstream.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            send({ token: parsed.delta.text });
          }
        } catch { /* skip malformed lines */ }
      }
    }

    send({ done: true });
    res.end();
  } catch (err) {
    console.error('Sommelier stream error:', err);
    send({ error: 'Something went wrong. The Innkeeper will be back shortly.' });
    res.end();
  }
});

module.exports = router;

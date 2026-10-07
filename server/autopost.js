/**
 * DrinkedInn AutoPost Engine (async Turso compatible)
 * Each demo account posts 1-3 times daily at random times.
 * On Vercel: runs once per invocation (stateless). Locally: runs on interval.
 */

const db = require('./db');

// ── CONTENT LIBRARY ──────────────────────────────────────────────────────────
const POSTS = [
  { content: `Long day. Walked past the usual place, went in anyway, and ran into two people I hadn't seen in a year.\n\nStayed an hour longer than planned. Best decision of the week.\n\n#unplanned #goodcompany`, drink: '✨', location: '' },
  { content: `Annual review feedback:\n"You need to be more proactive."\n\nI proactively booked the corner table for Friday. Growth mindset activated.\n\n#performance #careerdevelopment`, drink: '🍽️', location: '' },
  { content: `Somebody asked what I did this weekend and I actually had an answer for once.\n\nA long table, six friends, nowhere to be.\n\n🎉 More of that.\n\n#weekend #thetable`, drink: '🎉', location: '' },
  { content: `The best hour of the week is the one right after you close the laptop and before anyone decides where to go.\n\nEverything is still possible in that hour.\n\n#fridayevening`, drink: '🌇', location: '' },
  { content: `Hot take: "let's circle back" is just corporate for "I hope you forget about this."\n\nI never forget. I just wait until Friday and bring it up at the table.\n\n#circlingback #corporatespeak`, drink: '👥', location: '' },
  { content: `Our company has 14 values.\n\nI can only remember 2: Friday lunch is on the house, and unlimited leave (which nobody takes).\n\nCurrently practising value #1.\n\n#companyculture`, drink: '🍽️', location: '' },
  { content: `The woman at the counter remembered my order from three months ago.\n\nI have colleagues who don't remember my name.\n\nThis is why I keep coming back here.\n\n#localspot #regulars`, drink: '☕', location: '' },
  { content: `Took the long way home tonight. Sat outside. Watched the street for twenty minutes doing absolutely nothing.\n\nNobody needed me. It was perfect.\n\n#slowevening`, drink: '🌙', location: '' },
  { content: `"We need to be more data-driven."\n\nSaid the person who just made a ₹2 crore decision based on a gut feeling in a cab.\n\nI have data that says the cab was the problem. #analytics`, drink: '🧭', location: '' },
  { content: `Corporate email translation guide:\n\n"As per my last email" = READ. THE. THREAD.\n"Going forward" = you messed up\n"Great question" = I have no idea\n"Let's align" = I don't trust you\n\nDecoded life. #corporatelife`, drink: '✨', location: '' },
  { content: `First time at a kissaten in Shinjuku tonight.\n\nSeven seats, one record player, the owner hand-brewing every cup like it mattered.\n\nNobody spoke. It was the best conversation I've had all month. 🇯🇵\n\n#tokyo #kissaten`, drink: '☕', location: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503 },
  { content: `Walked the harbour at 6am because I could not sleep.\n\nFishermen, one open bakery, fog sitting on the water.\n\nIf you know, you know.\n\n#earlymorning #harbour`, drink: '🌇', location: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { content: `Rooftop. 8pm. City going orange underneath us.\n\nThis is what adulting is supposed to feel like.\n\nNot spreadsheets. This. #rooftop #goldenhour`, drink: '🌇', location: '' },
  { content: `Found a place in Bangalore where the filter coffee comes in a steel tumbler and the owner argues with you about cricket.\n\nA BANGALORE institution that could embarrass any chain in the world.\n\nProud doesn't cover it. 🇮🇳\n\n#bangalorelife #filtercoffee`, drink: '☕', location: 'Bangalore, India', lat: 12.9716, lng: 77.5946 },
  { content: `That corner table by the window is what I imagine money can't buy.\n\nMorning light, no music, nobody rushing you.\n\nI stayed two hours. #cornertable`, drink: '🌇', location: '' },
  { content: `Friday evening with the whole team, outside, nobody checking Slack.\n\nThis is the real Q4 strategy.\n\n#teambuilding #friday`, drink: '👥', location: '' },
  { content: `New place in Pune with six things on the menu and all of them good.\n\nSix dishes. Each one a small essay on why life is worth living.\n\n#pune #smallmenu`, drink: '🍽️', location: 'Pune, India', lat: 18.5204, lng: 73.8567 },
  { content: `Steel tumbler. Two benches. A ceiling fan that has seen things.\n\nI'm not being ironic. This is nostalgia you can sit down in.\n\nSome things don't need to be premium to be perfect. #oldschool`, drink: '☕', location: '' },
  { content: `Just learned the correct accompaniment for biryani is a second plate of biryani.\n\nThis is not a hot take. This is scholarship.\n\n#biryani #research`, drink: '🍽️', location: '' },
  { content: `Dessert at 11pm on a Wednesday because someone got promoted.\n\nThis is what the office COULD look like if we stopped pretending professionalism means joyless.\n\n#celebrate`, drink: '🎉', location: '' },
  { content: `Theory: the quality of your evening is inversely proportional to how many meetings you had that day.\n\n4 meetings = a walk. 8 meetings = the long table. 12 meetings = the sea. #datadriven`, drink: '🧭', location: '' },
  { content: `Friday at 7pm is a completely different species of hour.\n\nThe week dissolved. Responsibilities are theoretical. The city looks like it was designed for exactly this.\n\n#fridayfeeling`, drink: '🌇', location: '' },
  { content: `A good neighbourhood spot is basically therapy, except the waiting room has better music and nobody writes anything down.\n\nOpen till midnight. #selfcare #localspot`, drink: '🎶', location: '' },
  { content: `Nobody talks about how picking the table at a new place is a personality test.\n\nI asked for the one by the window. They gave me the one by the kitchen.\n\nWe're not compatible. #standards`, drink: '🍽️', location: '' },
  { content: `The best conversations I've ever had happened around a table with good food and no phones.\n\nThe worst? Conference rooms with both.\n\n#nophones #thetable`, drink: '👥', location: '' },
  { content: `Quiz night with colleagues.\n\nWe lost.\n\nBut we came in first for "team that had the most fun losing", a category we invented at 10pm.\n\n#quiznight #teamwork`, drink: '🎉', location: '' },
  { content: `A great evening is:\n\n1% planning\n1% weather\n98% who shows up\n\nNo booking required. #goodcompany`, drink: '✨', location: '' },
];

const LOCATIONS = [
  { location: 'Mumbai, India', lat: 19.076, lng: 72.8777 },
  { location: 'Bangalore, India', lat: 12.9716, lng: 77.5946 },
  { location: 'Delhi, India', lat: 28.7041, lng: 77.1025 },
  { location: 'Pune, India', lat: 18.5204, lng: 73.8567 },
  { location: 'Goa, India', lat: 15.2993, lng: 74.124 },
  { location: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { location: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503 },
  { location: '', lat: null, lng: null },
  { location: '', lat: null, lng: null },
];

const rand = arr => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

/** Post 1-3 times for random demo users. Call this on a schedule or per-request. */
async function autoPostOnce() {
  try {
    const users = await db.all("SELECT id, name FROM users WHERE id > 1 AND onboarded = 1 ORDER BY RANDOM() LIMIT 6");
    if (!users.length) return;

    for (const user of users) {
      const count = randInt(1, 2);
      for (let i = 0; i < count; i++) {
        const base = rand(POSTS);
        const loc = base.location
          ? { location: base.location, lat: base.lat, lng: base.lng }
          : (Math.random() > 0.5 ? rand(LOCATIONS) : { location: '', lat: null, lng: null });

        const { lastInsertRowid: pid } = await db.run(
          'INSERT INTO posts (user_id, content, drink, location, lat, lng, image_url, has_poll) VALUES (?, ?, ?, ?, ?, ?, \'\', 0)',
          [user.id, base.content, base.drink, loc.location, loc.lat, loc.lng]
        );

        // Add random cheers
        const cheerUsers = await db.all('SELECT id FROM users WHERE id != ? ORDER BY RANDOM() LIMIT ?', [user.id, randInt(3, 10)]);
        for (const cu of cheerUsers) {
          try { await db.run('INSERT OR IGNORE INTO cheers (user_id, post_id) VALUES (?, ?)', [cu.id, pid]); } catch {}
        }
      }
    }
    console.log(`🤖 AutoPost: ${users.length} users posted`);
  } catch (e) {
    console.error('AutoPost error:', e.message);
  }
}

/** For local dev: schedule periodic posting */
function start() {
  // Post once on startup (after a delay to let DB init)
  setTimeout(autoPostOnce, 10000);
  // Then every 4 hours
  setInterval(autoPostOnce, 4 * 60 * 60 * 1000);
  console.log('🤖 AutoPost engine started (every 4 hours)');
}

// runOnce is the cron-trigger entry point on Workers, where setInterval does
// not exist. Same work, invoked by the platform instead of a timer.
module.exports = { start, autoPostOnce, runOnce: autoPostOnce };

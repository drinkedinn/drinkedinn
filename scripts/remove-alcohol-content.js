#!/usr/bin/env node
/**
 * scripts/remove-alcohol-content.js
 *
 * Rewrites the seeded CONTENT in the live database so nothing alcohol-related
 * is visible in the app. The app's chrome was repositioned around Places and
 * Moments earlier; the data was not, which left the UI alcohol-free while the
 * feed was still a whisky journal — incoherent, and the thing a store reviewer
 * actually reads.
 *
 * Why id -> exact-value maps rather than search/replace:
 *   An earlier pass used LIKE anchors and reported "would update" forever,
 *   because it anchored on text the rewrite PRESERVED. Writing explicit final
 *   values makes the script naturally idempotent (a second run writes the same
 *   bytes) and makes "did it work" answerable by re-reading the rows.
 *
 * Posts are UPDATEd in place, never deleted and re-inserted, so cheers,
 * comments and poll rows keep pointing at the right post.
 *
 * Emoji are restricted to the set the compose screen can actually produce
 * (mobile/src/components/compose/DrinkPicker.js), so seeded posts cannot show
 * something a real user could never pick.
 *
 *   node scripts/remove-alcohol-content.js            # dry run
 *   node scripts/remove-alcohol-content.js --apply
 */
const { createClient } = require('../server/node_modules/@libsql/client');

const APPLY = process.argv.includes('--apply');
const url = process.env.TURSO_DB_URL;
const token = process.env.TURSO_DB_AUTH_TOKEN;
if (!url) { console.error('TURSO_DB_URL is not set'); process.exit(1); }

// The ten the compose picker offers. Anything outside this set is a bug.
const ALLOWED = ['✨','🌇','🍽️','🎶','👥','🧭','☕','🌙','🎉','🏖️'];

const POSTS = {
  1:  { drink: '☕', content: `Found the best seven-seat coffee counter in Shinjuku. One record player, one owner, no menu.\n\nI've had better conversations in 2 hours here than in 10 years of corporate meetings.\n\nReminder: Life is short. Sit at the counter. ✨ #tokyo #shinjuku #lifeisshort` },
  2:  { drink: '🍽️', content: `3 things I've learned from street food markets that no MBA could teach me:\n\n1. Always check the queue — locals know\n2. The process matters more than the result\n3. Good company makes everything better\n\nGreetings from Oaxaca 🌵 #streetfood #oaxaca #lifelessons #travel` },
  3:  { drink: '🍽️', content: `Spent a weekend in the countryside outside Bordeaux. No emails. No Slack. No synergy. Just long lunches, good cheese, and actual human conversations.\n\nI forgot that trees exist. Highly recommend. #bordeaux #digitaldetox #france` },
  4:  { drink: '🧭', content: `Five days in Munich and I have not debugged a single line of code. My brain is running on pretzels and long walks through the Englischer Garten.\n\nThis is what work-life balance actually looks like. 🥨 #munich #nocode #slowtravel` },
  5:  { drink: '🌇', content: `Rooftop sundowner in Bali. The sky did that thing where it turns four colours at once.\n\nMy manager kept texting. I kept watching the sunset. 🌅\n\nGuess who won. #bali #sundowner #rooftop #nowork` },
  6:  { drink: '🍽️', content: `Finally got the table I have been trying to book for a year.\n\nTook the whole team after we closed the deal. Not the business deal — the deal where we all agreed to stop pretending we enjoy networking events. ✨ #mumbai #thetable #nosmalltalk` },
  7:  { drink: '🌇', content: `Just submitted my Q3 performance review.\n\nKey achievements:\n✅ Found the rooftop with the best sunset in the city\n✅ Learned every barista's name at my local\n✅ Convinced my team that a 'walking meeting' should end somewhere with a view\n\nSeeking salary appraisal. DMs open. 🌇\n\n#performance #leadership #results #places` },
  8:  { drink: '🧭', content: `Hot take: the best way to 'disrupt the industry' is to take the client somewhere with character instead of a beige meeting room.\n\nSuddenly everyone is 'aligned.' The deck 'makes sense.' The budget gets approved.\n\nI have 11 years of qualitative data. Will share it over dinner. 🌵\n\n#thoughtleadership #disruption #data` },
  9:  { drink: '🍽️', content: `My startup pitch:\n\nAn app that replaces your Monday standup with one good question and a change of scenery.\n\nSame amount of actual work gets done. Team morale goes from 2/10 to 9/10. Burnout drops 100%.\n\nSeeking $2M seed. I already have 6 co-founders. We are all out at the same table right now. 🍽️\n\n#startup #funding #innovation #novc` },
  10: { drink: '🌙', content: `Day 1 of my new rule: no laptops at dinner.\n\nLost 2 arguments. Missed a 'quick sync'. Got asked if I was okay three times.\n\nDay 2: best evening I have had in months. The rule stays. 📵\n\n#boundaries #bangalore #noscreens` },
  11: { drink: '🌇', content: `CEO update:\n\nQ1 goals were:\n1. Scale the product ✅\n2. Grow the team ✅\n3. Log off before 8pm ❌\n\n2 out of 3 ain't bad. Investors are very excited about our vision. Board dinner is somewhere with a view. Progress. ✨\n\n#leadership #transparency #vision` },
  12: { drink: '☕', content: `My therapist asked what makes me feel at peace.\n\nI showed her a photo of the corner table at my local — 7pm, nobody in a hurry, the good light.\n\nShe said that is considered a healthy answer. ✨\n\n#mentalhealth #localspot` },
  13: { drink: '👥', content: `Unpopular opinion:\n\n'Networking events' would have 400% better ROI if they were held somewhere with actual character instead of a beige ballroom with lukewarm coffee in plastic cups.\n\nI have slides. I have data. I have receipts from 47 networking events.\n\nPing me. Let's disrupt the industry. 🌵\n\n#networking #thoughtleadership` },
  14: { drink: '🍽️', content: `Bought a ₹40,000 Japanese chef's knife.\n\nImmediately used it to cut limes for a round of fresh lemonade.\n\nNo regrets. Zero. The knife understands its true calling. It has never been happier.\n\nThis is what finding purpose looks like. 🍽️\n\n#japaneseknife #priorities #invest` },
  15: { drink: '🌇', content: `My 5-year plan:\n\nYear 1: Find the view\nYear 2: The view, but in nicer places\nYear 3: Places where the view is the whole point\nYear 4: Be known for having good taste in views\nYear 5: Write a LinkedIn post about my view journey\n\nCurrently on Year 3. Absolutely crushing it. 🌇\n\n#goals #planning #vision` },
  16: { drink: '🍽️', content: `Types of restaurant person:\n\nA) Actually knows food\nB) Pretends to know food\nC) Just really likes eating and doesn't care about A or B\n\nI am C. I have been C for 12 years. I will die C.\n\nC is the best type. Find yourself a C. Be the C.\n\n🍽️\n\n#food #bordeaux #authentic` },
  17: { drink: '✨', content: `Life hack nobody asked for:\n\nReplace 'synergy' with 'dinner' in any corporate email and re-read it.\n\n"Let's create some synergy" → "Let's create some dinner"\n"We need synergy across teams" → "We need dinner across teams"\n"Our synergy is off the charts" → absolute poetry\n\nYou're welcome. ✨\n\n#productivity #corporate #synergy #lifehack` },
  18: { drink: '🍽️', content: `Just learned the actual difference between a tlayuda and a memela.\n\nI have been ordering the wrong one for 6 years.\n\nThis is the single most valuable piece of knowledge I have acquired in my entire 14-year career. My MBA has nothing on this moment.\n\n🌵 #oaxaca #streetfood #learning #nevertoolate` },
  19: { drink: '🍽️', content: `Wrote 400 lines of code. Deployed to prod. Everything worked on first try.\n\nClosed laptop.\n\nWalked to the biryani place.\n\nIn exactly that order.\n\nThis is what peak developer performance looks like. Nobody talks about this in engineering bootcamps. 🍽️\n\n#coding #biryani #developer #peakperformance` },
  20: { drink: '👥', content: `Asked ChatGPT where to take someone who has had a hard week.\n\nIt said: "Perhaps a good book and a fireplace."\n\nI closed the tab. Called Arjun. We figured it out ourselves.\n\nAI has limits. Friends with good taste do not. 👥\n\n#ai #friendship #mumbai` },
  21: { drink: '🍽️', content: `The 5 stages of ordering at a trattoria with no menu:\n\n1. "I'm definitely getting something with tomatoes"\n2. "Actually... is that rabbit?"\n3. "I'm getting pecorino. Is anyone else getting pecorino?"\n4. "I think this is the greatest thing I've ever tasted"\n5. "Can I have more please"\n\nRepeat until enlightened. 🍽️\n\n#tuscany #trattoria #italy #food` },
  22: { drink: '🎉', content: `Convinced my entire team that our Friday wrap-up is better somewhere with a terrace.\n\nWe are now 45 minutes into a heated debate about whether pineapple belongs on a pizza.\n\nAll the work got done first. Morale is the highest it has ever been.\n\nBest. Friday. Ever. 🍍\n\n#teamwork #friday #pineapple` },
  23: { drink: '🌇', content: `Honest out-of-office reply I want to send:\n\n"I am on leave. I am on a rooftop in Lisbon. The food is excellent. There is a view of the Tagus. I am not checking email. I am not 'looping back'. I am not 'circling'.\n\nReturn date: when the view gets boring.\n\nUrgent matters: still not my problem."\n\n🌇✈️ #pto #outofoffice #lisbon #nosynergy` },
};

// Titles only. Emails are login identifiers and are deliberately left alone.
const USER_TITLES = {
  2: 'Head of Legal | Rooftop Correspondent',
  3: 'Director of Operations | Table-for-six Specialist',
  4: 'Senior Engineer | Street Food Analyst',
  5: 'Product Manager | Sunset Chaser',
  6: 'CEO | Big Plans, Small Tables',
  7: 'Founder',
};

// Gamified consumption. The single most store-hostile content in the database:
// a challenge that asks people to drink more things is a straight violation.
const CHALLENGES = {
  1: { title: 'Five New Places', description: 'Visit 5 places you have never been to before this month', drink_emoji: '🧭' },
  2: { title: 'City Rooftop Tour', description: 'Find a great view in 3 different neighbourhoods', drink_emoji: '🌇' },
  3: { title: 'Neighbourhood Explorer', description: 'Discover 3 independent spots near you', drink_emoji: '✨' },
};

const GROUPS = {
  1: { name: 'Rooftop Society 🌇', description: 'For people who plan an evening around the view', drink_type: '🌇' },
  2: { name: 'Mumbai Table Circle 🍽️', description: "The city's best long lunches, meeting monthly", drink_type: '🍽️' },
  3: { name: 'Coffee Geeks ☕', description: 'Hand-brewed, old-school filter, the lot', drink_type: '☕' },
  4: { name: 'Night Walkers 🌙', description: 'Late streets, live music, nowhere to be', drink_type: '🌙' },
};

const EVENTS = {
  1: { title: 'Coffee Tasting Evening', drink: '☕' },
  2: { title: 'Rooftop Sundowner',     drink: '🌇' },
  3: { title: 'Cheese & Supper Night', drink: '🍽️' },
  4: { title: 'Street Food Festival',  drink: '🍽️' },
};

const GROUP_POSTS = {
  1: { drink: '🌇', content: `Anyone been up to the terrace on Carter Road at sunset? Went last week — the light at 6:30 is unreal. 🌇` },
  2: { drink: '🌇', content: `The quiet rooftop behind the old post office is criminally underrated. Fight me.` },
  3: { drink: '🍽️', content: `Bandra supper report: exceptional. If you see a table free at the corner place on Chapel Road, take it. #food` },
  4: { drink: '☕', content: `The new filter coffee spot in Matunga → absolutely crushes it. 9/10, and the steel tumbler is correct. ☕` },
  5: { drink: '🎶', content: `Thursday live-music tip: the courtyard place in Lower Parel, 9pm, no cover. Summer in one evening. 🎶` },
};

// Stories carry only an emoji badge.
const STORIES = { 1: '🌇', 2: '☕', 3: '🍽️', 4: '🧭', 5: '🌙', 6: '🎉' };

const MESSAGES = {
  1: `Hey Arjun! That Shinjuku coffee counter post was incredible. Where is it exactly?`,
  2: `Thanks Priya! It's the seven-seater off Golden Gai — no sign, just a blue door. Go before 11am 🌇`,
  3: `Perfect! Also coming to the rooftop sundowner on the 10th — see you there!`,
};

// The taste hub was retired; this JSON was keyed by alcohol emoji and nothing
// reads it any more. Blanking it stops it resurfacing in any future feature.
const BLANK_DRINKS_FOR = [1, 2, 3, 4, 5, 6, 7, 8];

// Dead alcohol data: nothing user-facing reads these now (badges and the
// Innkeeper were both repointed at the place tables). Left in place they are a
// landmine for any future feature that joins them.
const PURGE = ['drink_ratings', 'collection', 'bucket_list'];

(async () => {
  const c = createClient({ url, authToken: token });
  const stmts = [];
  const add = (sql, args) => stmts.push({ sql, args });

  for (const [id, p] of Object.entries(POSTS)) {
    if (!ALLOWED.includes(p.drink)) throw new Error(`post ${id}: emoji ${p.drink} is not in the compose picker set`);
    add('UPDATE posts SET content = ?, drink = ? WHERE id = ?', [p.content, p.drink, Number(id)]);
  }
  for (const [id, t] of Object.entries(USER_TITLES)) add('UPDATE users SET title = ? WHERE id = ?', [t, Number(id)]);
  for (const id of BLANK_DRINKS_FOR) add("UPDATE users SET drinks = '{}' WHERE id = ?", [id]);
  for (const [id, v] of Object.entries(CHALLENGES)) add('UPDATE challenges SET title = ?, description = ?, drink_emoji = ? WHERE id = ?', [v.title, v.description, v.drink_emoji, Number(id)]);
  for (const [id, v] of Object.entries(GROUPS)) add('UPDATE drink_groups SET name = ?, description = ?, drink_type = ? WHERE id = ?', [v.name, v.description, v.drink_type, Number(id)]);
  for (const [id, v] of Object.entries(EVENTS)) add('UPDATE events SET title = ?, drink = ? WHERE id = ?', [v.title, v.drink, Number(id)]);
  for (const [id, v] of Object.entries(GROUP_POSTS)) add('UPDATE group_posts SET content = ?, drink = ? WHERE id = ?', [v.content, v.drink, Number(id)]);
  for (const [id, d] of Object.entries(STORIES)) add('UPDATE stories SET drink = ? WHERE id = ?', [d, Number(id)]);
  for (const [id, m] of Object.entries(MESSAGES)) add('UPDATE messages SET content = ? WHERE id = ?', [m, Number(id)]);
  for (const t of PURGE) add(`DELETE FROM ${t}`, []);

  console.log(`statements: ${stmts.length}`);
  const counts = async () => {
    const o = {};
    for (const t of ['posts', 'users', 'challenges', 'drink_groups', 'events', 'group_posts', 'stories', 'messages', ...PURGE]) {
      o[t] = Number((await c.execute(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n);
    }
    return o;
  };
  const before = await counts();
  console.log('rows before:', JSON.stringify(before));

  if (!APPLY) { console.log('\nDry run. Re-run with --apply.'); return; }

  // One batch: atomic, and one subrequest rather than sixty.
  await c.batch(stmts, 'write');
  const after = await counts();
  console.log('rows after: ', JSON.stringify(after));

  for (const t of ['posts', 'users', 'challenges', 'drink_groups', 'events', 'group_posts', 'stories', 'messages']) {
    if (before[t] !== after[t]) console.log(`  WARNING: ${t} row count changed ${before[t]} -> ${after[t]} (updates must not insert or delete)`);
  }
  console.log('applied.');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });

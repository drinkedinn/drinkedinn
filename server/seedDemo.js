/**
 * DrinkedInn — Demo Account Seeder
 * Seeds 50 realistic accounts with posts, connections, cheers
 * Run: node server/seedDemo.js
 * Or auto-runs from index.js if users < 50
 */

const db   = require('./db');
const bcry = require('bcryptjs');

const HASH = bcry.hashSync('demo123', 10);

// ─── 43 new users (6 already exist) ────────────────────────────────────────
const NEW_USERS = [
  { name:'Rahul Mehta',           email:'rahul@drinkeden.app',     title:'VP Marketing | Weekend Sea-Face Philosopher', avatar:'https://i.pravatar.cc/150?img=11' },
  { name:'Ananya Singh',          email:'ananya@drinkeden.app',    title:'UX Designer | A Good Café Is My Design System', avatar:'https://i.pravatar.cc/150?img=9' },
  { name:'Karan Malhotra',        email:'karan@drinkeden.app',     title:'Investment Banker | Tasting-Menu Budget, Bonus Pending', avatar:'https://i.pravatar.cc/150?img=15' },
  { name:'Shreya Iyer',           email:'shreya@drinkeden.app',    title:'Founder @ TableLab | Disrupting Boring Evenings One Plan At A Time', avatar:'https://i.pravatar.cc/150?img=26' },
  { name:'Rohit Verma',           email:'rohit@drinkeden.app',     title:'Data Scientist | My Models Run On Filter Coffee', avatar:'https://i.pravatar.cc/150?img=17' },
  { name:'Pooja Nair',            email:'pooja@drinkeden.app',     title:'Brand Manager | Food Critic in Training (Failing Gloriously)', avatar:'https://i.pravatar.cc/150?img=23' },
  { name:'Aditya Kumar',          email:'aditya@drinkeden.app',    title:'Product Manager @ PlanStack | Roadmap: More Weekends', avatar:'https://i.pravatar.cc/150?img=13' },
  { name:'Divya Sharma',          email:'divya@drinkeden.app',     title:'Travel Blogger | 40 Countries, 400 Viewpoints, 0 Regrets', avatar:'https://i.pravatar.cc/150?img=29' },
  { name:'Nikhil Patel',          email:'nikhil@drinkeden.app',    title:'CTO | Ships Code & Street-Food Reviews with Equal Passion', avatar:'https://i.pravatar.cc/150?img=18' },
  { name:'Prachi Gupta',          email:'prachi@drinkeden.app',    title:'CMO @ GoodPlaces | Making Brands Memorable Since 2015', avatar:'https://i.pravatar.cc/150?img=27' },
  { name:'Sameer Bose',           email:'sameer@drinkeden.app',    title:'Strategy Consultant | My Advice Gets Better After a Long Walk', avatar:'https://i.pravatar.cc/150?img=19' },
  { name:'Kavya Reddy',           email:'kavya@drinkeden.app',     title:'Creative Director | Art Director By Day, Gallery Hopper By Night', avatar:'https://i.pravatar.cc/150?img=31' },
  { name:'Aryan Shah',            email:'aryan@drinkeden.app',     title:'Serial Entrepreneur | 3 Exits, 1 Passport, Infinite Ambition', avatar:'https://i.pravatar.cc/150?img=20' },
  { name:'Nisha Kulkarni',        email:'nisha@drinkeden.app',     title:'People & Culture Head | Team Offsites Are My Love Language', avatar:'https://i.pravatar.cc/150?img=33' },
  { name:'Varun Malhotra',        email:'varun@drinkeden.app',     title:'Revenue Head @ B2Bright | Closing Deals Over Long Lunches Since 2018', avatar:'https://i.pravatar.cc/150?img=21' },
  { name:'Tanya Chopra',          email:'tanya@drinkeden.app',     title:'Senior Journalist | Investigative Street-Food Correspondent', avatar:'https://i.pravatar.cc/150?img=35' },
  { name:'Akash Joshi',           email:'akash@drinkeden.app',     title:'Cloud Architect | My Infrastructure Is As Reliable As My Local Café', avatar:'https://i.pravatar.cc/150?img=22' },
  { name:'Riya Agarwal',          email:'riya@drinkeden.app',      title:'CFO | Chief Fun Officer | Numbers By Day, Live Music By Night', avatar:'https://i.pravatar.cc/150?img=37' },
  { name:'Siddharth Nair',        email:'siddharth@drinkeden.app', title:'Growth Hacker @ PathScale | Hacking My Way Through Every Park in Town', avatar:'https://i.pravatar.cc/150?img=24' },
  { name:'Meenal Desai',          email:'meenal@drinkeden.app',    title:'COO | Operations Are Smooth. So Is My Sunday Routine.', avatar:'https://i.pravatar.cc/150?img=39' },
  { name:'Manish Gupta',          email:'manish@drinkeden.app',    title:'Beach Café Owner | Goa | Sunset Architect', avatar:'https://i.pravatar.cc/150?img=28' },
  { name:'Sonal Mehta',           email:'sonal@drinkeden.app',     title:'Food Writer | Taste. Note. Share. Repeat.', avatar:'https://i.pravatar.cc/150?img=41' },
  { name:'Deepak Rao',            email:'deepak@drinkeden.app',    title:'Street Food Evangelist | Converted 47 Office-Canteen Loyalists', avatar:'https://i.pravatar.cc/150?img=30' },
  { name:'Pallavi Joshi',         email:'pallavi@drinkeden.app',   title:'Events Director | Every Great Event Ends With a Group Photo', avatar:'https://i.pravatar.cc/150?img=43' },
  { name:'Rajesh Khanna',         email:'rajesh@drinkeden.app',    title:'Hospitality Consultant | 25 Years. 10,000 Guests. 0 Regrets', avatar:'https://i.pravatar.cc/150?img=32' },
  { name:'James Chen',            email:'james@drinkeden.app',     title:'Product Lead @ Grab | Singapore\'s Most Opinionated Hawker-Centre Nerd', avatar:'https://i.pravatar.cc/150?img=3' },
  { name:'Sofia Rossi',           email:'sofia@drinkeden.app',     title:'Food Consultant | Milan | Turned Down 3 Jobs To Stay In Tuscany', avatar:'https://i.pravatar.cc/150?img=44' },
  { name:'Lena Müller',           email:'lena@drinkeden.app',      title:'Marketing Director | Berlin | Sunday Flea Markets Are Not Optional', avatar:'https://i.pravatar.cc/150?img=45' },
  { name:'Carlos Rivera',         email:'carlos@drinkeden.app',    title:'Market Cook | Oaxaca | 3rd Generation. The Market Chose Me.', avatar:'https://i.pravatar.cc/150?img=5' },
  { name:'Emma Thompson',         email:'emma@drinkeden.app',      title:'Brand Strategist | London | Bookshops Are A Personality, Not A Hobby', avatar:'https://i.pravatar.cc/150?img=46' },
  { name:'Raj Pillai',            email:'raj@drinkeden.app',       title:'Investment Banker | Dubai | Desert Sunrises In Tax-Free Paradise', avatar:'https://i.pravatar.cc/150?img=6' },
  { name:'Yuki Tanaka',           email:'yuki@drinkeden.app',      title:'Tea Master | Kyoto | Third Generation, Still Learning', avatar:'https://i.pravatar.cc/150?img=47' },
  { name:'Marie Dubois',          email:'marie@drinkeden.app',     title:'Restaurant Critic | Paris | Food Is Not A Meal, It Is A Conversation', avatar:'https://i.pravatar.cc/150?img=48' },
  { name:'Alex Kim',              email:'alex@drinkeden.app',      title:'Tech Lead @ Kakao | Seoul | Late-Night Noodles Are Just Startup Culture', avatar:'https://i.pravatar.cc/150?img=7' },
  { name:'Priya Chandrasekaran',  email:'priyas@drinkeden.app',    title:'Partner @ McKinsey Singapore | My Frameworks Pair Well With Kaya Toast', avatar:'https://i.pravatar.cc/150?img=49' },
  { name:'Diego Santos',          email:'diego@drinkeden.app',     title:'Music Promoter | São Paulo | Samba Is My Spirit Animal', avatar:'https://i.pravatar.cc/150?img=8' },
  { name:'Hannah Weber',          email:'hannah@drinkeden.app',    title:'Architect | Cologne | Old Buildings, New Cafés. Non Negotiable.', avatar:'https://i.pravatar.cc/150?img=50' },
  { name:'Tariq Al-Rashid',       email:'tariq@drinkeden.app',     title:'Collector | Dubai | 200 Vintage Cameras. Wife Doesn\'t Know.', avatar:'https://i.pravatar.cc/150?img=10' },
  { name:'Isabelle Laurent',      email:'isabelle@drinkeden.app',  title:'Pâtissière | Reims | I Don\'t Do Shortcuts. I Have Standards.', avatar:'https://i.pravatar.cc/150?img=52' },
  { name:'Marcus Johnson',        email:'marcus@drinkeden.app',    title:'Music Evangelist | Nashville | The Best Shows Are In The Smallest Rooms', avatar:'https://i.pravatar.cc/150?img=12' },
  { name:'Kenji Watanabe',        email:'kenji@drinkeden.app',     title:'Café Owner | Osaka | 12 Years Behind The Counter. Still Prefer The Other Side.', avatar:'https://i.pravatar.cc/150?img=14' },
  { name:'Pedro Alves',           email:'pedro@drinkeden.app',     title:'Tour Guide | Porto | Sunset Over The Douro. This Is The Way.', avatar:'https://i.pravatar.cc/150?img=16' },
  { name:'Natasha Ivanova',       email:'natasha@drinkeden.app',   title:'Brand Director | Milan | Moved For Work. Stayed For The Light.', avatar:'https://i.pravatar.cc/150?img=53' },
];

// One moment per persona. Emoji come from the compose picker set
// (mobile/src/components/compose/DrinkPicker.js); images are blank or reuse the
// place covers vetted in scripts/seed-places.js.
// ─── Post content pool ──────────────────────────────────────────────────────
const POSTS = [
  { u:'rahul@drinkeden.app', c:`Mumbai, 6am. Marine Drive before the city wakes up.\n\nNo meetings. No Slack. Just the sea, a cutting chai and 400 joggers who all look happier than my quarterly numbers.\n\nNet result: best strategy session I've had all year. 🌇 #mumbai #marinedrive #mornings`, d:'🌇', l:'📍 Mumbai, India', lat:19.076, lng:72.8777, img:'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?w=600&q=80' },
  { u:'ananya@drinkeden.app', c:`The perfect café is a UX problem.\n\nBad café: Wobbly tables. No plug points. Music too loud. Confused user.\nGood café: Window seat. Natural light. Coffee arrives before you finish deciding.\n\nDesign is everywhere. You just have to order it. ☕ #ux #design #bangalore`, d:'☕', l:'📍 Bangalore, India', lat:12.971, lng:77.594 },
  { u:'karan@drinkeden.app', c:`Tried to expense an 11-course tasting menu as "client entertainment."\n\nFinance asked who the client was.\n\nI said "morale."\n\nThey said no. I regret nothing. ROI: still 400%. 🍽️ #finance #delhi #tastingmenu`, d:'🍽️', l:'📍 Delhi, India', lat:28.613, lng:77.209 },
  { u:'shreya@drinkeden.app', c:`Pitch deck slide 1: Problem\nNobody can decide where to go on a Friday.\n\nPitch deck slide 2: Solution\nDrinkedInn.\n\nPitch deck slide 3: Market size\nEveryone who has ever said "I don't mind, you pick."\n\nInvestors: interested. Friends: still can't decide. ✨ #startup #hyderabad #pitch`, d:'✨', l:'📍 Hyderabad, India', lat:17.385, lng:78.486 },
  { u:'rohit@drinkeden.app', c:`Correlation analysis I ran this weekend:\n\nVariable A: Hours spent outdoors\nVariable B: Quality of my Monday\n\nR² = 0.94. P-value < 0.001.\n\nStatistically significant. Peer review pending. Going for a walk to think about it. 🧭 #datascience #pune #weekend`, d:'🧭', l:'📍 Pune, India', lat:18.52, lng:73.856 },
  { u:'pooja@drinkeden.app', c:`Booked a table at the new place everyone's been talking about.\n\nThe menu had 4 items. The waiter explained each one for 6 minutes.\n\nI understood none of it. Ordered all four. Best dinner of the year. 🍽️ #mumbai #foodie #brandmanager`, d:'🍽️', l:'📍 Mumbai, India', lat:19.076, lng:72.877 },
  { u:'aditya@drinkeden.app', c:`Product roadmap for Q3:\n\n✅ Ship the feature\n✅ Fix the bug\n⬜ Leave the office before sunset at least once\n\nTwo out of three. The third one is "in discovery." 🌇 #productmanagement #gurgaon #roadmap`, d:'🌇', l:'📍 Gurgaon, India', lat:28.457, lng:77.026 },
  { u:'divya@drinkeden.app', c:`Kyoto at 5:30am. Fushimi Inari before the crowds.\n\nTen thousand orange gates. Zero people. One very sweaty travel blogger who regrets nothing.\n\nCountry #41 is off to a strong start. 🧭 #kyoto #japan #travel`, d:'🧭', l:'🇯🇵 Kyoto, Japan', lat:35.011, lng:135.768 },
  { u:'nikhil@drinkeden.app', c:`Wrote a migration script. Ran it in prod. Nothing broke.\n\nWalked straight to Manek Chowk for the late-night food market.\n\nThe dosa was crisp. The pav bhaji was perfect. The deploy is still green.\n\nThis is what peak engineering looks like. 🌙 #ahmedabad #streetfood #cto`, d:'🌙', l:'📍 Ahmedabad, India', lat:23.022, lng:72.571 },
  { u:'prachi@drinkeden.app', c:`Marketing truth nobody puts in a deck:\n\nThe best brand campaign I ever ran was born on a park bench, not in a boardroom.\n\nCubbon Park. 7am. One notebook. Zero stakeholders.\n\nBook your strategy offsite outdoors. Thank me later. ✨ #marketing #bangalore #cubbonpark`, d:'✨', l:'📍 Bangalore, India', lat:12.971, lng:77.594, img:'https://images.unsplash.com/photo-1596176530529-78163a4f7af2?w=600&q=80' },
  { u:'sameer@drinkeden.app', c:`Kolkata consulting framework:\n\n1. Identify the problem\n2. Walk to College Street\n3. Buy 3 second-hand books you don't need\n4. Solve the problem on the tram home\n\nClients love it. The billing department has questions. 🧭 #consulting #kolkata #collegestreet`, d:'🧭', l:'📍 Kolkata, India', lat:22.572, lng:88.363 },
  { u:'kavya@drinkeden.app', c:`Spent a week in Tuscany for "creative inspiration."\n\nGot inspired. Drew nothing. Ate pici cacio e pepe 6 days in a row.\n\nMy art director says this counts as research. My client says otherwise. 🍽️ #tuscany #italy #creativedirector`, d:'🍽️', l:'🇮🇹 Tuscany, Italy', lat:43.771, lng:11.248 },
  { u:'aryan@drinkeden.app', c:`3 startups. 3 exits. 1 lesson:\n\nNo great deal has ever been closed in a conference room with a broken projector.\n\nTake the meeting somewhere with a view. Watch the term sheet improve. 🌇 #entrepreneur #mumbai #dealmaking`, d:'🌇', l:'📍 Mumbai, India', lat:19.076, lng:72.877 },
  { u:'nisha@drinkeden.app', c:`Planned a team offsite. Budget: modest. Expectations: unreasonable.\n\nResult: one Sunday morning, a hill fort, 23 colleagues, and 1 very proud HR head.\n\nAttrition is down. Calf muscles are not. 👥 #hr #pune #teamculture`, d:'👥', l:'📍 Pune, India', lat:18.52, lng:73.856 },
  { u:'varun@drinkeden.app', c:`Sales lesson they don't teach in training:\n\nNever pitch on an empty stomach.\n\nTook the client to the best paratha lane in Old Delhi. Signed the contract on a paper napkin.\n\nLegal is "reviewing the napkin." 🍽️ #sales #delhi #closing`, d:'🍽️', l:'📍 Delhi, India', lat:28.613, lng:77.209 },
  { u:'tanya@drinkeden.app', c:`Investigative report, week 3:\n\nI have now eaten vada pav from 27 stalls across Mumbai to find the city's best.\n\nThe winner is a stall near Dadar station with no name and no sign.\n\nMy editor wants a correction. I want seconds. 🍽️ #mumbai #vadapav #journalism`, d:'🍽️', l:'📍 Mumbai, India', lat:19.076, lng:72.877 },
  { u:'akash@drinkeden.app', c:`My uptime SLA: 99.99%.\nMy favourite café's uptime: 100%. Opens at 7, never late, never down.\n\nI have started benchmarking my infrastructure against their filter coffee.\n\nWe are not there yet. ☕ #cloud #bangalore #sre`, d:'☕', l:'📍 Bangalore, India', lat:12.971, lng:77.594 },
  { u:'riya@drinkeden.app', c:`CFO by day. Live music hunter by night.\n\nFound a 30-seat jazz room in Bandra where the pianist takes requests and the audience actually listens.\n\nAudited the experience: no notes. 🎶 #mumbai #jazz #livemusic`, d:'🎶', l:'📍 Mumbai, India', lat:19.076, lng:72.877 },
  { u:'siddharth@drinkeden.app', c:`Growth experiment results:\n\nHypothesis: walking meetings increase team output.\nMethod: 4 weeks of 1:1s in the park.\nResult: output +18%, steps +400%, one team member adopted a park dog.\n\nScaling the experiment. 🧭 #growth #bangalore #walkingmeetings`, d:'🧭', l:'📍 Bangalore, India', lat:12.971, lng:77.594 },
  { u:'meenal@drinkeden.app', c:`Operations tip:\n\nThe Sunday heritage walk through Ahmedabad's old city starts at 7:45am sharp.\n\nThey have run it for 20+ years without missing a start time.\n\nI have asked them to consult on our supply chain. 🧭 #ahmedabad #heritage #operations`, d:'🧭', l:'📍 Ahmedabad, India', lat:23.022, lng:72.571 },
  { u:'manish@drinkeden.app', c:`Opened a beach café in Goa 4 years ago.\n\nBusiness plan: sell coffee.\nActual business: give strangers the best seat for the sunset and remember their names.\n\nRevenue: fine. Sunsets: undefeated. 🏖️ #goa #anjuna #sunset`, d:'🏖️', l:'📍 Goa, India', lat:15.299, lng:74.124, img:'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=600&q=80' },
  { u:'sonal@drinkeden.app', c:`Hosted a blind tasting last night — of chutneys.\n\n12 chutneys. 9 guests. 3 heated arguments about tamarind.\n\nWinner: my grandmother's green chutney, entered anonymously. She has been unbearable since. 🍽️ #food #mumbai #tasting`, d:'🍽️', l:'📍 Mumbai, India', lat:19.076, lng:72.877 },
  { u:'deepak@drinkeden.app', c:`Converted my 47th colleague from the office canteen to the darshini around the corner.\n\nThe idli is better. The queue is faster. The conversation is 100% better.\n\nCareer goal: 100 converts by Diwali. 🍽️ #bangalore #darshini #streetfood`, d:'🍽️', l:'📍 Bangalore, India', lat:12.971, lng:77.594 },
  { u:'pallavi@drinkeden.app', c:`Ran 14 events this quarter.\n\nThe one everyone is still talking about: a 40-person picnic in Lodhi Garden with a borrowed speaker and a very ambitious kite.\n\nBudget: tiny. Group photo: legendary. 🎉 #events #delhi #lodhigarden`, d:'🎉', l:'📍 Delhi, India', lat:28.613, lng:77.209 },
  { u:'rajesh@drinkeden.app', c:`25 years in hospitality. The secret is not the service.\n\nIt's remembering that Mr. Iyer likes the corner table and Mrs. Iyer hates the air-con.\n\nPeople come back for being known, not for the menu. 👥 #hospitality #mumbai #service`, d:'👥', l:'📍 Mumbai, India', lat:19.076, lng:72.877 },
  { u:'james@drinkeden.app', c:`Singapore product lesson:\n\nI A/B tested every hawker centre within 2km of the office.\n\nConclusion: there is no wrong answer, only wrong queues.\n\nShipping my recommendations as a shared map. Pull requests welcome. 🍽️ #singapore #hawkerfood #product`, d:'🍽️', l:'🇸🇬 Singapore', lat:1.352, lng:103.819 },
  { u:'sofia@drinkeden.app', c:`Turned down a promotion in Milan to stay in Tuscany for one more olive harvest.\n\nMy mother calls it a career mistake.\nMy olive trees call it loyalty.\n\nThe view from the farmhouse window votes with the trees. 🌇 #tuscany #italy #slowliving`, d:'🌇', l:'🇮🇹 Tuscany, Italy', lat:43.055, lng:11.489 },
  { u:'lena@drinkeden.app', c:`Berlin Sunday, as a marketing director:\n\n10am: Mauerpark flea market\n12pm: Bought a lamp I don't need\n2pm: Karaoke amphitheatre with 300 strangers\n5pm: Carried the lamp home on the U-Bahn\n\nBrand: consistent. 🎉 #berlin #mauerpark #sunday`, d:'🎉', l:'🇩🇪 Berlin, Germany', lat:52.52, lng:13.404 },
  { u:'carlos@drinkeden.app', c:`Oaxaca market lesson from my grandfather:\n\nNever rush a mole. Never rush a conversation. Never rush the walk home.\n\nThree generations at the same stall in Mercado 20 de Noviembre. Still learning. 🍽️ #oaxaca #mexico #mole`, d:'🍽️', l:'🇲🇽 Oaxaca, Mexico', lat:17.073, lng:-96.726 },
  { u:'emma@drinkeden.app', c:`London Sunday ritual:\n\n1. Walk to a bookshop I've never been to\n2. Buy a book I'll start reading on the bus\n3. Find a café with a window seat\n4. Finish chapter 3 before anyone texts\n\nBest strategy meeting of the week. ☕ #london #bookshops #sunday`, d:'☕', l:'🇬🇧 London, UK', lat:51.507, lng:-0.127 },
  { u:'raj@drinkeden.app', c:`Woke up at 4:30am to watch the sunrise over the desert.\n\nMy banker brain kept calculating the ROI of missing sleep.\n\nThen the sun came up and I stopped calculating. First time in 11 years. 🌇 #dubai #desert #sunrise`, d:'🌇', l:'🇦🇪 Dubai, UAE', lat:25.204, lng:55.27 },
  { u:'yuki@drinkeden.app', c:`My grandfather's tea house in Kyoto has had the same 6 seats since 1952.\n\nPeople ask why we don't expand.\n\nBecause 6 people is the right number for a real conversation. Some things should not scale. ☕ #kyoto #tea #japan`, d:'☕', l:'🇯🇵 Kyoto, Japan', lat:35.011, lng:135.768 },
  { u:'marie@drinkeden.app', c:`Restaurant critic confession:\n\nThe best meal I had this year was not in a starred restaurant.\n\nIt was a 9-seat bistro in the 11th, a chalkboard menu, and a chef who came out to ask if we were happy.\n\nWe were. 🍽️ #paris #bistro #food`, d:'🍽️', l:'🇫🇷 Paris, France', lat:48.856, lng:2.352 },
  { u:'alex@drinkeden.app', c:`Seoul startup culture, honestly:\n\nThe real roadmap meeting happens at 11pm over late-night noodles near the office.\n\nWhoever finishes their bowl last has to write the spec.\n\nI eat very fast now. 🌙 #seoul #startup #latenight`, d:'🌙', l:'🇰🇷 Seoul, South Korea', lat:37.566, lng:126.977 },
  { u:'priyas@drinkeden.app', c:`McKinsey rule I've broken:\n\nWe say: all recommendations must be data-driven.\n\nI say: my best recommendation this year came to me on an evening walk through Gardens by the Bay, when the lights came on and my inbox did not.\n\nThe data agrees with me. Eventually. ✨ #consulting #singapore #gardensbythebay`, d:'✨', l:'🇸🇬 Singapore', lat:1.352, lng:103.819, img:'https://images.unsplash.com/photo-1565967511849-76a60a516170?w=600&q=80' },
  { u:'diego@drinkeden.app', c:`Samba Sunday in São Paulo:\n\nA street corner. One cavaquinho. Forty people who all somehow know the words.\n\nNobody bought a ticket. Nobody checked their phone. Best concert I've been to all year. 🎶 #saopaulo #samba #livemusic`, d:'🎶', l:'🇧🇷 São Paulo, Brazil', lat:-23.55, lng:-46.633 },
  { u:'hannah@drinkeden.app', c:`Convinced 6 colleagues to skip the canteen and walk to the cathedral square for lunch.\n\n15 minutes there, 15 back, 30 minutes of actual conversation.\n\nTeam morale: up. Step count: up. Canteen: concerned. 👥 #cologne #lunchbreak #architecture`, d:'👥', l:'🇩🇪 Cologne, Germany', lat:50.937, lng:6.96 },
  { u:'tariq@drinkeden.app', c:`200 vintage cameras. One shelf. My wife thinks there are 40.\n\nTook my favourite — a 1962 rangefinder — to the old souk last weekend.\n\n36 frames. 4 good ones. That ratio is why I keep collecting. 🧭 #dubai #photography #souk`, d:'🧭', l:'🇦🇪 Dubai, UAE', lat:25.204, lng:55.27 },
  { u:'isabelle@drinkeden.app', c:`Croissant lamination, attempt 112.\n\n27 layers. Crisp outside. Honeycomb inside.\n\nI do not use shortcuts. I do not buy frozen dough. I have standards, and also a 4am alarm. ✨ #patisserie #reims #france`, d:'✨', l:'🇫🇷 Reims, France', lat:49.258, lng:4.031 },
  { u:'marcus@drinkeden.app', c:`Nashville rule: the best music in town is never on the big stage.\n\nLast night: a 40-seat room, a songwriter round, 3 strangers singing harmonies they'd never practised.\n\nThat's the whole city in one evening. 🎶 #nashville #livemusic #songwriters`, d:'🎶', l:'🇺🇸 Nashville, USA', lat:36.174, lng:-86.767 },
  { u:'kenji@drinkeden.app', c:`12 years behind the counter of my café in Osaka.\n\nLast Tuesday I sat on the customer side for the first time and ordered my own coffee.\n\nIt was too strong. I have fired myself. Rehiring tomorrow. ☕ #osaka #cafe #japan`, d:'☕', l:'🇯🇵 Osaka, Japan', lat:34.693, lng:135.502 },
  { u:'pedro@drinkeden.app', c:`Porto at golden hour. Dom Luís bridge. The Douro turning orange.\n\nI've given this tour 2,000 times. I still stop talking for the last 30 seconds before the sun goes down.\n\nThe tourists think it's for drama. It isn't. 🌇 #porto #douro #sunset`, d:'🌇', l:'🇵🇹 Porto, Portugal', lat:41.157, lng:-8.629 },
  { u:'natasha@drinkeden.app', c:`Moved to Milan for work. Stayed for 7pm.\n\nThat hour when the whole city walks to the Navigli, finds a seat by the canal, and decides work can wait.\n\nI have never been so productive the next morning. 🌇 #milan #navigli #citylife`, d:'🌇', l:'🇮🇹 Milan, Italy', lat:45.464, lng:9.189 },
];

async function seed() {
  const countRow = await db.get('SELECT COUNT(*) as c FROM users');
  const existingCount = countRow?.c || 0;
  if (existingCount >= 50) {
    console.log(`ℹ️  Already have ${existingCount} users — skipping demo seed`);
    return;
  }

  console.log(`👥 Seeding demo accounts (current: ${existingCount})...`);

  // Insert new users
  const emailToId = {};
  for (const u of NEW_USERS) {
    const { lastInsertRowid, changes } = await db.run(
      'INSERT OR IGNORE INTO users (name,email,password,title,avatar,drinks,onboarded) VALUES (?,?,?,?,?,?,1)',
      [u.name, u.email, HASH, u.title, u.avatar, '{}']
    );
    // `changes`, not lastInsertRowid: when the row is IGNOREd, SQLite leaves
    // last_insert_rowid() at the PREVIOUS insert, so an existing email would be
    // mapped to someone else's id.
    if (changes > 0) emailToId[u.email] = lastInsertRowid;
  }

  // Re-fetch ALL user ids for cheers/connections
  const allUsers = (await db.all('SELECT id FROM users')).map(r => r.id);

  // Insert posts
  const newPostIds = [];
  for (const p of POSTS) {
    // Only for accounts created by THIS run. Users are INSERT OR IGNORE, so on a
    // database with 1-49 users the guard above lets the seed run again, and
    // looking the author up by email re-posted every demo post on each Node
    // start: duplicates piled up locally (1,000+ posts from 43 personas).
    const uid = emailToId[p.u];
    if (!uid) continue;
    const { lastInsertRowid: pid } = await db.run(
      'INSERT INTO posts (user_id,content,drink,location,lat,lng,image_url) VALUES (?,?,?,?,?,?,?)',
      [uid, p.c, p.d, p.l||'', p.lat||null, p.lng||null, p.img||'']
    );
    newPostIds.push({ pid, uid });
  }

  // Cheer new posts randomly (3–8 cheers each)
  for (const { pid, uid } of newPostIds) {
    const cheerCount = 3 + Math.floor(Math.random() * 6);
    const shuffled = allUsers.filter(id => id !== uid).sort(() => Math.random() - 0.5);
    for (const cuid of shuffled.slice(0, cheerCount)) {
      try { await db.run('INSERT OR IGNORE INTO cheers (user_id,post_id) VALUES (?,?)', [cuid, pid]); } catch {}
    }
  }

  // Create connections (each new user connected to 8–15 random others)
  const newIds = Object.values(emailToId);
  for (const uid of newIds) {
    const count = 8 + Math.floor(Math.random() * 8);
    const shuffled = allUsers.filter(id => id !== uid).sort(() => Math.random() - 0.5);
    for (const tid of shuffled.slice(0, count)) {
      try { await db.run('INSERT OR IGNORE INTO connections (user_id,target_id) VALUES (?,?)', [uid, tid]); } catch {}
      try { await db.run('INSERT OR IGNORE INTO connections (user_id,target_id) VALUES (?,?)', [tid, uid]); } catch {}
    }
  }

  console.log(`✅ Demo seed complete — ${newIds.length} accounts, ${newPostIds.length} posts`);
}

seed().catch(e => console.error('seedDemo error:', e.message));

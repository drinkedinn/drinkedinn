# Store listing — DrinkedInn

Copy for App Store Connect and Google Play Console. DrinkedInn is a social
network about moments, places and people, and the listing says only that.

Rules applied throughout:

- **Nothing about alcohol in public metadata.** Name aside, no drink words in
  the subtitle, promotional text, keywords, descriptions or screenshot
  captions. The public listing describes the app as it now is.
- **Only features that exist.** Every bullet below was checked against the
  mobile app (`mobile/src/navigation/RootNavigator.js` and the screens it
  registers). Do not add a feature here before it ships.
- **No invented proof.** No reviews, ratings, user counts, press quotes or
  awards. Add them only when they are real and can be shown.
- **No comparison to any named social network** anywhere in metadata. Apple
  guideline 5.2.1 covers copycat names and metadata explicitly, and no
  competitor names in keywords.

Character counts below were measured, not estimated. Re-count after any edit.

---

## App name (both stores, 30 max)

```
DrinkedInn
```
*(10 characters)*

**Subtitle (iOS, 30 max):**
```
Moments, places and people
```
*(26 characters)*

**Promotional text (iOS, 170 max — can be changed without a new build):**
```
Share the moments worth remembering, keep the places you love and find your people. Ask the Innkeeper, our AI places guide, where to go next.
```
*(141 characters)*

**Short description (Play, 80 max):**
```
Share moments, keep the places you love and find your people.
```
*(61 characters)*

---

## Description (both stores, 4000 max)

```
DrinkedInn is a social network for the moments worth remembering, the places they happened and the people you shared them with.

Post the view, the long lunch, the gig, the walk that went further than planned. Keep track of the places you've been and the ones you want to try. See where your friends go, and make plans together.

SHARE MOMENTS
• Post a moment with a photo, a note and where you were
• Mark what kind of moment it was: the view, the table, the music, the people
• Add a poll and let your friends weigh in
• Share stories that disappear after 24 hours
• Cheer, comment on and reshare what your friends post

PLACES YOU'VE BEEN, AND PLACES TO GO NEXT
• Find places near you, see what's trending, or search by name
• Save places for later and mark the ones you've been to
• Rate a place with a score and a line about why
• See which friends have been there and the moments shared from it
• Look back on your trips, country by country
• Get directions in your maps app
• Add a place that isn't listed yet

YOUR PEOPLE
• Connect with friends and discover new people in Explore
• Send direct messages
• Join groups, or start your own
• Find events and RSVP
• Take part in challenges
• Look back at past moments in Memories

ASK THE INNKEEPER
The Innkeeper is an AI places guide. Ask it where to go for a birthday dinner, a quiet coffee or a rainy Sunday, and it answers with the places you've rated, visited and saved in mind. It asks your permission before anything is sent to the AI provider, and the rest of DrinkedInn works without it.

SAFETY BUILT IN
• Report or block from any post, story, comment, profile, message, group or event
• A Safety Center, including a dedicated child-safety report
• Posts and comments are screened before they go live, and reports are reviewed by a person
• Lock the app with Face ID or your fingerprint
• Delete your account from inside the app, any time

BUILT TO BE PUT DOWN
• No push notifications between 10pm and 8am, your local time
• A daily cap on push notifications
• Streaks count the days you took part, nothing more
• Choose which notifications you get, or turn push off

DrinkedInn is for adults only. You must be 18 or older, and older in some countries. Your date of birth is checked when you sign up.
```
*(2,263 characters)*

Where each claim comes from, so it can be re-checked before every submission:

| Claim | Where it lives |
|---|---|
| Photo, note, place, moment type, poll | `screens/CreatePostScreen.js`, `components/compose/DrinkPicker.js` (the moment set ✨ 🌇 🍽️ 🎶 👥 🧭 ☕ 🌙 🎉 🏖️) |
| 24-hour stories | `screens/stories/CreateStoryScreen.js` ("Live for the next 24h") |
| Cheer, comment, reshare | `components/PostCard.js` |
| Nearby, Trending, Saved, Visited, Trips, search | `screens/places/PlacesScreen.js`, `usePlaceSegments.js` |
| Rate, friends who've been, moments from a place, directions | `screens/places/PlaceProfileScreen.js`, `screens/taste/AddRatingScreen.js` |
| Add a place | `screens/places/AddPlaceScreen.js` |
| Connect, Explore, DMs, groups (join or create), events + RSVP, challenges, Memories | `ProfileScreen.js`, `explore/`, `messages/`, `groups/` (incl. `CreateGroupScreen.js`), `events/`, `challenges/`, `memories/` |
| Innkeeper and its permission step | `screens/sommelier/SommelierScreen.js`, `components/sommelier/AiConsentCard.js` |
| Report/block everywhere, Safety Center, child-safety report | `hooks/usePostActions.js`, `screens/safety/` |
| Posts and comments screened before publishing | `server/lib/contentFilter.js`, called from `server/routes/posts.js` |
| App lock | `screens/account/SecurityScreen.js`, `lib/appLock.js` |
| In-app account deletion | `screens/account/PrivacyScreen.js` |
| Quiet hours 10pm–8am, daily cap (4 pushes) | `server/lib/responsible.js`, applied in `server/lib/push.js` |
| Choose notifications, turn push off | `screens/account/NotificationSettingsScreen.js` (five types, the email digest, and push per device) |
| Adults only, per-country minimum | `server/lib/jurisdictions.js`, `server/routes/auth.js` |

Deliberately left out: earned badges (the mobile profile no longer has a
badges tab, so the feature is not visible in the app), a "map" (Trips is a
list by country, not a map view), saving posts (the bookmark on a post is
not stored yet), groups "built around places" (a group is a name and a
description; it is not linked to a place), "turn any notification off"
(reshares, mentions and Moment of the Day have no switch of their own; only
the per-device push switch stops them), and "delete everything you posted"
(account deletion removes the database rows, but uploaded photo files stay in
storage — see `LAUNCH_CHECKLIST.md`). Put the last one back only once
deletion also removes the files.

---

## Keywords (iOS, 100 max, comma-separated, no spaces after commas)

```
friends,travel,food,cafe,coffee,rooftop,city guide,events,trips,stories,nearby,restaurant,memories
```
*(98 characters)*

Words already in the name, subtitle or category ("DrinkedInn", "moments",
"places", "people", "social") are indexed anyway, so they are not repeated
here. **Avoid:** any competitor name, and any drink word.

---

## Category

| | Choice | Why |
|---|---|---|
| Primary | **Social Networking** (iOS) / **Social** (Play) | Matches what the app does. |
| Secondary (iOS) | Lifestyle | |

Not "Food & Drink": it misdescribes the app and invites questions about
alcohol sales.

---

## Age rating

> **Marketing voice vs. disclosure.** The public copy above describes the app
> as it now is: moments, places and people. The sections from here down
> (age questionnaires, review notes, data disclosures) are read by reviewers,
> not customers, and must describe plainly what members can do and post —
> including that members' posts can mention drinks. Softening those answers is
> how an app gets pulled after launch, which is far worse than a stricter
> rating.

**Target: 18+ on both stores.** Accounts are adults-only and the server
enforces it: the minimum is 18 everywhere, and higher in some countries (19 in
Canada and South Korea; 20 in Japan, Norway, Sweden and Finland; 21 in the US
and the UAE; 25 in India — `server/lib/jurisdictions.js`). An 18+ store rating
matches what the app already enforces.

Answer the questionnaires truthfully:

| Question (wording varies by store) | Answer | Why |
|---|---|---|
| Alcohol, tobacco or drug use or references | **Infrequent** — never "None" | The app's own content does not promote alcohol, but members post about places they go, and some posts can mention or show drinks. If, signed in as the reviewer, the feed still regularly shows drinks (posts from before the repositioning may still be in the database), answer **Frequent** instead. |
| User-generated content | **Yes** | Posts, comments, stories, ratings, groups, events, messages. Posts and comments are filtered before publishing; everything can be reported and blocked, and reports are reviewed. |
| Messaging / chat between users | **Yes** | Direct messages. |
| Advertising | **No** | No ads are served in the app. |
| Unrestricted web access | **No** | The app only opens fixed URLs (legal pages, maps, safety links). |
| Contests / gambling | **No** | Challenges have no prizes. |
| Profanity or crude humour | **Infrequent** | Members write in their own words. The filter blocks slurs and abuse, not everyday swearing. |
| Sexual content, nudity, violence, horror | **None** | Not allowed by the Community Guidelines; any post can be reported and removed. |
| Shares the user's current location with other users (Play / IARC) | **Yes** (to be safe) | Most location use is private: a post's location is a place name the member types, and Nearby uses an approximate position nobody else sees. But "Use my current location" in Add place saves the member's position, rounded to about 1 km, as the new place's location, which every member can see, and the place record keeps who added it. Answering Yes only adds a "Shares location" notice; it does not change the age rating. |

**Getting to 18+.** If App Store Connect calculates a lower rating from these
answers, use its option to choose a higher age rating and pick 18+. On Google
Play, set **Target audience** to "18 and over" only; the IARC questionnaire
then produces the regional ratings.

Why not rate lower: the minimum age is already 18 or higher in code, and
members' posts can mention drinks. Under-rating is the fastest route to
removal; a higher rating than the content strictly needs costs nothing here.

---

## Screenshots

Six per device size. Show the product doing its job, with real screens from
the app (seeded demo accounts, not mock-ups).

| # | Screen | Caption |
|---|---|---|
| 1 | Home feed | The moments worth remembering |
| 2 | New moment, with a photo and a place | Share where you were and who with |
| 3 | Places — Saved or Visited | Keep the places you love |
| 4 | A place's page — friends who've been | See where your friends have been |
| 5 | Ask the Innkeeper | Your AI guide to where to go next |
| 6 | Groups or Events | Groups and plans with your people |

**Rules for the images themselves** — screenshots are reviewed as marketing:

- No drinks, bottles, glasses or bar counters in shot, including inside photos
  in the feed
- Nobody who could read as under 25
- No real person's photo or name without their permission
- No made-up numbers presented as real (user counts, ratings, "#1")

---

## Review notes (App Store Connect → App Review Information)

These are read by the reviewer only. They must be true of the build being
submitted — re-read them against the build before each submission.

```
DrinkedInn is a social network about moments, places and people. Members
post moments (a photo, a note and a place), keep lists of places they have
saved, visited and rated, and join groups and events. There are no in-app
purchases and no ads. The app does not sell, promote or advertise alcohol.

DEMO ACCOUNT
  Email:    [create a fresh reviewer account]
  Password: [set one]
The account has seeded content so the feed is not empty.

AI FEATURE (guideline 5.1.2(i))
  Account → Ask the Innkeeper is an AI places guide powered by Anthropic.
  Before the first message it lists what will be sent to Anthropic (the
  member's name and headline, the places they rated with their notes,
  visited and saved, and their messages) and asks for permission. Nothing
  is sent until the member allows it. The rest of the app works without it.

MODERATION AND SAFETY (guideline 1.2)
  • Filtering: posts and comments pass a server-side filter before they
    are published. It blocks slurs and abuse, telling someone to harm
    themselves, sexual content involving minors, and dangerous behaviour
    such as drink-driving, drinking games and underage drinking. Anything
    that gets through can still be reported, and every report goes to a
    moderation queue reviewed by a person.
  • Reporting: the "..." menu on any post opens a report flow with reasons,
    including "Encourages unsafe behaviour". Stories, comments, profiles,
    messages, groups and events can be reported too.
  • Blocking: the same menu offers Block. Blocking also removes any
    connection between the two accounts. Blocked accounts can be managed
    under Account → Blocked accounts.
  • Safety Center: Account → Safety Center, including a dedicated
    child-safety report.
  • Contact: hello@drinkedinn.com, also reachable in-app under
    Account → Help & FAQ → Email support.

AGE (adults only)
  Date of birth is collected at registration and checked on the server
  against a per-country minimum: 18 by default; 19 in Canada and South
  Korea; 20 in Japan, Norway, Sweden and Finland; 21 in the US and the
  UAE; 25 in India. Sign-up is not available in Saudi Arabia or Pakistan.
  Members post about places they go, which can include venues that serve
  alcohol, so the minimum follows the local legal drinking age.

ACCOUNT DELETION (guideline 5.1.1(v))
  Account → Privacy & data → Delete my account. Requires the account
  password and permanently erases the member's profile, posts, comments,
  stories, messages, ratings and connections.
```

Before pasting: if a real age-verification provider is configured (see
`LAUNCH_CHECKLIST.md`), you may add "Optional additional age verification is
available under Account → Age verification." Do not add it while the provider
is the stub — the screen cannot start a verification in production.

---

## App privacy (iOS) / Data safety (Play)

**Source of truth: `DATA_SAFETY.md`.** It has every answer, the file that
proves it, and the open questions for the owner. Summary only:

- Collected and linked to the account: name, email, user ID, date of birth,
  photos, posts and other content, direct messages, places saved, visited and
  rated, approximate location (country, Nearby, and optional coordinates on a
  new place), install and push identifiers, first-party usage analytics, crash
  diagnostics.
- **The Innkeeper sends personal data to Anthropic**, an AI provider: the
  member's name and headline, up to 25 rated places with their notes, 20
  visited and 15 saved places, and the conversation. Only after the member
  allows it. Whether that counts as "sharing" on Play is an open question
  for the owner — see `DATA_SAFETY.md`.
- **Default avatars send members' names to DiceBear**, a third-party image
  service, for every member without a profile photo. Fix it in code or
  declare it before submitting — see `DATA_SAFETY.md`, question 7.
- Not collected: contacts, precise location, advertising ID, health, financial
  or payment data, browsing history.
- **Data is not sold. No data is used for tracking or advertising.**
- Data is encrypted in transit. Members can delete their account and data
  in-app.

---

## Required URLs

| Field | URL |
|---|---|
| Privacy policy | `https://www.drinkedinn.com/privacy` |
| Terms of use | `https://www.drinkedinn.com/terms` |
| Support (iOS needs a web URL) | `https://www.drinkedinn.com/guidelines` — every legal page shows the support address, hello@drinkedinn.com |
| Marketing | `https://www.drinkedinn.com` |
| Account deletion (Play) | `https://www.drinkedinn.com/privacy` — see the open item in `LAUNCH_CHECKLIST.md` |
| Child safety standards (Play) | `https://www.drinkedinn.com/child-safety`, contact childsafety@drinkedinn.com |

The legal pages must be reachable without an account or the age gate, and the
privacy policy that is live on `www.drinkedinn.com` must already include the
Innkeeper / Anthropic paragraph when you submit.

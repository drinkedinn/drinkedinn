# Launch checklist

Everything that has to happen outside the codebase. Ordered by what blocks what.

DrinkedInn is now a social network about moments, places and people. Nothing
alcohol-related should be visible to members or in the store listings; the
safety rules against underage drinking, drink-driving and dangerous drinking
stay, because members' posts can still mention drinks.

Run all `vercel` commands from the repo root — running them from `~` is why they
failed before:

```bash
cd /Users/rahulmanghnani/Downloads/drinkeden
npx vercel login    # the token expired; do this once
```

`www.drinkedinn.com` (app and API) is served by the Cloudflare Worker
(verified 16 Dec 2026: `www.drinkedinn.com/api/health` reports `"runtime":"workers"` and carries no `x-vercel-id`), so set these values as **Worker secrets**
(`npx wrangler secret put NAME`) — `CLOUDFLARE.md` lists them. Only the bare
domain `drinkedinn.com` still passes through Vercel, for a redirect to `www`.

- [ ] **Retire the old `drinkeden` Vercel project** (or delete its
      `TURSO_DB_URL` / `TURSO_DB_AUTH_TOKEN` env vars). It still holds the
      production database credentials, and the old Node code there rewrites
      production data on every cold start: it put alcohol "My Bar" profiles
      back on all 8 members after they had been cleaned, and marks every member
      onboarded (skipping the age and terms steps). The current code no longer
      does either, but that old deployment still does.

---

## 1. Credentials — five integrations wired but switched off

Each degrades safely today. None of them silently corrupts anything, but
several would make the app misbehave in production — and two of them are
visible to an App Store reviewer.

### R2 — object storage · **do this first**

The Worker stores uploads through its native R2 binding (`UPLOADS` →
bucket `drinkedinn-uploads`, in `wrangler.jsonc`) and serves them itself
(`serveUpload` in `server/worker.js`). No R2 API keys or Vercel env vars are
needed any more.

1. Cloudflare dashboard → **R2** → confirm the bucket `drinkedinn-uploads`
   exists (create it with that exact name if not).
2. Deploy, then verify: upload a photo from the app, wait ten minutes, reload
   the feed. If it's still there, R2 is live.

### Email — transactional

Without it, verification links and digests are written to the server log and
never sent, so **nobody can verify their email**.

Any provider works on Node (Resend, Postmark, SendGrid, SES). On the Cloudflare
Worker it must be Resend (`RESEND_API_KEY`), because Workers cannot use SMTP.

```bash
npx vercel env add SMTP_HOST production
npx vercel env add SMTP_PORT production
npx vercel env add SMTP_USER production
npx vercel env add SMTP_PASS production
npx vercel env add MAIL_FROM production
```

**Then add SPF, DKIM and DMARC records** on `drinkedinn.com` — the default
sender is `no-reply@drinkedinn.com` (`server/config.js`). Not `drinkedinn.app`:
that domain is not registered and has no mail server. Without the records your
verification mail lands in spam and the sign-up funnel quietly dies. Your
provider gives you the exact records.

### Anthropic API key — the Innkeeper

Without it, the web app hides the Innkeeper, but the mobile app still shows
Ask the Innkeeper and every question gets back a "not switched on yet" reply
— a reviewer who opens it sees an unfinished feature that the store
description advertises.

Check whether it is already set in production; if not:

```bash
npx vercel env add ANTHROPIC_API_KEY production
```

When you create the key, note which Anthropic terms it falls under and how
long Anthropic keeps API data — `DATA_SAFETY.md` question 1 needs the answer.

### Age-verification provider — only if you keep the Age verification screen

Account → Age verification is optional for members (sign-up already checks the
date of birth). `AGE_PROVIDER` defaults to `stub`, which auto-passes locally.
In production the stub refuses to start a verification, so **tapping the screen
shows "Could not start verification."** Pick one:

- **Configure a provider** (Yoti, Persona, Veriff, Stripe Identity), then:

  ```bash
  npx vercel env add AGE_PROVIDER production
  npx vercel env add AGE_PROVIDER_KEY production
  npx vercel env add AGE_WEBHOOK_SECRET production
  ```

  One integration point remains in `server/lib/ageAssurance.js` —
  `createSession()` needs the vendor's request shape from their current docs.
  The contract it must satisfy is documented above the function. Add the
  provider to `DATA_SAFETY.md`, the privacy policy and both store forms first
  (it receives a selfie or photo ID).
- **Or hide the screen** before submission (a mobile change). Its text also still
  says verifying "unlocks brand content", which no longer exists in the app.

### Expo access token — native push (optional)

expo.dev → Account Settings → Access Tokens.

```bash
npx vercel env add EXPO_ACCESS_TOKEN production
```

---

## 2. Mobile build

```bash
cd mobile
npm install -g eas-cli      # `npx eas` fails: the package is eas-cli, the binary is eas
eas login                   # free Expo account
eas build:configure         # writes the projectId the push code reads
```

Then:

```bash
eas build --profile preview --platform all      # installable test build
eas build --profile production --platform all   # store build
```

`eas.json` already defines development, preview and production profiles.
Fill in `ascAppId` and `appleTeamId` under `submit` when you have them.

**Accounts you'll need:** Apple Developer Program ($99/yr) and Google Play
Console ($25 once). Both take a day or two to approve — start them now, they're
the longest lead time on this list.

---

## 3. Store submission

Copy lives in `STORE_LISTING.md` — name, subtitle, descriptions, keywords,
categories, age-rating answers, screenshot captions and review notes. The
data-safety and App Privacy answers live in `DATA_SAFETY.md`.

**Walk the reviewer's path first**

- [ ] Create a **fresh reviewer account** and put the credentials in the review
      notes. Apple rejects apps they can't log into. Seed it with moments,
      places, a group and an event that have nothing to do with drinks.
- [ ] Signed in as the reviewer on the store build, open every screen — feed,
      Explore, Places, a place page, groups, events, challenges, Memories, the
      Innkeeper, Safety Center — and confirm nothing drink-related shows. Old
      posts, seeded groups, challenges and events from before the
      repositioning can still be in the database — that is data, not code.
- [ ] Ask the Innkeeper: the permission screen appears before the first
      message, and a real answer comes back (needs `ANTHROPIC_API_KEY`).
- [ ] **Innkeeper replies can be reported.** Play's generative-AI policy
      requires an in-app way to flag AI output, and the Safety Center already
      tells members to "press and hold the Innkeeper's reply to report it".
      As of 16 Dec 2026 nothing in the mobile app uses
      `components/safety/useAiOutputReport.js`, so press-and-hold does nothing.
      Wire it before submitting.
- [ ] Account → Age verification works or is hidden (see section 1).
- [ ] **Account deletion removes photo files too** (a server change). Today
      `server/lib/deleteUser.js` deletes the database rows but never the
      uploaded images in R2, so they stay reachable at their URLs. Play's
      deletion rules and the privacy policy ("photos … permanently erased")
      both expect them gone. `STORE_LISTING.md` was worded around this; once
      fixed, the description may say "and everything you posted" again.
- [ ] **Default avatars.** Every member without a photo gets a DiceBear
      avatar URL containing their name, so the app sends names to a third
      party. Draw initials in the app instead, or declare it — see
      `DATA_SAFETY.md`, question 7.

**Listing and forms**

- [ ] Screenshots per `STORE_LISTING.md` — no drinks, bottles, glasses or bar
      counters in shot, nobody who reads as under 25.
- [ ] Age rating **18+** on both stores. On iOS, answer the questionnaire as
      `STORE_LISTING.md` says and choose a higher rating if it calculates less
      than 18+ (Apple's scale now runs 4+, 9+, 13+, 16+, 18+ — there is no
      17+). On Play, set Target audience to 18 and over only. Never answer
      "None" for alcohol references: members' posts can mention drinks.
- [ ] Category **Social Networking** (iOS) / **Social** (Play), not Food & Drink.
- [ ] Complete the data-safety form and App Privacy label from
      `DATA_SAFETY.md`, after answering its open questions — Google reviews the
      form against what the app does, and a mismatch is a suspension.
- [ ] **Country availability:** remove Saudi Arabia and Pakistan in both
      stores. Sign-up is blocked there (`server/lib/jurisdictions.js`), so the
      app would install and then refuse every new account.
- [ ] **Play account-deletion link.** Play asks for a web page where people can
      request deletion without the app. `/privacy` describes the in-app path
      and gives an email address; check it meets Play's requirements, or add a
      dedicated page.
- [ ] **Play child-safety standards:** `https://www.drinkedinn.com/child-safety`
      and childsafety@drinkedinn.com as the contact.

**Policies and contacts**

- [ ] The privacy policy **live on `www.drinkedinn.com`** (served by the
      Worker) includes the Innkeeper / Anthropic paragraph. Apple guideline
      5.1.2(i) requires disclosure plus permission before personal data goes to
      a third-party AI.
- [ ] The privacy policy and the iOS location purpose string match what the
      app does with location — see "Known mismatches" at the end of
      `DATA_SAFETY.md`.
- [ ] These mailboxes receive mail: hello@, privacy@, safety@ and
      childsafety@drinkedinn.com. The app and the legal pages point people at
      them.

---

## 4. Still open, and not a code problem

**Trademark opinion.** Still the largest unresolved risk. The repositioning
around moments, places and people materially improved the position — "Inn" now
has an independent meaning, the comparison is gone from all copy, and the blue
chip is gone from the branding. A clearance opinion before you spend on growth
is a few hundred dollars against the cost of a forced rebrand.

**Legal review of the policies.** The privacy policy, terms and guidelines
need a qualified read on liability, governing law and jurisdiction — and now
on the AI provider: what the Innkeeper sends to Anthropic, the terms that
cover it, and whether the in-app permission needs a server-side record
(`DATA_SAFETY.md`, questions 1, 2 and 5).

**Grievance Officer** — required by India's IT Rules 2021 if you operate there.
A name and contact on the legal pages. (India's minimum age in the app is 25.)

**Brand placements — a decision for you.** The server still contains a
brand and ad system, managed by admins and built for alcohol brands (`server/routes/brands.js`,
`server/routes/ads.js`, eligibility rules in `server/lib/jurisdictions.js`).
No screen in the mobile or web app shows it today, which is what the store
answers ("no ads", "does not promote alcohol") rely on. Switching it on would
contradict the repositioning and the store declarations, and would need the
age rating, the listing, the data forms and the policies redone first.

---

## What is already done

| | |
|---|---|
| Security | Keychain tokens, JWT revocation, login lockout, per-country minimum age, biometric lock |
| Safety | Content filter on posts and comments, reporting, mutual blocking, Safety Center with child-safety reports, admin review queue |
| Compliance | Account deletion, live legal pages, per-country age rules |
| Reliability | 97 tests, CI on every push, grouped error reporting with secret scrubbing |
| Product | iOS + Android app: moments, stories, places (nearby, saved, visited, rated, trips), groups, events, DMs, the Innkeeper, ranked feed, push, first-party analytics |

# Launch checklist

Everything that has to happen outside the codebase. Ordered by what blocks what.

DrinkedInn is now a social network about moments, places and people. Nothing
alcohol-related should be visible to members or in the store listings; the
safety rules against underage drinking, drink-driving and dangerous drinking
stay, because members' posts can still mention drinks.

## Submit: the steps only you can do

In order. The rest of this file has the detail behind each one.

**Decide first**

1. **The Innkeeper.** Set `ANTHROPIC_API_KEY` on the Worker and use the
   optional copy at the end of `STORE_LISTING.md`, or leave it off. The
   listing is written for "off".
2. **Age verification.** Pick a provider (section 1), or keep Account → Age
   verification hidden.

**Both stores, before either submission**

3. Retire the old `drinkeden` Vercel project (just below).
4. Sync the schema first, then deploy. This release adds columns (a story's
   photo and caption), and code that writes them fails until they exist:
   `node scripts/sync-schema.js` (a dry run), then `--apply`, against
   production (see `CLOUDFLARE.md`). Then `npm run deploy` from the repo
   root, which builds the web app as well as the Worker. Then open
   `https://www.drinkedinn.com/delete-account`, `/privacy` and
   `/child-safety` in a private window. All three must load with no sign-in
   and no age gate.
5. Check that hello@, privacy@, safety@ and childsafety@drinkedinn.com receive
   mail. Deletion requests to privacy@ must be done within 30 days: delete the
   account from the admin panel. Name who does that, and who works the
   moderation queue: the legal pages promise action on reports within 24
   hours.
6. Create the reviewer demo account: date of birth 25 or older (India's
   minimum, the strictest market a reviewer might be in), seeded with
   moments, places, a group and an event, nothing about drinks. Its email
   and password go in Apple's review notes and Play's App access section.
   Move the seeded events and challenges into the future too
   (`node scripts/refresh-demo-dates.js`, then `--apply`): today every one is
   in the past, so "Find events" and "Take part in challenges" in the
   description would show nothing.

**Apple**

7. In App Store Connect, create the app record for bundle ID
   `com.drinkedinn.app`.
8. Put its Apple ID (`ascAppId`) and your Team ID (`appleTeamId`) in
   `mobile/eas.json` under `submit.production.ios`.
9. `cd mobile && eas login && eas init`. This writes `extra.eas.projectId`
   into `app.json`; without it the app cannot get push tokens.
10. Let EAS manage the iOS credentials, and say yes when it offers to set up
    Push Notifications.
11. `eas build --profile production --platform ios`, then
    `eas submit --platform ios`. This uploads the build; it is not yet sent
    for review.

**Google**

12. Create the app in Play Console for package `com.drinkedinn.app`.
13. `eas build --profile production --platform android`, and upload that
    first AAB by hand. Play only accepts uploads through its API after that.
14. Create a service account with release access, and save its JSON key as
    `mobile/play-service-account.json` (it is gitignored; never commit it).
    Later builds go up with `eas submit --platform android`.
15. If your developer account is a personal one created after November 2023,
    run a closed test with at least 12 testers for 14 days in a row before
    you can apply for production.
16. App content: target audience **18 and over** only; child-safety
    standards URL `https://www.drinkedinn.com/child-safety` with contact
    childsafety@drinkedinn.com; Delete account URL
    `https://www.drinkedinn.com/delete-account`; the data safety form from
    `DATA_SAFETY.md` (answer its open questions first).

**Then, in each store**

17. Age rating **18+**. Remove **Saudi Arabia** and **Pakistan** from the
    countries. Paste the copy and review notes from `STORE_LISTING.md`.
    Then send the build for review.

Android push needs Firebase too: a `google-services.json` set as
`android.googleServicesFile` in `app.json`, and the FCM key uploaded to EAS.
Without it, push works on iOS only; nothing else breaks.

---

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

Not set in production yet, so the apps hide the Innkeeper and the store copy
says nothing about it. It is optional for launch. To switch it on:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

Then use the optional section at the end of `STORE_LISTING.md`, and do the
two "Only if the Innkeeper is on" checks in section 3.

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
eas init                    # writes extra.eas.projectId, which push needs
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
      Explore, Places, a place page, groups, events, challenges, Memories,
      Safety Center (and the Innkeeper, if it is on) — and confirm nothing
      drink-related shows. Old
      posts, seeded groups, challenges and events from before the
      repositioning can still be in the database — that is data, not code.
- [ ] **Only if the Innkeeper is on:** the permission screen appears before
      the first message, and a real answer comes back. If it is off, check it
      appears nowhere (Account, Explore, Safety Center).
- [ ] **Only if the Innkeeper is on: its replies can be reported.** Play's
      generative-AI policy requires an in-app way to flag AI output, and the
      Safety Center already
      tells members to "press and hold the Innkeeper's reply to report it".
      As of 16 Dec 2026 nothing in the mobile app uses
      `components/safety/useAiOutputReport.js`, so press-and-hold does nothing.
      Wire it before submitting.
- [ ] Account → Age verification works or is hidden (see section 1).
- [x] **Account deletion removes photo files too.** `server/lib/deleteUser.js`
      now erases the member's uploads in R2 after the rows. The one photo
      that stays is the cover of a place they added, which stays with the
      place.
- [x] **Default avatars (apps).** The apps draw initials on the device and
      no longer contact DiceBear (23 Dec 2026). The website still does, and
      its privacy policy says so — `DATA_SAFETY.md`, question 7.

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
- [ ] **Play account-deletion link:** `https://www.drinkedinn.com/delete-account`.
      The page is built (in-app steps, delete on the web, privacy@ for anyone
      who cannot sign in, what is deleted and kept). It is live only after
      the next deploy.
- [ ] **Backups match the deletion page.** `/delete-account` and the privacy
      policy say backups and logs roll off within 30 days. Check the Turso
      plan's point-in-time restore window is 30 days or less, and that no
      other provider keeps copies longer (Resend's email logs, Cloudflare's
      logs), or change both pages.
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
      them, and `/delete-account` promises a deletion within 30 days of a
      confirmed request to privacy@.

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
| Compliance | Account deletion in the app and on the web (`/delete-account`), live legal pages, per-country age rules |
| Reliability | Server test suite, CI on every push, grouped error reporting with secret scrubbing |
| Product | iOS + Android app: moments, stories, places (nearby, saved, visited, rated, trips), groups, events, DMs, the Innkeeper (hidden until its key is set), ranked feed, push, first-party analytics |

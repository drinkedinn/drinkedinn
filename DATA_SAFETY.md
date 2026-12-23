# Play Data Safety & Apple App Privacy — what to declare

Every row below is grounded in the schema or the code, with the file that
proves it. Nothing here is inferred from what the app *looks* like it does —
the published privacy policy and these declarations have to agree with
`server/db.js` and the routes, and the fastest way for them to drift is for
someone to fill this in from memory.

**What changed in this revision (16 Dec 2026):**

1. **The Innkeeper sends personal data to an AI provider (Anthropic).** The
   previous version of this file said nothing is shared with anyone. See
   "Service providers" and "The Innkeeper" below.
2. **Location is not purely ephemeral.** The Nearby fix is used and dropped,
   but the country derived from the IP address is stored on the account, and
   "Use my current location" when adding a new place stores rounded
   coordinates on that place. The answers below changed accordingly.
3. **Default avatars and DiceBear.** Since 23 Dec 2026 the mobile app draws
   initials itself and never contacts DiceBear, so nothing in the store forms
   depends on it. The website still loads DiceBear avatars; its privacy
   policy names DiceBear. See question 7.

Where the right answer depends on a judgement only the owner can make, it is
listed under **Open questions for the owner** at the end instead of guessed.

---

## Service providers that receive member data

None of these is an ad network or a data broker. Each receives data only to
run a part of the service.

| Provider | What it receives | Why | Where in code |
|---|---|---|---|
| **Anthropic** (AI) | For each Innkeeper message: the member's name and headline; up to 25 places they rated (name, category, city, country, score, **note**); up to 20 places they visited and 15 they saved (name, category, city, country); the new message and up to 10 earlier messages of that conversation | Generating the Innkeeper's reply | `server/routes/sommelier.js` |
| Cloudflare | All app traffic (Worker hosting and CDN), uploaded photos (R2 storage), request logs — Workers observability is on, so request URLs, including query strings, are logged | Hosting, storage | `wrangler.jsonc`, `server/routes/upload.js` |
| Vercel | Only requests to the bare domain `drinkedinn.com`, which Vercel answers with a redirect to `www` (IP address and URL of that request). `www`, where the app and API live, is served by the Cloudflare Worker (verified 16 Dec 2026: `www.drinkedinn.com/api/health` reports `"runtime":"workers"` and carries no `x-vercel-id`) | Redirect | — |
| Turso | The whole database | Database host | `server/db.js` |
| Resend (or an SMTP provider) | Email address, name, verification and reset links, digest content | Transactional email | `server/lib/mailer.js` |
| Expo push service → Apple (APNs) / Google (FCM) | Device push token, plus the notification text: the other member's display name and a short fixed message (no post or message content) | Push notifications | `server/lib/expoPush.js`, `server/lib/notify.js` |
| Browser push services | Web push subscription, same notification text | Web push | `server/lib/push.js` |
| Age-verification provider | **Nothing today.** `AGE_PROVIDER` is the stub. If one is configured, it receives a selfie or photo ID — this file must be updated before that happens | Optional age check | `server/lib/ageAssurance.js` |
| **DiceBear** (`api.dicebear.com`) — **website only** | A member's display name, in the image URL, whenever the website shows their default avatar, plus the viewer's IP address. The mobile apps draw initials on the device and send DiceBear nothing | Drawing initials avatars on the website | `server/routes/auth.js` (stores the default avatar URL), `client/src/components/Avatar.jsx`; the apps treat that URL as "no photo" in `mobile/src/components/ui/Avatar.js` |

DiceBear is not under any agreement with us. It does not affect the App Store or Play forms, which describe the apps. See question 7.

**Not a member-data recipient:** the admin-only AI agents
(`server/agents/`). They send aggregate counts (number of users, posts,
messages…) and the task an admin types to whichever LLM an admin configures
(OpenAI, Anthropic or Gemini; a built-in simulation by default). They are not
mounted on the Cloudflare Worker that serves `www.drinkedinn.com`; they exist
only on Node deployments (`server/app.js`), i.e. a local run or the old
`drinkeden` Vercel project if it is still live.

---

## The Innkeeper (AI places guide)

| | |
|---|---|
| **Entry points** | Account → Ask the Innkeeper; also reachable from Explore and the report flow |
| **Switched on?** | Not yet. Production has no `ANTHROPIC_API_KEY`, so the app hides every entry point and nothing is sent. The code ships in the build, so keep the declarations below either way |
| **Sent to** | Anthropic, `https://api.anthropic.com/v1/messages` |
| **When** | On every message the member sends, and only after they allow it |
| **What** | Listed in the table above. The rating **note** is free text the member wrote |
| **Stored by us** | No. The server does not save the conversation; it lives in the app's memory for that session |
| **Stored by Anthropic** | Per the terms the API key was created under — owner to confirm (question 1) |
| **Permission** | A one-time "Before you ask" screen lists exactly what is sent and asks to allow or decline (`mobile/src/components/sommelier/AiConsentCard.js`, web `client/src/components/InnkeeperChat.jsx`). The answer is saved per account on the device or browser |

Apple guideline 5.1.2(i) requires that sharing personal data with a
third-party AI is disclosed and that the member gives explicit permission
first. The permission screen and the privacy-policy paragraph are what meet
it — both must be in the submitted build and live on the site.

---

## Location

| | |
|---|---|
| **Type** | Approximate location — **not** Precise |
| **Collected** | Yes |
| **Shared** | No |
| **Processed ephemerally** | **No** — see below |
| **Required** | Yes for the country (see below); the device position is optional |
| **Purposes** | App functionality; Fraud prevention, security and compliance (per-country minimum age); Analytics (country on events) |

Three separate things, and only the first is ephemeral:

1. **Nearby.** `useNearbyLocation.js` asks for `Accuracy.Balanced` (~100 m),
   rounds to 2 decimal places (~1.1 km) on the device, and `GET
   /places/nearby` uses it to search and writes nothing (`server/routes/places.js`).
   `app.json` declares only `ACCESS_COARSE_LOCATION`; `ACCESS_FINE_LOCATION` is
   deliberately not requested. Declaring Precise would be over-declaring.
2. **Adding a new place.** "Use my current location" in Add place
   (`NewPlaceForm.js`) sends the same rounded coordinates, and
   `POST /places` **stores** them as the place's `lat`/`lng`, with
   `created_by` set to the member. Optional — the member taps it.
3. **Country.** At sign-up the country is taken from the IP address by the
   hosting edge (Cloudflare's header, or Vercel's when `TRUST_VERCEL_GEO=1`;
   `server/lib/clientCountry.js`). If the edge gives none, the country the
   member picks in onboarding is saved instead (`server/routes/users.js`,
   write-once). It is stored on the account (`users.country_code`) and on
   analytics events. Automatic, so required.

Because 2 and 3 are stored, "processed ephemerally" must be **No** for this
data type. Whether a country alone counts as "approximate location" is a
judgement call (question 4), but Approximate location has to be declared for
Nearby anyway, so declaring it covers the country too.

**Not the same thing:** the places a member saves, visits or tags are stored
and form a history of where they have been. That is content the member
entered, covered under "Other user-generated content" below.

---

## Personal info

| Item | Collected | Shared | Required | Purpose |
|---|---|---|---|---|
| Name | Yes | See questions 2 and 7 | Yes | Account management, App functionality |
| Email address | Yes | No | Yes | Account management, Developer communications (verification, reset, optional digest) |
| User IDs | Yes | No | Yes | Account management |
| Other info — date of birth | Yes | No | Yes | Fraud prevention, security and compliance (minimum-age check) |
| Other info — headline, bio, interests | Yes | See question 2 (headline) | No | App functionality, Personalization |

Date of birth is collected once at registration to enforce the per-country
minimum age (`server/routes/auth.js`, `server/lib/jurisdictions.js`) and is
write-once — it cannot be changed by a profile edit.

---

## Photos and videos

Photos: collected, not shared, optional, app functionality. Post, story,
group-post and profile photos. Images only — every picker uses
`MediaTypeOptions.Images`. Uploads go to R2
(`server/routes/upload.js`). JPEG uploads have EXIF, including GPS, stripped
before storage (`server/lib/imageSafety.js`); PNG, GIF and WebP are accepted
as they are. Deleting an account removes the member's photo files too
(`server/lib/deleteUser.js` erases everything under `uploads/u/<id>/`), except
the cover photo of a place they added, which stays with the place.

---

## Messages

Other in-app messages: collected, optional, app functionality.

- Direct messages between members, stored (`messages`). Not shared.
- Innkeeper conversations: not stored by us, but sent to Anthropic (see
  question 2). Google lists "chat content" under Other in-app messages, which
  is the closest fit.

---

## App activity

| Item | Collected | Shared | Required | Purpose |
|---|---|---|---|---|
| App interactions | Yes | No | Yes | Analytics |
| Other user-generated content | Yes | See question 2 | No | App functionality |
| In-app search history | See question 3 | No | — | App functionality |

**App interactions:** `analytics_events` — event name, small fixed props,
platform, country, session, and `user_id`, so it is linked. First party only;
no third-party analytics SDK. Never stores post text, message text, search
terms or IP addresses (`server/db.js`, comment above the table).

**Other user-generated content:** posts, comments, stories, polls and votes,
place ratings and notes, places added, saved and visited, groups, group
posts, events and RSVPs, challenge entries, reports filed.

---

## App info and performance

Crash logs and Diagnostics: collected, not shared, app functionality and
analytics. `error_reports` stores the message, stack trace, route, platform
and app version; `error_occurrences` links each to a `user_id`, which makes it
personal data rather than anonymous telemetry — declare it as linked.

---

## Device or other IDs

Collected, not shared, purposes Analytics and App functionality (push).
`analytics_events.anon_id` is a random per-installation id, `session_id` a
per-session id; push registration stores a token per device in
`device_tokens` and `push_subscriptions`.

**Not an advertising ID.** Nothing reads IDFA/AAID, and there is no
third-party analytics or ads SDK.

---

## Not collected

Contacts, precise location, background location, health and fitness,
financial or payment info (there are no purchases), browsing history,
calendar, audio, files, installed apps, advertising ID. Face ID and
fingerprint unlock run on the device and send nothing.

---

## Play form — the general questions

| Question | Answer |
|---|---|
| Does the app collect or share any of the required user data types? | Yes |
| Is all collected data encrypted in transit? | Yes — HTTPS only |
| Can users request that their data be deleted? | Yes — in-app (Account → Privacy & data → Delete my account), and on the web at `https://www.drinkedinn.com/delete-account`, which also gives privacy@drinkedinn.com for anyone who cannot sign in. Use that URL as the Play "Delete account URL". Deletion erases the account, its content and its photo files; places and groups the member created stay without their name, moderation records are kept, and backups and logs roll off within 30 days |
| Data sold? | No |

---

## Apple App Privacy label

Apple's label has no "shared" column: data a service provider handles for you
is declared under the same categories. The Innkeeper therefore adds no new
category — the data it sends is already declared below — but Apple requires
the in-app disclosure and permission described above (guideline 5.1.2(i)).

**Data Linked to You**

| Category | Data types | Purposes |
|---|---|---|
| Contact Info | Name, Email Address | App Functionality |
| Location | Coarse Location | App Functionality, Analytics |
| User Content | Photos or Videos; Emails or Text Messages (direct messages); Other User Content (posts, comments, stories, ratings and notes, places, groups, events, Innkeeper conversations) | App Functionality |
| Identifiers | User ID, Device ID (install id, push token) | App Functionality, Analytics |
| Usage Data | Product Interaction | Analytics |
| Diagnostics | Crash Data, Other Diagnostic Data | App Functionality, Analytics |
| Other Data | Date of birth | App Functionality (minimum-age check) |

**Data Not Linked to You:** none.

**Data Used to Track You:** none. No ad network, no data broker, no
cross-app tracking.

Search History: see question 3.

---

## Open questions for the owner

These are classification calls, not facts the code can settle. Write the
answer next to each before filling in the forms.

1. **Anthropic's terms and retention.** Which terms does the production
   `ANTHROPIC_API_KEY` fall under, how long does Anthropic keep API inputs and
   outputs, and are they used for training? Check the Anthropic Console and
   the commercial terms / data processing addendum you accepted. The privacy
   policy says Anthropic "processes this on our behalf" — that is only true if
   those terms say so.

2. **Is sending data to Anthropic "sharing" on Google Play?** Google does not
   count a transfer as sharing when it goes to a *service provider* that
   processes the data on your behalf and under your instructions.
   - If question 1 confirms Anthropic acts as your processor (no training on
     your data, deletion on a set schedule), answer **"Collected, not
     shared"** for Name, Other info (headline), Other user-generated content
     and Other in-app messages.
   - If you cannot confirm that, mark those four as **Shared**, purpose App
     functionality. Over-declaring is the safer side of a mismatch.

3. **Search terms in request logs.** Explore and Places search send the
   search text in the URL (`/search?q=`, `/places?q=`). The app never stores
   it, but Cloudflare's Workers logs record request URLs while observability
   is on (`wrangler.jsonc`). If those logs count as collection, declare
   **In-app search history** (Play) / **Search History** (Apple). The
   alternative is to keep search text out of the logged URL.

4. **Is the country "approximate location"?** Google defines approximate
   location as an area of at least about 3 km², "such as the city a user is
   in". A country derived from the IP address arguably qualifies. The forms
   above already declare Approximate / Coarse location, so this only affects
   whether "Required" is the right answer for it. The recommendation is to
   leave it as declared.

5. **Proof of the Innkeeper permission.** The answer is saved on the device
   or browser, per account. Apple does not ask for a server-side record; a
   GDPR review might want one. Decide with whoever reviews the policies.

6. **Age-verification provider.** Before turning one on, decide whether a
   selfie-based age estimate counts as biometric data in the markets you
   serve, and add the provider to this file, the privacy policy and both
   store forms.

7. **DiceBear avatars — resolved for the apps (23 Dec 2026).** The apps now
   draw initials themselves and treat a stored DiceBear URL as "no photo", so
   the App Store and Play answers need nothing for DiceBear. Still open for
   the **website** only, where the original note below applies.

   Original note: every member without a profile photo has a
   DiceBear URL as their avatar, with their name in it, so each device that
   shows that member asks `api.dicebear.com` for the image. There is no
   agreement with DiceBear, so it is hard to call it a service provider.
   - Recommended: draw the initials avatar inside the app (a code change in
     `server/routes/auth.js` and the two mobile `Avatar.js` files, plus the
     existing stored URLs). The question then goes away.
   - Otherwise: mark Name as **Shared** on Play (purpose App functionality)
     and name DiceBear in the privacy policy.

---

## Keep these in sync

1. This file
2. `client/src/components/LegalPage.jsx` — the published privacy policy
3. `mobile/app.json` — the iOS location purpose string and the Android
   permissions
4. `mobile/src/components/sommelier/AiConsentCard.js` and
   `client/src/components/InnkeeperChat.jsx` — the Innkeeper permission text
5. The Play Console / App Store Connect forms

A reviewer comparing the policy against the declaration is a normal part of
review, and the two contradicting each other is a worse finding than either
being incomplete.

**Known mismatches (re-checked 23 Dec 2026): none open.** The four listed on
16 Dec are fixed:

- Location: the privacy policy and the iOS purpose string (`mobile/app.json`)
  now both cover "Use my current location" in Add place, rounded to about
  1 km and stored on the new place.
- Country: the privacy policy now says the country is worked out from the IP
  address at sign-up and kept on the account.
- Sharing: "Who we share it with" now names the push services (Expo, Apple,
  Google) and DiceBear.
- Account deletion now removes the member's photo files as well as the rows
  (`server/lib/deleteUser.js`, `storage.removePrefix`). The privacy policy and
  `/delete-account` say which photo stays: the cover of a place the member
  added.

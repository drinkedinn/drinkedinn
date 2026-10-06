# Play Data Safety & Apple Privacy Nutrition — what to declare

Every row below is grounded in the schema or the client code, with the file
that proves it. Nothing here is inferred from what the app *looks* like it
does — the published privacy policy and these declarations have to agree with
`server/db.js`, and the fastest way for them to drift is for someone to fill
this in from memory.

**Current state: the Play declaration says location is NOT collected. That is
now wrong** — `expo-location` was installed so the Nearby tab can work. This
file is what it should say instead.

---

## Location

| | |
|---|---|
| **Type** | Approximate location — **not** Precise |
| **Collected** | Yes |
| **Shared** | No |
| **Processed ephemerally** | **Yes** |
| **Required** | No — optional |
| **Purpose** | App functionality |

**Why approximate and not precise.** `useNearbyLocation.js` requests
`Accuracy.Balanced` (~100m), and `app.json` declares only
`ACCESS_COARSE_LOCATION` — `ACCESS_FINE_LOCATION` is deliberately *not*
requested. Declaring Precise would be over-declaring and invites questions the
app cannot answer.

**Why ephemeral.** `GET /places/nearby` uses the coordinates to compute a
bounding box and distances and performs no `INSERT` or `UPDATE`
(`server/routes/places.js`). `lib/analytics.js` stores `country_code` but no
coordinates. The position is never written to the account, a post, or
analytics.

**Also worth knowing for the form:** coordinates are rounded to 2dp (~1.1km)
on the device before they are sent, because they travel in a query string and
the Worker runs with observability on — so an unrounded fix would sit in
Cloudflare's request logs. Rounding moves a 50km search by at most ~385m.

**Not the same thing:** the venues a member tags or marks visited (`places`,
`place_visits`) *are* stored and are a movement history. They are user-entered
content, not device location, and are covered under "Other user-generated
content" below.

---

## Device or other IDs

| | |
|---|---|
| **Collected** | Yes |
| **Shared** | No |
| **Required** | No |
| **Purpose** | Analytics; push delivery |

`analytics_events` carries `anon_id` (per-installation) and `session_id`
(`server/db.js`). Push registration stores a token per device in
`device_tokens` and `push_subscriptions`.

**Not an advertising ID.** Nothing in the app reads IDFA/AAID, and there is no
third-party analytics or ads SDK.

---

## Crash logs & Diagnostics

| | |
|---|---|
| **Collected** | Yes |
| **Shared** | No |
| **Required** | No |
| **Purpose** | Crash reporting; diagnostics |

`error_reports` stores the message, stack trace, route, platform and app
version. `error_occurrences` links each to a `user_id`, which is what makes
this personal data rather than anonymous telemetry — declare it as linked.

---

## Personal info

| Item | Collected | Shared | Purpose |
|---|---|---|---|
| Name | Yes | No | Account management |
| Email address | Yes | No | Account management |
| User IDs | Yes | No | Account management |
| Other info (date of birth) | Yes | No | Age verification |

Date of birth is collected once at registration to enforce the 18+ gate
(`server/routes/auth.js`) and is write-once — it cannot be changed by a
profile edit.

## Photos and videos

Collected, not shared, app functionality. Uploaded images go to R2
(`server/routes/upload.js`), EXIF is stripped before storage — including GPS.

## Messages

Collected, not shared, app functionality. Direct messages between members
(`messages`).

## Other user-generated content

Collected, not shared, app functionality. Posts, comments, stories, ratings,
and the venues a member tags or marks visited.

---

## Apple privacy nutrition label

The same facts, in Apple's wording:

- **Linked to You:** Contact Info (email), User Content (photos, posts,
  messages), Identifiers (user ID), Diagnostics, Usage Data
- **Not Linked to You:** Location (Coarse) — processed for the request and not
  retained
- **Used to Track You:** *nothing*. No ad network, no data broker, no
  cross-app tracking.

---

## Keep these three in sync

1. This file
2. `client/src/components/LegalPage.jsx` — the published privacy policy
3. The Play Console / App Store Connect forms

A reviewer comparing the policy against the declaration is a normal part of
review, and the two contradicting each other is a worse finding than either
being incomplete. The most recent example in this repo: crash diagnostics were
declared in the store listing and appeared nowhere in the policy.

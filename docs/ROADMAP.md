# Roadmap

Planned development of Cat-O-Fit, in rough order of priority. What is already done is in the
[CHANGELOG](../CHANGELOG.md). Suggestions and help are welcome – see [CONTRIBUTING](../CONTRIBUTING.md).
Deutsch: [Roadmap](de/ROADMAP.md).

**As of:** 27 December 2026, v4.4.0.

**Where to follow it:** each release has a [milestone](https://github.com/Bingerminger/cat-o-fit/milestones)
with a tracking issue, and the [board](https://github.com/users/Bingerminger/projects/2) shows what is
accepted, planned, in progress and released. Ideas go into
[Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas), where
everyone can vote with 👍; bugs go into an [issue](https://github.com/Bingerminger/cat-o-fit/issues/new/choose).

## Done: v4.4.0 – Calendars and routes

Matches and training sessions with a date and time in the run plan, which adapts only the weeks they affect; a
plan that says what does not fit into the week; long plans that keep strength and tempo until the volume really
falls; calendar links that also work behind a sign-in; and the stored route of an activity as a GPX file. Tracking
issue: [#15](https://github.com/Bingerminger/cat-o-fit/issues/15). Details are in the [CHANGELOG](../CHANGELOG.md).

## Done: v4.3.0 – Exercises shown anew

All 120 movements described anew and solved on a real skeleton, one figure and one stage from the smallest
picture to the whole session, a view from all sides – and updates that arrive by themselves, without an
older app on another device undoing anything. Tracking issue:
[#14](https://github.com/Bingerminger/cat-o-fit/issues/14). Details are in the [CHANGELOG](../CHANGELOG.md).

## Done: v4.2.0 – Strength, movement and reliability

Strength in depth (estimated 1RM, personal records, plate calculator, rest timer, starter programmes,
your own exercises and workouts), following along on a 3D stage with a trainer you choose, a library of
120 exercises, plans that adjust their volume and carry a season of several races, a performance test,
weather per session – and a large round of fixes for sync, offline start, plans, imports and health
values. Tracking issue: [#6](https://github.com/Bingerminger/cat-o-fit/issues/6). Details are in the
[CHANGELOG](../CHANGELOG.md).

## Done: v4.1.0 – Your units

Miles and min/mi, pounds, feet and inches, °F, the first day of the week and lab values in
conventional units such as mg/dL – chosen per person, with the browser's region as the default;
storage stays metric. Details are in the [CHANGELOG](../CHANGELOG.md).

## Done: v4.0.0 – Cat-O-Fit speaks your language

The first public release: seven languages with a language per person, server texts and recorded
voice cues in every language, English for developers, the AGPL-3.0-or-later licence, a public demo,
the import from Strong, Hevy and FitNotes, and templates for Unraid and CasaOS. Details are in the
[CHANGELOG](../CHANGELOG.md).

## After v4.4

### v4.5 – Plans, food and health values

- A short tempo run in weeks without a match, also when two club training sessions leave no calm day for it –
  and strength on the days of club training (or on other days, if you prefer), so that the demanding days do not line up.
- Cycle data that arrive automatically from Apple Health or Health Connect: the current format of Health Auto
  Export, and a period that grows day by day.
- Nutrition values of about 7,000 foods from the German Nutrient Database (BLS 4.0), offline and searchable in
  German and English, next to the curated values and Open Food Facts.
- New lab values: HbA1c, fasting glucose, cholesterol (total, LDL and HDL) and triglycerides.

### On demand

- Club calendars (`.ics`) as a file with a preview or as a subscription address – as soon as someone wants to
  use them. Tell us in [Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas)
  which program your club's calendar comes from.
- Web Push for installed PWAs (iOS 16.4+) next to the `.ics` reminders. It only works over HTTPS and needs a server
  that sends messages on its own.
- FIT export and the full recording with heart rate and pace, next to the GPX export.
- LOINC codes for lab values, once there are lab files to import.
- More languages (Polish, Swedish, Danish, Czech, Ukrainian …), and a translation platform once
  contributors ask for one.

## v5.0.0 – Organisations: real authentication and privacy beyond 32 people

The current family and team model is **trust-based**. Since v3.20.0 the server checks the PIN, opens
a session and protects the private areas (cycle, lab values, supplements) and admin actions. All other
data are readable by every device in the network, an admin can open and manage every member, and the
team and family figures are aggregated **on the client** across all members (`teamstats.js`). That is
exactly right for a family or a small team and deliberately carries **up to 32 people**. Beyond that,
"Team & Family" becomes an **organisation** – and the model tips over. Larger or open groups (clubs
with more than 32 members, several families, public use) need a new foundation:

- **Real authentication** – a session for **all** areas, mandatory individual accounts without a
  `0000` start, slow key derivation, and keys (Health, calendar) stored only as hashes.
- **Privacy boundaries** – fine-grained visibility and roles instead of "the admin sees and opens
  everything".
- **Scalable aggregation** – team and family figures on the server or lazily instead of loading every
  member into the browser (the current `teamstats.js` model gets slow with many people on one device).
- **Optional:** invitation flows, several or larger families.

**Why exactly 32 until then?** It is the limit up to which everyone plausibly knows each other (trust
replaces strict access control) and up to which the login tiles and client-side aggregation stay
smooth on iPhone and iPad. The server handles more (proven in the load test) – 32 is a deliberate
**product and trust limit**, not a technical one. Raising it only makes sense on the v5.0.0
foundation; before that it would water down security and privacy.

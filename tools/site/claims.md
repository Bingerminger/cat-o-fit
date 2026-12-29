# Claims of the project site

Every factual statement on the project site (built by `tools/build-site.mjs` from
`tools/site/content.mjs`) carries an id (`c` in the texts, `data-c` in the HTML). This register says
per id what is claimed and where it is backed. `node tools/build-site.mjs --check` (and
`test/site.test.js`) fails when a page uses an id missing here, a row here is used by no page, or the
English and German pages back different ids.

Paths are in this repository. Where a test is named, it holds the statement in the code. Numbers in
braces come from the code at build time and are checked against it (rule S6).

**Review before every release:** what a release adds or changes on the start page – new functions,
figures, images – is read against this register (see “Project site” in `docs/DEVELOPMENT.md`).

## Top of the page

| Id | Claim | Evidence |
|---|---|---|
| `tagline` | Training for the whole family, on your own server. | `README.md` line 7, `README.de.md` lines 7 to 9 |
| `context` | Plans, load, nutrition, cycle and lab values in one place and in context; no subscription, no account. | `README.md` lines 8 and 9; “Truly yours” (“no account, no advertising, no telemetry”: `docs/operations/privacy.md`) |
| `demo-browser` | The demo runs in the browser with an invented family and saves nothing. | `README.md` “Try the live demo”; `js/demo.js`, `js/demo-mode.js`, `js/demo-server.js`; tests `test/demo-mode.test.js`, `test/demo-xhr.test.js`, `tools/test-browser.mjs` part “demo” (no request leaves the browser except the weather) |
| `stage` | What moves at the top is the 3D stage of the app, live. | `tools/site/stage.js` loads `js/stage-show.js`, the movements and the figure from the demo built beside the page; `test/site.test.js` SITE-05, `tools/test-browser.mjs` part “demo” |

## New in this release

| Id | Claim | Evidence |
|---|---|---|
| `foods` | {foods} foods with calories and protein ship with the app; the search runs on the device, also without a network. | `assets/foods/bls.json` (the number is taken from there), `js/foodbase.js`; `docs/usage/nutrition.md`, `docs/operations/privacy.md`; `test/foodbase.test.js` |
| `cooked` | Rice, pasta and quinoa count as cooked in “Log what you ate”: 250 g of rice are 300 kcal; “raw” switches it off. | `js/energy.js` (`curatedNutrition` with `eaten`), `test/foodbase.test.js`; `docs/usage/nutrition.md` |
| `lipids` | HbA1c, glucose, cholesterol and triglycerides stand beside the limits recommended by specialist societies; the own lab's limits come first. | `ANALYTES`, `refRange` and `assessPlain` in `js/labs.js`, `test/labs-sugar-lipids.test.js`; `docs/usage/labs.md`, sources in `docs/knowledge/methods-and-sources.md` |
| `fasting` | “Fasting?” is asked where it matters; without the answer a slightly raised blood sugar is not rated (from 11.1 mmol/l it is, whatever the answer). | `fastingMatters` and `assessPlain` in `js/labs.js`, `js/labs-view.js`; `test/labs-sugar-lipids.test.js` |
| `club-tempo` | In build weeks without a match the run plan gets a short tempo run, even beside two club sessions. | `js/plangen.js`; `test/plangen-invariants.test.js`; `docs/usage/training.md`; CHANGELOG 4.5.0 |
| `club-strength` | Strength shares the day with club training, the days in between are easier. | `js/plangen.js`; `docs/usage/training.md`; CHANGELOG 4.5.0 |
| `cycle-import` | The current format of Health Auto Export (“Cycle Tracking”) arrives; only the bleeding is read, nothing else in that list is stored. | `api/health-map.php`, `tools/test-health-ingest.php`; `docs/usage/apple-health.md` “Your cycle”; CHANGELOG 4.5.0 |
| `foods-names` | Food names are in German and English; the other languages estimate as before. | `foodTableAvailable` in `js/foodbase.js`; CHANGELOG 4.5.0 |

## Ask the app

| Id | Claim | Evidence |
|---|---|---|
| `load` | One tap says how hard it was; minutes × effort make the load, across all sports. | `rpeAskCard` in `js/dashboard-coach.js`; `docs/usage/coach-and-load.md`; `js/load.js`, `js/fitness.js` |
| `coach` | One coach recommendation per day with its “why”; no promise to prevent injuries. | `README.md` “Load management you can read”; `docs/usage/coach-and-load.md` |
| `plans-today` | Club sessions and matches are fixed appointments; if one moves, the plan is recalculated from today and the past stays. | `README.md` “Plans that fit”; `docs/usage/coach-and-load.md` “Fixed commitments (football & matches)”; `test/appointments.test.js`, PLAN-D in `test/plangen-invariants.test.js` |
| `exercises` | {exercises} exercises shown by a trainer in 3D, to look at from all sides and follow along in time. | `EXERCISES` in `js/exercises.js` (the number is taken from there); `js/motion-stage.js`, `js/motion-player.js`; `docs/usage/training.md` “Exercise library” |
| `non-stop` | A whole session plays hands-free like a workout video – on a 3D stage, with a trainer you choose, music on the beat and recorded voice cues. | `README.md` “Plans that fit” and “Languages” (recorded clips); `docs/usage/training.md` “Follow along non-stop – with music and voice cues” (stage, figure, looks); `TRAINERS` in `js/stage-show.js`; `CREDITS.md` voice clips, `assets/trainer/CREDITS.md` |
| `plans` | Periodized race plans from 5 km to the marathon or programmes without a race, set up by level and running days, volume starting from your history. | `README.md` “Why Cat-O-Fit?” › Plans that fit; `docs/usage/training.md` |
| `cycle` | Phases and forecast stand in a calendar of their own; if the period starts on a demanding day, the app offers to ease it. | `js/cycle.js`; `docs/usage/coach-and-load.md` (cycle-aware) |
| `private` | In the app, cycle, lab values and supplements are visible to the person alone, not even to admins. | `docs/usage/family.md`, `docs/operations/privacy.md` “Who can read what”; `PRIVATE_AREAS` in `js/store-state.js`; `tools/test-api.php` |
| `kitchen` | The shopping list builds itself from everybody's meal plans, minus what is in the pantry. | `docs/usage/nutrition.md` “Shopping list & shared pantry”; `js/shopping.js` |
| `family` | Up to {people} people with their own goals and plans, teams, a shared dashboard, admins who plan for kids. | `README.md` “Built for the whole family”; `MAX_MEMBERS` in `js/storage.js` (the number is taken from there); `docs/usage/family.md` |

## Who it is for

| Id | Claim | Evidence |
|---|---|---|
| `who-race` | From the first 5 km to the marathon, starting from the kilometres run today; triathlon and Hyrox in beta. | `README.md` “Plans that fit” and the comparison notes; `docs/usage/training.md` |
| `who-club` | Training and matches stand firm; runs and strength go where the week has room. | `docs/usage/coach-and-load.md` “Fixed commitments (football & matches)”; `test/appointments.test.js` |
| `strength-depth` | Sets with a hint for the next step, personal records, a plate calculator; the history comes along from Strong, Hevy or FitNotes. | `docs/usage/training.md` “Do a training session”; `js/strength.js`, `test/strength.test.js`; `js/strength-import.js` |
| `health-import` | Body values from Apple Health or Health Connect, runs from the watch as GPX, TCX or FIT, lab values from the report. | `README.md` “Health in context”; `docs/usage/apple-health.md`, `docs/usage/labs.md`; `js/activity-import.js` |
| `who-family` | A shared dashboard, a shared shopping list, privacy where it belongs. | `docs/usage/family.md`, `docs/usage/nutrition.md` |

## Your data

| Id | Claim | Evidence |
|---|---|---|
| `services` | Two services on the net, both optional; what each gets to know and where to switch it off; no account, no advertising, no telemetry. | `docs/operations/privacy.md` “What leaves the house” (the table on the page repeats it) |
| `own-server` | JSON files on your own server – no database, no account, no telemetry. | `README.md` “Truly yours” and “Privacy and external services” (“No account, no telemetry”) |
| `private-server` | The server hands out cycle, lab values and supplements only after that person's PIN sign-in; on the disk they are not encrypted. | `SECURITY.md` “Private areas”; `docs/operations/privacy.md` “What is stored where”; `tools/test-api.php` |
| `take-out` | A backup as JSON, the training as a table (CSV), the plan as a calendar, routes as GPX. | `README.md` “Truly yours”; `docs/usage/areas.md` (backup, “Export as a spreadsheet”); `js/csv-export.js`, `js/ics-export.js`, `js/gpx-export.js` with `test/gpx-export.test.js`; `docs/usage/training.md` “Save the route as GPX” |
| `offline` | The app also works offline and syncs later. | `README.md` “Truly yours”; `service-worker.js`; `tools/test-browser.mjs` part “offline” |
| `open-source` | Open source under the AGPL-3.0-or-later, without third-party dependencies. | `LICENSE`; `package.json` (no dependencies); `README.md` badges |
| `home-network` | Built for your own network: any device that reaches the server can read training, plans and body values; from the internet only with a sign-in in front and HTTPS. | `docs/operations/privacy.md` “Who can read what”; `SECURITY.md` “Important operating notes”; `docs/operations/installation.md` |

## Frequently asked

| Id | Claim | Evidence |
|---|---|---|
| `free` | It costs nothing and has no paid extras. | `LICENSE`; `README.md` (“subscription-free”); no purchase or licence check in `js/` |
| `pwa` | No app-store app: opened in the browser and added to the home screen; with HTTPS it behaves like an app. | `README.md` comparison notes; `docs/operations/installation.md` “HTTPS and ‘Add to Home Screen’” |
| `no-cloud` | No direct connection to the Garmin or Strava cloud; activities come as files or exports. | `README.md` comparison notes |
| `docker` | Docker on amd64 or arm64, or a web server with PHP 8.1 or newer. | `.github/workflows/docker.yml` (platforms); `README.md` “Requirements”; `docs/operations/installation.md` |
| `not-diagnosis` | For documentation and general information for healthy adults; not a medical device, no diagnosis. | `README.md` “Intended use”; `docs/usage/labs.md` |
| `languages` | {languages} languages, one per person, with their names. | `locales/languages.json` (count and names are taken from there); `README.md` “Languages” |
| `translations` | French, Spanish, Italian, Portuguese and Dutch were machine-translated and checked against the app, not yet by native speakers. | `README.md` “Languages”, second paragraph |
| `units` | Units per person: km or miles, kg or pounds, °C or °F, first day of the week, lab values in SI or conventional units. | `README.md` “Languages” (last paragraph); CHANGELOG 4.1.0 |

## Footer

| Id | Claim | Evidence |
|---|---|---|
| `site-privacy` | This page sets no cookies, stores nothing and loads nothing from other servers. | Rules S1 and S7 of `tools/build-site.mjs` (also for `site.js` and `stage.js`); `tools/test-browser.mjs` part “demo” (no outside request, storage empty) |

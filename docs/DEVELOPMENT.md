# Development

Practical guide to working on Cat-O-Fit locally. Architecture background in
[ARCHITECTURE.md](ARCHITECTURE.md), contribution etiquette in
[../CONTRIBUTING.md](../CONTRIBUTING.md).

## Requirements

- **Node.js ≥ 22** – only for the tests (not a runtime dependency of the app; `node --test` with a glob pattern needs Node 21+, CI checks 22 and 24).
- **PHP ≥ 8.1** – for the backend (persistence, sign-in, `.ics`, health import; storage needs `fsync`, which only exists from 8.1). For browsing the
  frontend alone any static server will do, but without PHP nothing can be saved.

There is **no** `npm install` – `package.json` only holds the test script.

## Running locally

```bash
git clone https://github.com/Bingerminger/cat-o-fit.git
cd cat-o-fit

# Option A: full (frontend + PHP backend)
php -S localhost:8000 tools/dev-router.php
# -> open http://localhost:8000 (the router closes data/, .git, tools … like the .htaccess files
#    and sends the same security headers – without it, php -S hands them out)

# Option B: tests only
npm test
```

With an empty `data/` (as it ships in the repo, containing only a `.htaccess`) the app starts in
**first-time setup** (create an admin with their own PIN, optionally demo data). For an instance in
the old format there are developer seeds under `tools/seed/` (generated with `tools/gen-demo-seeds.mjs`):
`cp tools/seed/*.json data/` before the first start – `ensure_bootstrap()` then migrates them to the
first admin `u-1` **without a PIN** (use locally only; since 4.2 an admin without a PIN has a member's
rights on the server until they set one – set it first under Settings → Account). The runtime folders (`data/users`,
`data/family`, `data/auth`) are in `.gitignore`.

### Clean state / reset

```bash
# Reset the server runtime data (afterwards the app is back in first-time setup)
rm -rf data/users data/family data/auth data/.bootstrap.lock data/*.json
```

In the browser also run `localStorage.clear()` and, if necessary, empty the service-worker cache
(DevTools → Application → Storage) so that the fresh shell is loaded.

## Tests

```bash
npm test     # node --import ./test-setup.js --test "test/**/*.test.js"
```

- Runner: the built-in **`node:test`**.
- `test-setup.js` provides a **mini DOM** and a `localStorage` shim (no jsdom). With it, both pure
  logic tests and view render tests (`test/views.test.js`) run in Node.
- Put new logic in a DOM-free module and test it under `test/<module>.test.js`.
- **Sync against a protocol-faithful test server (since v3.20.0):** `globalThis.__fakeServer.install()`
  replaces `fetch` with an in-memory server that reproduces `apply_ops` (global area `rev`,
  tombstones, `replace` with `baseRev`, 2000-op limit → `413`). Knobs via `srv.opts`:
  `latencyMs` (a number or a function per request), `offline`, `failStatus`, `failWhen`, `opLimit`;
  `srv.requests` logs every request, `srv.store(area, {user|scope})` shows the server state.
  Opt-in: without `install()` the simple success mock stays active. Example: `test/sync-integrity.test.js`.
- **Full device storage:** `localStorage.__setQuota(n)` limits the shim to `n` characters
  (`setItem` then throws `QuotaExceededError`), `localStorage.__used()` returns the fill level.
- **PHP API over HTTP:** `php tools/test-api.php` starts its own PHP test server on a copy of `api/`
  with an empty temporary data directory and checks sign-in/session, private areas, protection against
  foreign sites, family rules, PIN rules and the lockout after failed attempts, calendar keys,
  health-import limits, the health intake in the Shortcuts format, `tools/reset-pin.php` and the
  host list.
- **PHP tests without a server:** `php tools/test-health-ingest.php` (Apple Health mapping incl.
  the daily format), `php tools/test-health-xml.php` (full import), `php tools/test-ics.php`
  (calendar time zone, text escaping, line folding), `php tools/test-router.php` (the `php -S` router and
  the nginx proposal: closed paths, security headers as in `.htaccess`) and `php tools/test-storage.php` (persistence: unreadable/empty/corrupt file,
  `replace` with `baseRev`; works on a copy of `storage.php` in a temporary directory).
- **Documentation tests:** `test/docs.test.js` checks links and anchors of all Markdown files, image
  references, the numbers quoted in the docs and README, version equality (version.js, package.json,
  CHANGELOG) and the help links; `test/help-context.test.js` checks the help articles,
  `test/ui-texts.test.js` the terms and number format of the views.
- A **GitHub Actions CI** (`.github/workflows/ci.yml`) runs the tests on every push
  and pull request, plus a smoke test of the Docker image as users run it (`tools/test-docker.sh`).
  `test/release-consistency.test.js` keeps the bug form's version list, the environment variables of the
  installation guide and templates, and the demo and CI workflows in step.

### Testing the PHP API in isolation (without touching real data)

The `node:test` suite mocks `fetch` – the **real** PHP side (`apply_ops`/`changes`/`load_area`/
`ics`/`health-import`) is best checked against an isolated server with its own `data/`.
`DATA_DIR` is fixed to `__DIR__/../data`, so use a copy of the app:

```bash
QA=$(mktemp -d)
rsync -a --exclude='.git/' --exclude='node_modules/' --exclude='/data/' ./ "$QA/"
mkdir "$QA/data"                                  # empty, isolated data directory
php -S 127.0.0.1:8077 -t "$QA" &
curl "http://127.0.0.1:8077/api/api.php?action=ping"
```

This lets you play through ops, `.ics` generation (against `?action=ics&scope=event&id=…&user=u-1`),
parallel access (flock) and the health import **without** changing real data. Before destructive
tests against `data/`, always take a snapshot and restore it afterwards.

## Load test & performance

Verifies that the file-based persistence (`flock` + atomic temp→`rename`) **stays data-intact under
parallel load** and that the latencies are usable. Important: `php -S` is single-threaded by
default – real flock contention only shows with several workers (`PHP_CLI_SERVER_WORKERS`).

**Method:** an isolated app copy with an empty `data/`, 8-worker PHP, load generator `tools/loadtest.py`
(python3 stdlib, `ThreadPoolExecutor`): 10 users, a parallel mix of **write** (single upsert),
**read** (`changes`), **backup** (as the app's full backup since 4.2: one `changes-all` request per
member for the ten non-private areas) and **import** (`replace` with N records).
Integrity checked: no lost updates, `rev` unique, JSON on disk valid, user isolation,
import consistency. Output as a table. Both scripts check the writes by **sets of IDs** (every acknowledged
ID is on the server, and nothing is there that was never sent) instead of by a counter total – under load
a request can reach the server whose response never reaches the client, and one that fails on the way
(e.g. a connection reset at 200 parallel connections) counts as an error, not as lost data.

```bash
QA=scratch/lt-app
rsync -a --delete --exclude='.git' --exclude='node_modules' --exclude='scratch' --exclude='data' --exclude='docs' --exclude='test' ./ "$QA/"
mkdir -p "$QA/data"
PHP_CLI_SERVER_WORKERS=8 php -S 127.0.0.1:8078 -t "$QA" &
python3 tools/loadtest.py http://127.0.0.1:8078/api/api.php "$QA/data" 10 300 80 5 3 100 100
#         BASE_URL                              DATA_DIR    NUSERS·WRITES·READS·BACKUPS·IMPORTS·IMPORT_RECS·CONCURRENCY

# Sustained load ("soak"): constant load for N seconds – shows whether the latency
# runs away as the JSON files grow. Measured per 10-second window (row
# "Soak run 60 s" in the table below).
python3 tools/loadtest_soak.py http://127.0.0.1:8078/api/api.php "$QA/data" 10 5000 500 60 100
#         BASE_URL                                   DATA_DIR    NUSERS·MAXWRITES·CONCURRENCY·DURATION·IMPORT_RECS

lsof -ti :8078 | xargs kill   # stop the server
```

Both scripts write `sessions` (and `health` by import) and check those for integrity, plus the JSON
validity of every file on disk; the backup step reads the ten non-private areas (`cycle`, `labs`,
`supplements` go only to the person themself with a session, and the full backup leaves them out).
A new data area goes into `USER_AREAS` of both scripts.

**Reference platform** (anonymised – only a rough guide; on the Synology or other hardware
the numbers will differ): **Apple M1 Max · 10 cores · 64 GB RAM · macOS 26 · PHP 8.5.12**
(built-in server, 8 workers) · Python 3.15. Synthetic, anonymous test data (`u-load-NN`). Measured
13 November 2026 (4.2, backup in one request per member).

| Load | Requests | Concurrent | Duration | Throughput | Write p95 | Backup p95 | Errors | Integrity |
|---|--:|--:|--:|--:|--:|--:|--:|:--:|
| light | 900 | 40 | 0.25 s | 3,541/s | 18 ms | 16 ms | 0 | ✓ |
| heavy | 3,880 | 100 | 1.19 s | 3,266/s | 51 ms | 47 ms | 0 | ✓ |
| very heavy | 11,580 | 200 | 4.31 s | 2,684/s | 132 ms | 122 ms | 0 | ✓ |
| Soak run 60 s | 65,523 (49,105 writes) | 500 | 60 s | 1,075/s | 779 ms | 674 ms | 0 | ✓ |

The earlier table (summer 2026, before 3.20, PHP 8.5.7 on an older macOS; the backup then read all
13 areas, one request each) showed backup p95 110 / 290 / 836 ms and 4,426 ms in the soak run. Its write
figures are **not comparable** with the ones above: measured side by side on the same machine, the server
of v4.1.1 and that of 4.2 give the same write p95 (55–63 ms and 55–58 ms at 100 parallel), so the
difference lies in the environment, not in the code.

**Assessment:**
- **Integrity: rock solid** – even with 10,000 concurrent writes or 49,000 writes / 14 MB in the
  soak run, no lost update and no corruption.
- **Throughput ceiling ≈ 3,500 req/s** on a single host (saturated at ~100 concurrent). More
  concurrency only brings latency. At 200 parallel connections, some runs showed connections reset by
  the server (`Errno 54`) – the load test counts them as errors; no acknowledged write went missing.
  The cause (presumably the connection backlog of the built-in server) is not examined.
- **Most expensive path: the writes** – each one rewrites the whole area JSON (~O(n)), so they grow with
  the amount of data. The full backup reads every area once per member in one request since 4.2; the
  server still reads whole files, an incremental backup would save only the transfer. For a family
  (≤ 10 users, hardly any concurrency, hundreds of records over the years) this is a **huge reserve**.

## Browser verification

After changes, check the app briefly in the browser (especially for changes close to the UI):

- Local sign-in: a **reload keeps the session** (sessionStorage, since v3.4.0); a real restart
  (empty sessionStorage / new tab) asks for a sign-in again. Sign in from the DevTools console:
  `const s = await import('./js/storage.js'); await s.refreshFamily(); await s.login('<id>','<pin>'); location.hash = '#/';`
  (ID and PIN of the admin person created in the first-time setup). Or simply tap the
  profile tile in the UI. `php -S` does not evaluate `.htaccess` – started with `tools/dev-router.php`
  it closes the same paths and sends the same headers (`php tools/test-router.php` checks both, and the
  nginx proposal in the installation guide); `index.html` carries the Content Security Policy
  additionally as a `<meta>` tag.
- After every shell change, mind the **service-worker cache** – raise `VERSION` in
  `service-worker.js` or empty the cache in the DevTools.

## Data safety & sync (invariants, server-authoritative since v3.0.0)

Do **not** break these rules in the store (`storage.js`) and backend (`storage.php`):

- **The server assigns the `rev`.** Every applied op raises a monotonic area `rev`
  and stamps a server timestamp. Clients NEVER set an authoritative `rev` themselves.
  Conflicts are decided by the server `rev` (not by the device clock).
- **Push first, then pull.** For each area, `syncPass` first sends its own ops, then
  `pullChanges(since=rev)`. This way a pull never overwrites unpushed local edits; a pull
  only wins if `record.rev` is higher.
- **The profile is written field by field (since v4.2).** `setProfile`/`setSetting` queue an op
  `merge` with only the changed fields (`settings` per key); the server merges it into the stored
  record (`apply_ops`, profile only – never family records). A device that has not fetched the
  profile yet, or a second device writing at the same time, therefore no longer wipes fields it did
  not touch. Clear a field with `null`, never by leaving it out. Consecutive merges are folded into
  one op (`foldMerges`); a server without the capability `merge-ops` gets the whole profile
  (`wireOps`). Since v4.3 the server applies an `upsert` of the profile the same way, because apps up to
  v4.1 send the whole profile as this device knows it; replacing it as a whole (restoring a backup) is an
  explicit `replace`. `node tools/test-old-client.mjs v4.1.1 current` runs a real older app (from its git
  tag, in Chrome) against the current server and lists what it would lose – run it before a release that
  touches the sync. Automatic profile writes (the region's unit defaults) wait for the first fetch of
  the profile in the session (`profileFetched()`); automatic plan writes (volume adjustment) wait
  for plans and sessions (`areaFetched(area)`, since 4.2 – the first fetch of an area is announced
  as `onSync(area, 'fetched')`, without a redraw).
- **An outdated app reloads before it writes (since v4.3).** `ping` names the version of the app files next
  to the API (`appVersion`, read from `js/version.js`). `syncNow` announces it as the cancelable event
  `catofit:server-version`; `js/app-update.js` reloads once per version if that one is newer – never while a
  workout, a sheet or an input is open or the app was touched in the last seconds; the ops wait in the
  queue. The service worker's reload waits for the same `isBusy()`. A plan with a higher `gen` than
  `PLAN_GEN` (`planTooNew`) is shown, but not recalculated, not shortened automatically, and says why.
- **The pull marker only advances through a pull (since v3.20.0).** The push response carries the
  GLOBAL area `rev` – taken over as the marker, it skipped other people's changes in between
  (second device, health ingest). `pushAreaNow`/`pushFamilyNow` therefore do not touch `revs`.
  A one-off heal (`syncHeal` = `3.20`) resets all markers on first start so that records
  skipped earlier are fetched again.
- **No op is lost silently (since v3.20.0).** Ops carry an `opId` and are removed after sending by
  identity (never by count/position). They are sent in chunks of ≤ 500 ops
  (`PUSH_CHUNK`; halved on `413`). At most one push runs per user and area (`inflight`).
  `commitLocal` writes the queue first, then the area, and rolls both back when storage is full
  (event `catofit:storage-full`, toast in `app.js`). Bulk imports use `upsertMany`
  (a single write). The queue is compacted (`replace` supersedes everything before it, per ID the
  last op counts). Tabs merge their queues via the `storage` event (`adoptForeignOps`).
- **Treat a server rollback conservatively.** If the server `rev` is lower than the marker,
  `resyncArea` follows with `mergeConservative`: the server wins on an equal or newer `updatedAt`, newer
  local data stays (with `rev` 0, so it is sent again), nothing local is deleted. In addition, once a
  week, a full reconciliation per area without pending ops (`<user>:__fullSync`).
- **Managed members leave nothing behind.** `setActiveUser`/`logout` discard the cached areas of a
  managed member (`evictUserCache`); pending ops stay in `__meta` and are sent on the next
  sync (`pushForeignQueues`).
- **Pin the user / bind pushes.** `syncNow()` pins the user (in-flight guard plus one
  follow-up run); `pushArea(area, user)` is bound to the user – never dump ops on the
  wrong user.
- **Family as records.** Members/settings/pantry are individual records (`_kind`).
  Writes produce **single ops** – never overwrite the whole `family` object, or the silent
  member loss returns (regression test: `test/sync.test.js`,
  “two admins each add a member”).
- **Migration is deterministic.** `read_store` migrates the old format into `{rev, records}` with
  identical `rev` assignment for reads and writes. When you change a record format, update the
  migration too.
- **`load_area` returns OBJECTS.** Internally `read_store` works with associative arrays; `load_area`
  converts the logical view back into `stdClass` objects via a JSON round trip. PHP consumers such as
  `ics.php` access them with object syntax (`$e->id`, `$u->type`) – do **not** change that to
  array access, or empty `.ics` files appear (regression from v3.0.0, fixed in v3.0.2).
- **Respect sealed/private.** `SEALED_AREAS` (reports) only via `addReport`;
  `PRIVATE_AREAS` (cycle) never into a foreign/admin export and never shown while managing.
  **Hardening since v3.12.0:** `store.areaAllowed(area)` (= `!(isManaging() && PRIVATE_AREAS.includes(area))`)
  is the central barrier. `get('cycle')` returns `[]` while managing, and the nav hides private modules
  (`app.js navVisible` → `areaAllowed`; the nav is rebuilt via the `catofit:nav` event when managing changes).
  The person themself (`!isManaging`) sees their cycle as usual. Tested in `test/storage.test.js`.
  **Since v3.20.0 on the server too:** `cycle`, `labs`, `supplements` only with the session of the person
  themself (see “Security model”); the client does not even request them without its own session.
  **Demo:** all members have complete master data (individual profile + settings); the female members
  have their own, private cycle data (`demoMemberProfile`, `data.cycle` per woman).
  These private demo data wait in the member's queue on this device and go to the
  server as soon as the member signs in here (the admin may not write them).
- **Sign-in lasts for the browser session (since v3.4.0; before that “no auto-login” since v3.2.0).** `login()` and
  `createFirstAdmin()` keep the identity in **`sessionStorage`** (`catofit:session`); `init()` restores
  it from there. The sign-in **survives reloads** (theme/profile/plan changes reload the page – they no
  longer sign you out), but **not** an app restart/closing → on a real start “always sign in again” still
  applies. The LEGACY key `catofit:identity` (persistent, before v3.2.0) is still discarded. Without an
  active user only `#/login` is reachable and the menus are off – logic DOM-free in
  `js/session-gate.js` (`gate()`/`menusVisible()`/`needsSetup()`, tested in `test/session-gate.test.js`).
  `logout()`/`resetApp()` flush pending ops (online) and clear `sessionStorage`; since v3.20.0 `logout()`
  also ends the server session and, with **“Shared device”** (`isSharedDevice`), clears all personal data
  from the browser storage (`wipePersonalData`; unsent ops stay). After a reload
  `syncNow` checks via `?action=session` whether the cookie is still valid.
- **Modules: on by default, can be switched off (since v3.4.1).** The uniform barrier is `settings().modules[k] !== false`
  (also for the cycle – no longer opt-in `=== true`). The navigation filters module-bound entries via
  `navVisible()` and rebuilds immediately on `catofit:nav` (sidebar + “More”). Module/metric toggles read
  the **fresh** `modules` state (no render snapshot), otherwise two toggles in a row overwrite each other
  (bug from before v3.4.1).
- **First-time setup instead of auto-creation (since v3.3.0).** With an **empty** family, `/login` (`login.js`)
  shows the first-time setup: `createFirstAdmin({name,pin})` bypasses the `isAdmin()` barrier (there is no
  admin yet) and signs in directly; `seedDemo(today)` fills in example data (`js/demo.js`, DOM-free + tested).
  `resetApp()` (admin) deletes the family + all users (server & local) and leads back to the first-time setup.
  Testing without a reinstall: in the settings (admin) use **“Reset app”** – or the isolated
  PHP server with an empty `data/` (see above), and the app lands in the setup wizard.
- **Environment namespace (since v3.5.0).** Several deployments on the SAME origin (for example PROD
  `/cat-o-fit/` and ACC `/cat-o-fit-acc/`) must NOT share client storage. `APP_NS`/`scopeKey`
  (`js/ui.js`) derive a prefix from the delivery path; **all** localStorage/sessionStorage keys
  go through it (family, session, user data, meta, feature caches). The service-worker cache is
  unique per path, `resetApp` only deletes its own environment, and `createFirstAdmin` first checks
  the server when online (no second admin). Otherwise “duplicate users” return (regression: `test/env-isolation.test.js`).
  `pinHash` deliberately stays WITHOUT a namespace (otherwise all PINs would become invalid).
- **Automatic health ingest (since v3.6.0).** `api/health-ingest.php` (`?action=health-ingest&user=&token=`)
  accepts small JSON payloads from “Health Auto Export” and writes SERVER-SIDE via `apply_ops`:
  health (one entry/day, **merged field by field** – the user's fields mood/energy/notes stay) and sessions
  (workouts, **deduplicated by `hk-<UUID>`**, plus a skip against matching manual sessions),
  `source: 'apple-health'`. Auth: behind `.htpasswd` **plus** a per-user token (`profile.healthToken`,
  created in the health import view). The PURE mapping logic lives in `api/health-map.php` (`hi_parse`,
  without DB/network – format **JSON v2**) and is tested automatically: **`php tools/test-health-ingest.php`**
  (names incl. `weight_&_body_mass`, sleep plausibility limit > 24 h, mi→km, `duration` in seconds,
  v1/v2 energy/HR, `ignoredMetrics`). `health-ingest.php` only adds auth + merge/dedup + writing.
  The metric mapping is tolerant (exact + heuristic) towards app versions; unknown things come back as
  `ignoredMetrics`, whole data types that are not read as `ignoredFields` (since 4.5). No client sync rework – the client pulls.
  **Cycle (since 4.5):** three formats give bleeding days (`flowDays`: `cycleTracking[]` or `metrics[]` named exactly
  menstrual flow, Health Connect, `menstrualFlow` of the daily format); `hi_flow_runs` makes stretches of them and
  `hi_cycle_record` decides, under the lock of `apply_ops` (guard), whether a stored period grows, a new one starts or
  nothing changes; an imported record keeps its bleeding days (`days`), so the order in which they arrive does not matter. Names of other reproductive data never reach the answer (`hi_is_private`). `HI_CYCLE_MIN_DAYS` and
  `cyclecalc.MIN_PERIOD_GAP` are one rule (tested in `test/cycle-import.test.js`). The “Recently imported (automatic)” overview in the
  health import view is tested in `test/views.test.js`. Guide: [Apple Health](usage/apple-health.md).
- **Load control & fixed appointments (since v3.7.0).** Training load rests on the sRPE method
  (`load.js sessionLoad` = minutes × RPE; RPE clamped to 1–10, duration recorded → distance per sport →
  `plannedDurationMin` → 30 min, cap 24 h). ALL load figures live in `js/load.js` (one
  source): **load ratio** (ACWR, uncoupled: last 7 days against days 8–28; level `aufbau` (build-up) below 28 days of
  history), **fitness/fatigue/form** (CTL/ATL/TSB as Banister EWMA, τ 42/7; `formState` relative to the
  CTL, rated only from `FORM_MIN_DAYS` = 90 days) and **monotony/strain** (Foster; RPE ≤ 3 does not count,
  a hint only for a week ≥ 1.1 × one's own weekly load). Texts make no injury or protection promises.
  `fitness.loadBalance` (statistics traffic light) builds on `acwr()`. The dashboard card “Load & form”
  (`dashboard.js loadFormCard`) uses `charts.js multiLineChart`; tested in `test/load.test.js` and
  `test/train-assumptions.test.js`. — **Fixed appointments** (`js/commitments.js`):
  Football is NOT wired into the `DEFAULT_WEEK_TEMPLATE` but lives in `plan.commitments`. Since the
  plan overhaul there are **no default appointments** any more: new plans start with `commitments: []`, the
  setup asks about them. The generator (`plangen.js buildWeekUnits`) plans **around** the commitments –
  key sessions move aside, easy ones drop out; games with a date range (`commitmentDates`).
  Quality and long run are never placed directly next to a hard fixed appointment (also the Sunday before/Monday
  after, and appointments of other plans): they move to a calm day, otherwise “Easy with strides”
  (`downgradedFrom: 'quality'`). **Beside club training (since 4.5, `PLAN_GEN` 6):** in a build or peak week without a
  match, deload or side race, `placeBesideClub` looks for a calm day once more with the long run on another calm day, then
  for a day next to exactly one training – there goes `clubTempoUnit` (`besideClub: true`), as long as the easy run it
  replaces, so the week keeps its kilometres. Strength goes on the training days (`withClub: true`) unless
  `plan.strengthOnClubDays` is `false` (missing = on). `planflow.plannedWithClub(unit, units)` tells the week check, the
  “spread out” suggestion and the coach's hint after football that the plan stacked them on purpose – only while the session
  still sits where the plan put it, and only for the pair with the training: beside any other session it counts as ever.
  The volume did not change, so a plan of generation 5 still takes single appointments week by week (`PLAN_GEN_VOLUME`). Two sessions now share a day: `mergeFromDate` keeps the training when strength is
  done, and the other way round (`dayTaken`). `outsideKeys` holds the demanding runs of the week before as really planned
  (`opts._weekKeys`): with training on Wednesday and Friday a tempo run used to follow the long run of Sunday.
  Tested in `test/plangen-club.test.js`.
  If `plan.commitments` is missing (plans from before v3.7.0), `plangen.planCommitments` reads Mon/Wed
  football with stable IDs (`c-legacy-mo/-mi`) – ONLY for running templates (`isRunTemplate`). The same appointment in two plans appears
  once (`coveredFixed`). Recalculation always starts from today only (`planflow.mergeFromDate`).
  Tested in `test/commitments.test.js` and `test/plangen.test.js`.
  **Single appointments (since 4.4):** a commitment with `date` (and `time`) stands for that one day
  (`commitments.isSingle`); weekly ones never carry the fields. Its session belongs to it: moving, editing or deleting
  the session changes the commitment too (`unit-actions.js`). `appointments.js` builds the plan with the commitments
  before and after and takes over only the weeks that differ – recalculating from today would start the volume anew;
  in the calendar it asks first (`offerAdjustment`). PLAN-D: a weekly commitment written out as single appointments
  gives the same plan. Tested in `test/appointments.test.js`.
  **What does not fit (since 4.4):** `plangen.planShortfall` reads from the planned sessions of the coming full weeks
  where commitments leave fewer runs, no long run, no tempo run (`easedFor: 'commitment'` on the easy run in its place; not in deload weeks)
  or less strength than chosen, and only reports what the week itself proves (a session the person deleted is no conflict); `plans.js shortfallLines` shows it with the key facts. PLAN-L and
  PLAN-F check every combination of weekdays (1,528 weeks) in both directions.
- **Plan generator (`plangen.js`, pure).** Volume by level (beginner/intermediate/advanced) and
  running days (3–6): starting point from `trainingHistory` (also downwards), +8/10/12 % per week over the
  last full week, every 4th week 85 %, taper 70/50 % (an extra 85 % from about 21 weeks on). The taper
  phase is 12 % of the plan, but never longer than the three weeks in which the volume falls (`limitTaper`,
  since 4.4; `updatePlanFromToday` shortens the stored phases of older plans; `planOutdated` names the reasons to
  offer it). Long
  run: share of 33 % (5/10 km), 38 % (half marathon), 40 % (marathon) of the actual weekly total, time cap 150/180
  min, in the taper ≤ 75/55 % of the peak. No easy run is longer than the long run (since 4.4): the longest
  one hands kilometres over until both are level – that alone may lift the long run above its share (to 41 % or so
  with three run days), its distance cap and the taper limits, never above the time cap; the week's total stays
  (`allocateWith`, checked over 7,344 plans). The time cap holds for the easy runs too (`enduranceMax`): only there,
  for slow runners with a high volume, a week ends below its target. Race week by days to the race (−1 shakeout – also inserted
  when the template has no run that day –, −2 rest, −3…−6 activation/short), race session on any
  weekday. Since 4.2 the rules hold for the **sessions**, not only the targets (`buildWeekUnits`): the
  quality session is shaped first (≤ 40 % of the week, never longer than the long run; else compact
  warm-up/cool-down, else easy with strides), the easy runs fill the week to its target, a week rises
  at most by the step over the last full week *as actually planned* (`lastFullKm`, memoised per call in
  `opts._weekKm`, so a week built alone equals that week of the whole plan), extra and recovery runs
  turn into walks only as far as needed. A standard marathon plan reaches the volume behind the race
  prediction (`suggestions.js PREDICTION_VOLUME`). Triathlon/Hyrox with their own frameworks (rest days,
  formats, station progression). **Side races (since 4.2)** from `plan.sideRaces` (B/C, run plans, ≤ 25 km,
  not in the taper): B = shakeout −1, −2 free, above 10 km −3 short (via `dtr` → `nearRaceUnit`), recovery
  1/2/3 days by distance; C = day before easy, 1 (above 10 km 2) easy days, replaces the week's quality
  role; a race ≥ 70 % of the long run replaces it; commitments on race day drop out; the weeks touched are
  skipped in `lastFullKm` but count as steps (`gap`), so the plan does not stay a step behind. Plans without
  side races are unchanged by this (checked against the previous generator over 1,440 plans). Tested in
  `test/plangen.test.js` and over a matrix of 624 plans in `test/plangen-invariants.test.js`
  (`PLAN_INVARIANTS_ALL=1` lists every violation; PLAN-B adds side races in week 2, the first deload week
  and the last build weeks, B/C × 5/10/21 km), the store side in `test/sideraces.test.js`, workout
  phases in `test/workout-engine.test.js`.
- **Weather per session (since 4.2, `js/heat.js`).** Sessions may carry `indoor: true` (FIT sub-sport 1,
  Health Auto Export v2 `isIndoor`/`location: "Indoor"`, export.xml `HKIndoorWorkout`, the log form) and
  `tempC`, the air temperature during the session (Health Auto Export `temperature` in degF/degC,
  export.xml `HKWeatherTemperature`, the log form) – only when known (`sessionWeather`; PHP `hi_weather`).
  `estimateVdot` divides a run's time by 1 + `sessionHeatPct` / 100 (the hint's rule, ≤ 8 %), never
  indoors; sessions without the fields are estimated exactly as before. No daily high is ever stored as
  a session's temperature.
- **Performance test (since 4.2, `js/perftest.js`).** Flat profile fields with a date each:
  `thresholdPaceSecPerKm`/`thresholdPaceDate`, `ftpW`/`ftpDate`, `cssSecPer100m`/`cssDate`. Every form
  estimate gets its inputs from `vdot.formOptions(profile)` (heart rate zones + the dated threshold pace;
  `test/perftest.test.js` fails if a caller of `estimateVdot`/`predictRace` builds its own). The test counts
  as one hard performance on its date (`vdotFromThresholdPace` inverts the app's own threshold range, so the
  card shows the tested pace again) and drops out after `FORM_WINDOW` days; undated values (demo profiles
  before 4.2) never count. FTP and CSS are applied when shown (`perftest.powerForZone` for bike sessions by
  their zone, CSS on swim sessions), never baked into plan texts.
- **Smoothed form estimate (`vdot.js estimateVdot`, since v3.10.0).** The “current form” is NO longer
  a single run (sensitive to outliers) but robustly smoothed: (1) **weekly best** per calendar week (the person's week start, `ui.weekStart`; since 4.2 – before, 7-day blocks back from today)
  (filters easy runs, dampens intra-week outliers), (2) **outlier capping** of the weekly values to
  median ± 3·MAD, (3) **recency-weighted mean** (exponential, half-life 2 weeks – the same EWMA idea
  as CTL/ATL). Fallback to the best single run with < 3 weeks of history (that run is the basis; smoothed, the basis is the best run of the latest week). Since
  the plan overhaul only **hard runs** count (race/tempo/interval, RPE ≥ 7, average HR from zone 4);
  easy runs are a lower bound or, when there are no hard runs, a flagged estimate
  (`onlyEasy`). Return value `{ vdot, basis, weeks, onlyEasy, hardCount }`. `applyFormPaces` writes the
  form paces into `profile.paceZones`, `plan.paces` and the open future running sessions – via the
  zone key `paceKey` (`planflow.repaceUnits`), not via the HR zone. Race paces come from the
  equivalent time (`racePaceFromVdot`). Tested in `test/vdot.test.js`, `test/sollist.test.js`,
  `test/train-assumptions.test.js`.
- **Exercise library: regions, usage counter & session suggestions (since v3.11.0).** `js/exercises.js`
  stays DOM-free: besides `category` there is a **body-region filter** (`EX_REGIONS` + `exerciseRegions(id)`
  from `REGION_BY_ID`), `suggestedExercisesFor(type)` (strength → strength/core, mobility/recovery → mobility)
  and `sortByUsage(list, usage)`. The **usage counter** lives per user in `profile.settings.exerciseUsage`
  (`storage.exerciseUsage`/`bumpExerciseUsage`) – raised by “Done (+1)” in the catalogue OR automatically when
  a session is completed, for its `unit.exerciseIds` (`session.js logWorkout`). `renderPlanned` shows the
  suggestions sorted by usage for strength/mobility sessions (the toggle writes `unit.exerciseIds`);
  since v3.14.0 they are also reachable in the full-screen **workout** (`workout-mode.js renderWorkoutExercises`).
  Since v3.22.0, sessions list first the exercises named in the title/description (`exercisesInText`:
  name + `ALIASES`, only at the start of a word – a “jump squat” is not a “squat”; `exercisesForUnit`
  returns `{ named, suggested, all }`). `test/exercises.test.js` enforces `caution` and `progression`
  (from `DETAIL_BY_ID`). 120 exercises, of which 8 prevention exercises as a football suggestion (`PREVENTION_IDS`).
- **Exercises in motion.** Every exercise has a movement in `js/exercise-motions.js` (`MOTIONS`, key =
  exercise ID; `test/exercise-motions.test.js` enforces the mapping in both directions). A movement is plain
  data: a few postures (`keys`) in the words of `js/posture.js` – where feet and hands stand, how far a joint
  bends, where the weight is –, the start posture, the phases of one repetition (`seq`: posture, duration in
  seconds, label, cue ≤ 44 characters, breathing; `via` for postures passed on the way, `air` for a jump),
  optionally a way in (`intro`), sides (`alternate`/`each`), equipment (`gear`) and the `muscles` that glow.
  Exactly one of `reps` or `holdS` (hold exercise – which implies `exercise.hold`). Every pass ends in the
  start posture.
  - **No fixed joint angles from a picture.** `posture.js` solves a posture on the skeleton of the model that
    shows it (`skeleton.js`: 62 joints; knees and elbows are hinges, the forearm turns about its length, the back
    shares a bend over four segments). The same words therefore give a correct posture for every body.
    `movement.js` moves between the postures: soft starts and stops without corners in the speed, planted feet and
    hands stay where they are, in a jump gravity does the rest.
  - **Three checks for a new or changed movement:** `node tools/motion-audit.mjs [id,id…]` measures every frame on
    both bodies (joint ranges, sinking into the floor, slipping contacts, balance, jerks) – `test/movement.test.js`
    runs the same measurement; `node tools/motion-sheet.mjs --only=<id>` draws the repetition in even steps
    (`.playwright-mcp/motion-sheet/`); and then look at it moving, in the app.
  - **Still pictures** of the tiles: `node tools/render-exercise-art.mjs` renders those whose movement changed
    (`--all` after a change to figure, light or camera). `test/exercise-art.test.js` fails when a movement changed
    and its pictures did not. Both tools need `PLAYWRIGHT_MODULE`, like the render script for the screenshots.
  - `js/motion-player.js` drives the preview and “Follow along” (`buildPlan`/`stateAt`: way in, repetitions or
    time, side changes, pauses; sound via WebAudio, wake lock). `js/motion-stage.js` shows it and lets the viewer
    turn it. Without WebGL 2 the still picture stays; with reduced motion it stays until it is tapped.
- **Follow along non-stop (since v3.23.0).** `js/show-program.js` (pure): `dosesFromText` reads amounts,
  rounds and round rest from the session description (`unit.description`; the text piece per exercise up to “·”
  or the end of the sentence, “A & B 8×/side” splits the amount), `programForUnit`/`programForWorkout` build the
  programme, `buildShow` the timeline (ready · work · switch · rest · roundRest). `beatPlan` puts
  every movement phase on half beats (fast ones on quarter beats) and every repetition on whole beats
  in the tempo range of the style; pauses last whole bars. `js/workout-show.js` is the full-screen view.
  The session plays on the **stage** (WebGL 2, no library): `js/stage-flow.js` decides what the body does at a
  time – the exercise, or the way from one to the next over postures everybody goes through (standing up,
  kneeling, sitting down …) –, `js/stage-show.js` directs camera, light, cat and confetti, `js/stage-gl.js` draws.
  Nothing there may use constants of one body: the models differ (`rig` holds the measures). A model is a folder
  with `trainer.json` (skeleton, meshes), `trainer.bin` (vertex data, skin weights, the face shapes `blink` and
  `smile`) and textures; `js/trainers.js` lists who can lead (a model, or a colour variant of one). After a new
  export run `node tools/stamp-trainers.mjs`: the description names the checksum of the other files, and the app asks
  for them with it, so a browser never combines them with stored files of an earlier figure. Without
  WebGL 2 the session shows the still pictures; with reduced motion the camera stands still, and light, trails
  and confetti stay away – only the exercise moves.
  **Rules from the iPad test:** the clock is always the screen clock (the audio clock stands still on iOS at
  every interruption – the picture froze). The music plays pre-computed loops
  (`music.js renderLoop`, four bars, tail mixed in at the front) and locks in per section with the correct phase;
  a watchdog wakes the AudioContext every 0.5 s (`wakeAudio`) and pulls the beat back in (> 80 ms
  offset). Announcements only in pauses – speech output interrupts the music on iOS; announcements stay
  referenced, and after `cancel()` `speak()` waits briefly (otherwise Safari swallows them). No full screen
  (Safari puts its own close cross over the stage). Sounds are placed on the audio clock shortly before
  their time, to compensate for the output delay. `js/audio.js` unlocks sound and
  speech output in the user gesture and registers the audio session as playback
  (`navigator.audioSession`, otherwise a silent `assets/audio/silence.wav`) – otherwise Web Audio stays
  silent on iPhone/iPad in silent mode. Ready-made workouts are in
  `js/workouts.js` (catalogue with `cat` for the filters). Announcements come from voice clips
  (`js/voice.js`: `voiceTexts` lists them all, `assets/voice/<lang>/<key>.m4a` for every language in
  `VOICE_LANGUAGES`), played through the audio clock – speechSynthesis only as a fallback, because on iOS
  it stays silent next to Web Audio. New exercise or new text → regenerate the clips of every language:
  `node --import ./test-setup.js tools/voice-texts.mjs <lang>` and `tools/voice-clips.py` (Piper, one voice
  per language; models, licences and instructions at the top of the file and in CREDITS.md); a test checks
  that a file exists for every clip in every language. Names a voice cannot read get a respelling in
  `voice.js` (`SAY` per language, only where needed). Listening tests with levels: `node tools/music-preview.mjs` (Playwright as above).
- **Rolling planning, triage & dual goal (since v3.8.0).** Pure modules, all based on `today`
  and covered by node:test: `js/rolling.js` (rest-day detection from ACWR/hard days/form; only
  open, NON-fixed demanding sessions are eased; transparency log `plan.adaptLog` with an
  undo snapshot – the central apply/undo core `applyAdapt`/`undoAdapt` lives in
  `js/adapt.js` since v3.14.0, so `cycle.js` logs too), `js/triage.js` (week collisions
  + priority order fixed appointments → key sessions → strength → volume → recovery; `destackSuggestion` untangles
  two-goal stacks), `js/whatif.js`
  (before/after of the weekly load when adding/moving – in the move dialog & unit creator),
  `js/dualgoal.js` (phase-dependent emphasis performance↔weight loss + capped deficit recommendation +
  an honest stimulus check against “rest-day cosmetics”). The goal cockpit (`dashboard.js goalCockpitCard`)
  couples the race forecast, weight goal, phase and nutrition. Important: the load signals react only
  to DEVIATIONS from the plan (`rolling.restDaySuggestion`: actual load of the last 7 days > 1.15 × planned from
  `whatif.unitLoad`, or ≥ 3 hard days with at least one unplanned – `hardStreakInfo`); the form only
  with a settled fitness curve. The target is only one hard session within the next 2 days (horizon 2) –
  if easy days come before it, nothing is cancelled. `footballFollowupEase` counts only football actually played. Fixed
  appointments are taboo for all automations (also `weekDeloadCandidates`).
- **The one daily recommendation (`js/coach.js`).** `coachDecision` collects all candidates and picks
  exactly one by a fixed priority (`primary`); the rest goes into `suppressed` (reason via `coachWhy`).
  ONE RPE window (`planflow.rpeProgression`, 21 days, ≥ 4 sessions); `adaptive.recentLoadFeedback` no
  longer exists – only `load.js` passes a load verdict. After illness/injury (`returnPhase`,
  14 days): return to training, no catching up, no volume compensation, no increase. Tested in
  `test/coach.test.js`.
- **One number everywhere.** Plan adherence only via `fitness.adherence` (today only counts once it is done,
  health absences and protected cycle days neutral; monthly report with `to = min(month end, today)`),
  running km only via `fitness.runKm`, streaks as a weekly streak (`badges.weekStreak`, ≥ 3 training days,
  illness weeks pause), momentum with an illness pause and at most 5 days per week. The
  team dashboard counts only training badges (`TRAINING_BADGE_CATS`) and works without other
  people's cycle data. Tested in `test/consistency.test.js`.
- **Usability conventions (since v3.20.0).** Menu and active highlight only via `nav.js` (`TAB_ITEMS`,
  `MORE_GROUPS`, `navMatches`, `navVisible`); account displays only via `accountBlock()` – always the
  **signed-in** person (`identityMember`), never the managed member. After saving use
  `refreshView()`/`goOrRefresh()` instead of `location.reload()` (the test `test/refresh.test.js` allows reload
  in only four places). Button groups via `field()` (named group), switches via `segmented()`
  (radio group), RPE/feeling/duration via `rpeScale`/`feelingPicker`/`durationFields`, files via
  `saveFile()`. Text in accent and status colours only via `--accent-text`/`--*-text` (test
  `test/contrast.test.js`); charts are coloured via CSS classes. New modules without static cycles
  (test `test/import-graph.test.js`). Also tested in `test/nav.test.js`, `test/a11y.test.js`,
  `test/boot-check.test.js`.
- **Shared helpers instead of copies (since v3.21.1).** Numbers with the language's decimal separator via `fmtNum(n, digits)` or
  `fmtDec(alreadyRounded)`, member colours via `safeAccent`/`colorTint`, redrawing a view
  via `rerenderView(render)` – all available from `ui.js`. Between a number and its unit, `el()` itself inserts a
  non-breaking space when displaying (`keepUnits`); stored values, CSV and calendar keep a
  normal space. Tests on displayed text therefore expect ` ` between number and unit.
  A guard (`test/shared-helpers.test.js`) prevents copies from coming back.
- **Adaptive extensions (since v3.14.0), all logged & undoable via `adapt.js`:**
  (1) **Cycle** – when a period start is entered for today/tomorrow, `cycle.js askAboutFirstDay`
  asks how the person feels; only on “Take it easier” does `applyCycleEasing` soften the sessions on day 1
  (`cycleSoftenTargets` + `cycleEaseVariant`, type-aware via `rolling.js gentleVariant`). Phase tips
  neutral (`phaseTip`), setting `cycleHormonal` (phase `neutral` except on bleeding days, no
  missed-period question), no phases/forecast beyond `PREDICTION_MAX_AGE_DAYS`.
  (2) **Two goals** – `restDayApply` takes back the WHOLE day across plans (`planflow.js dayLoadUnits`);
  `triage.js destackSuggestion` + `findMakeupDay` offer moving a session to a free day.
  (3) **Football** – `cross_football` carries an **intensity** (light/normal/intense, `commitments.js`),
  counts as hard from “normal” (`planflow.isHard`, `rolling.dayIsHard`), flows into the load via `fitness.footballRpe`/
  `sessionLoad`, and `rolling.footballFollowupEase` suggests the easy following day.
  (4) **Volume (since 4.2)** – `autovolume.js autoVolumeDecision` shortens the remaining easy runs
  (`easy`/`long`/`recovery`/`run`) of the current plan week by 10–15 % when the load ratio is above
  1.3 or the form is `ermuedet` – both only over the plan: the person's ACWR > 115 % of the plan's own
  (`plannedRatio` over the same windows, runs at `ownMinPerKm`, from plan day 27 on), so steady extras
  cancel out; `test/autovolume-sim.test.js` walks whole plans followed as planned – also with every
  session rated a notch harder, a daily walk and unplanned football – and expects no cut, and a sudden
  +40 % week to be noticed –, the RPE trend is `ease`, or more than 30 % of last plan week's running
  km were missed (`lastWeekShare`, only once every run of that week is settled – an import that
  arrives on Monday must not look like a miss); never in week 1, deload/taper/race weeks, never fixed, race or own sessions, once
  per plan week (`plan.autoVolume.week`, kept after an undo). Only downwards – increases stay the
  coach's `boost` suggestion. `weekDeloadCandidates` skips `autoVolume` sessions. Setting
  `autoVolume` (default on, Settings → Training).
- **Teams (since v3.9.0).** Teams are additional `_kind:'team'` records in `family.json`
  (`{id, name, emoji, color, memberIds}`) – ALONGSIDE members/`__settings`/`__pantry`; they sync
  along record-agnostically (no sync rework). A member can be in SEVERAL teams (multiple membership:
  overlapping `memberIds`), some in none. Store API (admin only): `teams`/`teamsOf`/`teamMembers`/
  `addTeam`/`updateTeam`/`removeTeam`/`setMemberTeams` (assignment & team change). `removeMember` cleans up
  team memberships (no “ghosts”), `saveFamily` sets/clears teams on the authoritative reset.
  The aggregation stays team-AGNOSTIC: `teamstats.js` simply gets a filtered member list
  (`filterTeamMembers`/`teamlessMembers`); the `#/family` dashboard switches at the top between All / a team / No
  team, management happens in `#/familie-verwalten`. `MAX_MEMBERS = 32`. Tested: `test/teams.test.js`;
  demo: 11 people (one of them 12 years old – child and youth profile), 3 teams, one member in 2 of them, one in none (`seedDemo` resolves `team.memberNames` → IDs,
  `__self__` = admin).

## Security model (since v3.20.0: server session for private data)

The app runs on a **trusted home network**. Since v3.20.0 there is a lean
**server session after a PIN check** (`api/auth.php`) – deliberately only where it is needed, so that
existing devices, the health intake and `.ics` links keep working:

- **PIN check on the server:** `?action=login` checks SHA-256 (`catofit:<id>:<pin>`, identical to
  `js/sha256.js`) and the old djb2 format, limits failed attempts (5 in 15 min per member, then
  `429`) and sets the cookie `catofit_sid` (HttpOnly, SameSite=Strict, path = API directory,
  hence separate for several installations on the same origin). Sessions are stored as
  `data/auth/sessions/<sha256(token)>.json` and expire after 30 days without use.
  **PIN hashes do not leave the server:** family responses carry `hasPin` plus the
  placeholder `pinHash: "server"`, on which older app versions fail (instead of opening a profile without a
  PIN). The client never stores a PIN hash (`localFamilyRecord` cleans up old
  caches at start).
- **Offline sign-in:** after a successful server sign-in the client remembers a
  check value with its own device salt (`pinLocal`). Without the server, signing in works only with it – so
  only on devices where the person has already signed in online. Until the server sign-in is
  caught up, the PIN stays in working memory (`pendingServerPin`, `catchUpServerLogin`).
  Rationale: the first sign-in needs the server anyway (the app shell comes from there);
  after that, training should be able to continue offline.
- **Private areas** (`cycle`, `labs`, `supplements`): read and write only with the session
  of the same person (`401`/`403`). The client only synchronises them when `privateAllowed(user)`
  holds; otherwise ops stay in the queue. If the server loses the session, the app asks for the PIN via
  `catofit:session-required` (`reauth`) without signing out. The same applies if the
  server knows no session of this person at all at the first reconciliation after a reload (update from
  v3.19.0, 30 days idle) – once per page load (`sessionAsked`), “Later” is respected.
- **Admin actions:** `delete-user` and family ops that create members, change roles,
  delete members or replace the family need an admin session (`family_guard`).
  Exception: the first-time setup (no admin person yet). Rejected ops come back as `rejected`;
  the client discards its version and fetches the server state (`catofit:ops-rejected`).
  The server accepts PIN hashes only from an admin session; `set-pin` changes one's own PIN
  only with the previous one.
- **All other areas** stay in the previous trust model (any device on the network can
  read and write them). For operation outside the home network, a sign-in in front is mandatory
  (README; optionally `CATOFIT_BASIC_AUTH` in the Docker image).
- **Protection against foreign sites (CSRF):** writing actions only with `Content-Type:
  application/json` (forms on foreign sites cannot send that, `fetch` would need a
  CORS preflight, which the server does not answer) and not with `Sec-Fetch-Site: cross-site`
  or `same-site`. The multipart upload `health-import` requires a session (SameSite cookie).
- **Further layers:** optional host list `CATOFIT_ALLOWED_HOSTS` (DNS rebinding),
  security headers and CSP (`.htaccess`, additionally a `<meta>` tag in `index.html`; hence no
  inline script – see `js/boot-check.js`), blocks for `tools/`, `test/`, `docs/` and
  repo files, ZIP limits in the health import, `LIBXML_NONET` + entity loader off.
- **Backend validation:** `userId` whitelist (`^[A-Za-z0-9_-]{1,64}$`), area whitelist,
  `scope ∈ {user, family}`, atomic writes (`flock`, temp→`rename`), `Cache-Control:
  no-store`. No path traversal via `area`/`user`.
- **PIN rules:** admin PIN mandatory in the first-time setup; new PINs 4–8 digits and not
  `0000` (`pinProblem` in the client, `valid_new_pin` on the server). New members start with `0000`
  and see a hint on “Today” until they set their own. The hash stays **identical in every
  context** (plain SHA-256, do not tie it to `crypto.subtle` – otherwise there is a risk of lock-out
  between http and https).
- **No XSS entry point through free text:** user texts (names, notes, titles, values) are set via
  `el({ text })` → `textContent`; `el({ html })` is reserved exclusively for internal, fixed
  SVG/markup snippets. Accent and member colours only as hex (`safeAccent`).
  Secured by `test/xss-sweep.test.js` (prepared text in all fields, all views).

## Translations (i18n, since v4.0.0)

Development is in English: code, comments, test names, commit messages and these developer docs.
The app itself speaks seven languages (`de`, `en`, `fr`, `es`, `it`, `pt-BR`, `nl`), chosen per person.

- **Catalogs:** `locales/<lang>/<area>.json`, nested keys, placeholders `{name}`, plurals
  `key.one` / `key.other` (plus the `Intl.PluralRules` forms a language needs). English is the
  source; lookup goes active language → English → key. The language list is
  `locales/languages.json` (code → endonym): a new language is a folder plus one entry there.
  Areas: `ui` (everything on screen), `help`, `exercises`, `recipes` and `server` (the text the PHP
  backend writes into calendar files and import titles, read by `api/i18n.php`; error messages stay
  English with a stable `code` that the app translates as `server.<code>` in `ui.json`).
- **Code:** `t('section.key', params)`, `tp('section.key', count)`, `tList(…)` from `js/i18n.js`.
  `ui` is loaded at start; bigger areas (`LAZY_AREAS` in `js/i18n.js`: `help`, `exercises`, `workouts`,
  `recipes`, `health`) via `loadArea()`, and their keys start with the area name. Text is set with
  `el({ text })` as before – a catalog string goes into `html` only if it is fixed markup without user data.
- **Formats:** `js/format.js` (re-exported by `ui.js`) – weekday/month names and date patterns from
  the catalog (`format.*`), separators from `Intl`. Never build dates or decimals by hand.
- **Units (v4.1):** storage is always metric. `js/units.js` holds the person's choice (applied by
  `js/unit-prefs.js` from the settings `distanceUnit`, `weightUnit`, `temperatureUnit`, `weekStart`,
  `labUnits`) and the conversions. Display goes through the unit-aware formatters (`fmtKm`, `fmtPace`,
  `fmtWeight`, `fmtHeight`, `fmtTemp`, `fmtElevation`); inputs convert back with `shownToKm`,
  `shownToPace`, `shownToKg` and `feetInchesToCm`. Catalog strings never name a unit – they take
  `{unit}`. Generated plan texts are stored metric and converted when shown (`localizeUnits`, also
  ranges "68–85 km" since 4.2); the calendar feed does the same on the server (`person_units()`,
  `server_localize_units()` in `api/i18n.php`). A pace typed per mile is stored to a tenth of a second
  per km (`paceFromInput`, since 4.2), so every whole second per mile comes back as typed; per km it
  stays whole seconds. Lab values stay canonical; `shownUnit()` and `toShown()` in `js/labs.js` give the
  conventional units. Reports are sealed with the units of the day they were written.
- **Which language:** `js/language.js` – the person's `settings.language`, else the instance default
  (`familySettings().language`, written at first setup), else German for instances set up before
  v4.0.0, else the browser. While an admin manages someone else, the admin's language stays.
- **Stored data stay as they are:** internal values (`erledigt`, categories …) are keys; only
  their display is translated. No data migration. Plan texts written before v4.0.0 stay German;
  `js/exercise-terms-de.js` (and the matching vocabularies in `energy.js`/`food.js`/`foodbase.js`) recognise them.
- **Tests run in German** (`test-setup.js`): the de catalog holds the texts shown before v4.0.0, so
  existing assertions guard against regressions; switch with `await setLocale('en')`.
  `test/i18n-catalog.test.js` checks keys, placeholders, plural forms, unknown and unused keys (for
  the `server` catalog against `api/*.php`), and keeps every module in `js/` free of German
  literals except a short allow-list (`GERMAN_ALLOWED`: the matching vocabularies for German plan
  texts, the German voice's phonetic help and the start-up diagnosis). It also fails when a module
  calls `t()` while it is being imported (the catalogs load later in the browser – look keys up inside
  a function) or hides `t` with a local variable. Every language in `languages.json` must be complete
  (`COMPLETE_LANGUAGES`); a language added later may start with fewer keys (it falls back to
  English) if you take it out of that list until its translation is done.
- **Translators:** `locales/GLOSSARY.md` (tone, address, fixed terms), `locales/REVIEW.md`.
- **Documentation:** the English pages live in `docs/usage`, `docs/operations` and `docs/knowledge`
  (map: `docs/README.md`); the German copies of these pages are under `docs/de/`. The developer
  docs (this guide, `ARCHITECTURE.md`, `API.md`) are English only. Screenshots are kept per
  language in `docs/assets/de/` and `docs/assets/en/`, with identical file names.

## Publishing a change (checklist)

1. Raise `js/version.js` **and** `package.json` `version` (SemVer).
2. Bump `VERSION` (cache name) in `service-worker.js`.
3. New frontend file? Add it to `SHELL_ASSETS` in `service-worker.js`.
4. New data area? Add it in `js/store-state.js` (`AREAS`/`ARRAY_AREAS`), `api/storage.php`
   (`user_areas`) and in `tools/loadtest.py`/`tools/loadtest_soak.py` (`USER_AREAS`).
5. Keep the tests green / extend them: `npm test` (JS) **and** the PHP tests `php tools/test-health-ingest.php`,
   `php tools/test-health-xml.php`, `php tools/test-storage.php`, `php tools/test-api.php`,
   `php tools/test-ics.php` and `php tools/test-router.php`.
6. Update `CHANGELOG.md` and, where needed, `docs/ROADMAP.md`, the pages under `docs/` (the English
   pages and their German copies under `docs/de/`) and the in-app help (structure in
   `js/helpcontent.js`, texts in `locales/<lang>/help.json`). New or changed UI texts go into the
   catalogs of every language (see “Translations” above).
7. Re-render the documentation images: `node tools/render-screenshots.mjs` (once
   `npm install --no-save playwright`). For each language the script starts a fresh instance with an
   empty `data/`, a fixed demo day and the persona “Alex”, and writes the images to
   `docs/assets/<lang>/` under identical names (`--lang en|de|all`, default all; individual images with
   `--only 05,16`, the promo images with `--only promo`: `docs/assets/promo/banner.png`, `banner.de.png`
   and `social-preview.png`). Buttons and fields are found through the catalogs, so a renamed label
   needs no change in the script. Texts that quote values from the images –
   “Current form” in `docs/usage/coach-and-load.md`, the ferritin example in
   `docs/usage/labs.md` (and their German copies under `docs/de/usage/`) – must be proofread afterwards.

## Project structure (short)

```
cat-o-fit/
  index.html              App shell (PWA, iOS meta)
  manifest.webmanifest    PWA manifest
  service-worker.js       Offline shell (network-first)
  js/
    app.js router.js      Bootstrap & hash routing
    storage.js api-client.js   Data layer & sync (storage.js is the door to the parts store-*.js)
    ui.js charts.js       UI building blocks
    i18n.js language.js format.js   Translations, language choice, number/date formats
    plangen.js program.js Plan generators (race / programme), pure
    plans.js              Plan setup, update and view
    load.js coach.js      Load (one source) and the one daily recommendation, pure
    fitness.js            Shared figures (plan adherence, running km, traffic light), pure
    …                     further view and logic modules
  api/                    PHP backend (persistence, sign-in, .ics, health intake and import, i18n.php)
  locales/                Translation catalogs (<lang>/<area>.json, languages.json, GLOSSARY.md, REVIEW.md)
  data/                   JSON data (protected by .htaccess)
  css/                    Stylesheets
  test/                   node:test (*.test.js)
  test-setup.js           Mini DOM + localStorage shim for the tests
  docs/                   Documentation by audience (map in docs/README.md; German copies in docs/de/), architecture, development
  tools/                  PHP tests, load test, demo seeds, render script, movement contact sheets, music listening tests, reset-pin.php
  deploy/                 Unraid template (unraid/) and CasaOS compose file (casaos/), not part of the image
```

## Deployment

**Synology Web Station** – short version, details under
[Installation](operations/installation.md#option-3-web-hosting-or-synology-web-station):

1. Install Web Station + PHP, copy the project to `/web/cat-o-fit`.
2. Give the web server user (`http`) write permission on `data/`.
3. Open it over HTTPS; `api/api.php?action=ping` must return `{"ok":true}`.

**Docker** (multi-arch: amd64 + arm64) – details under [Installation](operations/installation.md#option-1-docker):

```bash
docker compose up -d                          # pull the ready-made image; app on port 8080
docker compose build && docker compose up -d  # build it yourself
```

The container deliberately starts with an **empty instance** (first-time setup wizard);
developer seeds (`tools/seed/`) and runtime data do not go into the image (`.dockerignore`).
Optional: `CATOFIT_BASIC_AUTH=1` with `CATOFIT_AUTH_USER`/`CATOFIT_AUTH_PASSWORD` (sign-in in front of
the app; the entrypoint creates the Apache configuration), `CATOFIT_ALLOWED_HOSTS`, `TZ`
(time zone for PHP and the calendar files) and `CATOFIT_TZ` (the same only for the calendar files and the
day of Health Connect values, when `TZ` means something else on the host).

There is no build step – the files are served unchanged.

**Unraid and CasaOS templates** (`deploy/unraid/cat-o-fit.xml`, `deploy/casaos/docker-compose.yml`;
usage under [Installation](operations/installation.md#unraid)): they repeat the image name, the
container port, the data path and the environment variables of `docker-compose.yml` and
`docker/entrypoint.sh`. **When the image, the port, the data volume or an environment variable
changes, change both templates in the same commit** (and their descriptions); the Unraid template is
checked with `xmllint --noout`, the CasaOS file with `ruby -ryaml -e 'YAML.load_file(ARGV[0])'`. The
`deploy/` folder stays out of the image (`.dockerignore`).

**Food table** (since 4.5): `node tools/build-foods.mjs BLS_4_0_Daten_2025_DE.xlsx` writes `assets/foods/bls.json` from
the official download (https://blsdb.de/download, 14 MB, not in the repository). The tool only accepts the edition it was
written for (checksum) and checks columns, number of foods and energy values; a new edition needs a look at the names in
`EVERYDAY` and `ASIDE` (`js/foodbase.js`) as well. Never edit the file by hand – a test compares it with what the tool writes,
and CC BY 4.0 asks for the note about changes in its head. The service worker does not load it in advance (600 KB); after
an update it is fetched again for everybody who had used it.

**Public demo** (GitHub Pages, `.github/workflows/pages.yml`): `node tools/build-demo.mjs` copies the
app shell without `api/` and `data/` into `dist/demo` and marks `index.html` with `data-demo`. That
attribute alone switches the demo on (`js/demo-mode.js`; a URL parameter could not, so a real
instance can never be wiped by a link): every visit clears only this deployment's `catofit:<path>:`
keys, `js/demo-server.js` answers the API in memory – the same emulation the tests use as
`__fakeServer` – and the demo family with “Alex” (PIN 2468) is set up in the language of `?lang=`
or the browser. Server-only features (Open Food Facts, health import and ingest, calendar files, read
access) answer 501 with `code: demo` there (translated as `server.demo`); requests to the API over
`fetch` and `XMLHttpRequest` never leave the browser. The workflow builds the demo from the newest
release tag – when a release is published, or by hand – so it shows what is released, not the state
of `main`. Try it locally: `php -S 127.0.0.1:8090 -t dist/demo`. In the repository settings,
Pages must use “GitHub Actions” as its source.

**Project site** (since 4.2, same workflow): `node tools/build-site.mjs` builds the start page in
English (`/cat-o-fit/`) and German (`/cat-o-fit/de/`) from `tools/site/content.mjs`, the demo under
`/cat-o-fit/demo/`, a 404 page and a service worker at the old address that removes a worker an
earlier demo may have left there. Old demo links keep working: an address with a route (`#/…`, also
an installed demo app) continues in `demo/`, `?lang=de` opens the German start page. Every factual
statement carries a claim id that `tools/site/claims.md` backs; `node tools/build-site.mjs --check`
(also `test/site.test.js`) checks that, plus: nothing loaded from other servers, every link, anchor
and image exists, images have alternative text and their real size, one `h1` and both language
versions linked, no download or user figures, counts (exercises, people, languages, foods) taken from the
code, scripts that neither store nor send anything, and that “New in …” names the release of
`js/version.js`. At the top runs the 3D stage of the app itself, live: `tools/site/stage.js` takes its modules
and the figure from the demo next door; without WebGL 2, script or with reduced motion a still picture
stays. The films and pictures below come from `node tools/render-site-media.mjs` (the real app, operated
step by step and recorded picture by picture; needs Playwright and ffmpeg) and lie in `docs/assets/site/`;
render them again after a version bump. Because the workflow builds from the newest tag, the start page changes only with a
release – a manual run before the first tag that contains `tools/build-site.mjs` builds the plain
demo at the root, as before. Try it locally: `node tools/build-site.mjs && php -S 127.0.0.1:8090 -t dist/site`
(`dist/` stays out of the image and of deployments). Before every release, read what changed on the
start page against `tools/site/claims.md`.

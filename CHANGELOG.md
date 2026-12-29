# Changelog

All notable changes to Cat-O-Fit. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions follow [Semantic Versioning](https://semver.org/).

Cat-O-Fit was developed privately, in German, up to v3.23.x. This repository and its changelog start
with v4.0.0, the first public release. Copies of v3.23.x or earlier that were handed out stay under the
MIT licence they came with.

## [Unreleased]

## [4.5.0] – 2026-12-29

Room for tempo and strength beside club training, 7,140 foods that work without a network, blood sugar and blood lipids
among the lab values, and cycle data from Apple Health that arrive as they should. And the project has a new start page,
with the app's 3D stage running live and short films from the real app.

### Added

- **A short tempo run beside club training.** With two demanding training sessions a week a run plan had no tempo run at
  all: no calm day was left for it. In build and peak weeks without a match it now gets one next to one of the sessions –
  as long as the easy run it replaces, with 12 to 18 minutes at threshold in the middle, never between two training
  sessions, next to a match or next to the long run. The week keeps its kilometres; its load rises by a few per cent.
- **Strength on the days of club training.** Strength used to get days of its own, and beside two training sessions and a
  match that made up to eight demanding days in a row. It now shares the day with a demanding training session, never on a
  match day or the day before one. The week’s load stays the same, but the days in between are easier. If you prefer other
  days, choose so when you set up or recalculate the plan, or under “Fixed commitments”. In the calendar export such a
  session starts at 12:30, hours before a training in the evening.

- **The cycle from the current format of Health Auto Export.** Its data type “Cycle Tracking” was answered with “ok”, but
  nothing arrived. Only the bleeding itself is read; tests, contraception and everything else in that list is neither
  stored nor named in the server’s answer. The daily format for Shortcuts and own scripts has a field for it as well
  (`menstrualFlow`).
- **Nutrition values of 7,140 foods, offline.** While you type in “Log what you ate”, a list of matching foods appears; a
  tap takes one over with grams, and its kcal and protein are exact instead of estimated. Everyday words are understood
  (“egg”, “pasta”, “fries”), and rice, pasta, potatoes and pulses are offered cooked first. In your own meals the list
  completes the line you are writing. The values come from the German nutrient database (Bundeslebensmittelschlüssel 4.0,
  Max Rubner-Institut, CC BY 4.0) and ship with the app: nobody is asked, and once loaded the table works without a
  network. Its names are German and English; in the other five languages the estimate works as before.
- **Lab values for blood sugar and blood lipids:** HbA1c, glucose, total, LDL and HDL cholesterol and triglycerides, in
  mmol/l or mg/dl (HbA1c in mmol/mol or %). They carry the limits recommended by the European and German specialist societies
  and are named as such: most adults are above some of them. The app says on which side of the limit a value lies, without a
  sport target range, a projection or a rating of your personal risk, and advises to see a doctor only far outside. Your
  own lab’s range still comes first, and here one limit is enough (“LDL < 3.0”).
- **“Fasting?” is a question with three answers.** For blood sugar and triglycerides it stands right below the value,
  because the limit depends on it. A raised blood sugar without the answer is not rated, and trends only compare values
  drawn alike.
- **The answer of the health endpoint names data types it does not read** (`ignoredFields`) and says in numbers what became
  of the cycle entries – instead of nothing but zeros.

### Changed

- **The week check and the coach no longer object to what the plan put together on purpose.** Beside two training sessions
  the week check used to warn almost every week, and the coach kept suggesting to ease strength or the long run after
  football. It now leaves the long run alone when the plan already left a day after the training; after a match, or a
  training that was not in the plan, it speaks up as before. So does the week check about sessions you move yourself.
- The app offers to recalculate a running plan only where this changes something; nothing changes by itself. New single
  appointments still change only the weeks they affect, also in a plan from 4.4.

- **Rice, pasta, quinoa, couscous and semolina count as cooked in “Log what you ate”**, in all seven languages. “250 g
  rice” used to be read like an ingredient, so dry, and gave 880 kcal instead of 300. The form says so; add “raw” if you
  weighed it dry. In your own meals the ingredients still count as dry, unless a line says “cooked” – which had no effect
  before.
- The lab forms start with the unit you last used for a value. The ring above your lab values now says “in the right range”
  instead of “in sport target range”, because not every value has one.
- **“Estimate” asks Open Food Facts only for ingredients the app does not know itself.** Until now it sent every name and
  threw most answers away.

### Fixed

- **“0.5 l” written with a decimal comma counted ten times over.** “0,5 l milk” in “Log what you ate” was read as two
  foods, “0” and “5 l milk”, and gave 3,200 kcal instead of 320. Entries saved like that keep their value – delete and log
  them again if they matter to you.
- **Estimates of foods that only contain the letters of another one**, in German and English: “Kölsch” counted as oil
  (“öl”), “boiled” as “oil”, a curry sausage as a spice without calories. The value of the food table now applies.
- Long titles under “Recently eaten” wrap instead of running out of the sheet on small phones.
- **No tempo run right after the long run any more.** With training on Wednesday and Friday the long run goes on Sunday –
  and the full tempo run followed on Monday, every week. Such a plan now has the short tempo run on Tuesday; deload weeks
  have none, and weeks with a high volume get a few kilometres shorter.
- **A period that arrives day by day keeps growing.** From Apple Health and Health Connect it stayed at one day, and from
  six days on a second period start appeared four days after the first – the cycle looked too short, and too few days were
  protected. Entries you made yourself stay untouched, and a period deleted in the app no longer comes back with the next
  send. The cycle page offers to join entries that broke apart before, with “Undo”.
- **The usual length of a period** no longer counts the one that is still under way, and every recorded day of a longer
  period is protected.
- **Recalculating on a day with two sessions keeps the open one.** When one session of a day was done, a fixed commitment
  still to come on that day dropped out of the plan.
- The note “ideally straight after the easy run” only stands on strength sessions of days that have an easy run.

### Documentation

- **A new start page** (https://bingerminger.github.io/cat-o-fit/), in English and German: at the top the 3D stage of the
  app runs live, below it short films from the real app answer everyday questions, a table says what leaves your home,
  and three ways to install stand side by side. It stores nothing and loads nothing from other servers.

### Known limits

- The cycle import from Health Auto Export follows its published format; an export from every version of that app has not
  been tried. If nothing arrives, the server's answer now says in numbers what became of the entries.

## [4.4.0] – 2026-12-27

Matches with a date of their own in the run plan, routes that go out as GPX, and calendars that also arrive behind a
sign-in. The plan now says openly what fixed commitments cost it, and long marathon plans keep strength and tempo until
the volume really falls.

### Added

- **Single appointments in the run plan.** Matches rarely keep one weekday: under “Fixed commitments” you can now enter
  matches and training sessions with a date and a time, next to the weekly ones. The plan arranges itself around them like
  around the weekly commitments, and only the weeks they affect are planned again. When you move or delete such an
  appointment in the calendar, the app asks whether the plan should adapt – with “Undo”. The time shows in the plan, in
  the calendar, on “Today”, in the shared plan and in the calendar export. The day after a match does not get the longest
  easy run of the week, unless the other days lie next to the long run or before a match.
- **The plan says what does not fit into the week, and why.** If fixed commitments leave fewer days than you chose runs
  or strength sessions, no day for the long run or no calm day for a tempo run, the key facts of the plan name it with the
  reason and the number of weeks concerned – instead of quietly planning less.
- **Subscribed calendars work behind the sign-in of the Docker image.** Google and Outlook cannot enter a user name and
  password, so with `CATOFIT_BASIC_AUTH` they never got to the plan. A calendar link with its personal key now gets
  through – fetching the calendar only, everything else still needs the sign-in. The installation guide says which
  exception your own reverse proxy needs.
- **Save a route as GPX.** The evaluation of a session imported from a file can save its route for other programs: the
  simplified line the app keeps, with elevation and estimated times that follow your splits. The file and the app both say
  that it is not the full recording, and the app names how much shorter the line is. For the times the import now also
  stores when you started, together with the route; sessions imported earlier give a file without times.
- **Renew subscription links.** “Export to calendar” can now replace your calendar key: every link you have passed on
  stops working, and you set up your own subscription once more with the new one.

### Changed

- **Long race plans (30 weeks and more) keep strength and full tempo sessions until the volume really falls.** The
  taper phase was a fixed share of the plan: in a 48-week plan it took six weeks, while the volume only falls in the
  last three. It now never lasts longer than those three weeks. Shorter plans keep their phases.
- **The long run is the longest run of the week again.** In plans for 5 and 10 km with three run days an easy run was
  longer than the long run in about nine weeks out of ten (22 and 15 km, for example), in half marathon plans in some
  weeks. The easy run now hands kilometres over until both are about the same length. The week's total stays the same, and
  its longest run gets shorter. Marathon plans hardly change. The time cap of the long run (about 2:30 h for beginners,
  otherwise 3 h) now holds for easy runs too: slow runners at the advanced levels no longer get easy runs of three to
  four hours, and there the week does get shorter.
- For both, the app offers to recalculate a running plan only where this changes something; nothing changes by itself.
- The session type “Practice match” is now just “Match” – it stands for league and cup matches too.

### Fixed

- **A fixed commitment moved in the calendar stays moved, and no longer costs a run.** After “Recalculate from today” a
  football training moved to another day stood in the plan twice, on the old day and on the new one, and an easy run or a
  tempo session of that week disappeared.
- **Changing your commitments in the middle of a week no longer adds sessions to what you have done.** After a long run
  on Saturday, a plan recalculated on Sunday could ask for the next one the same day, and a week could end up with a run
  or a strength session too many. What is done in the current week now counts.
- **Weeks full of fixed commitments no longer lose sessions that would have fitted.** The long run dropped out when the
  only day left for it was the day of the tempo session (demanding commitments on Wednesday, Friday and Sunday, for
  example); it now takes that day. With three run days, a run dropped out although a day with nothing but mobility was
  free. And a second strength session was left out when the first one sat on the middle one of three possible days. A
  running plan gets this with “Recalculate from today”; all other plans stay as they were.
- **An easy run in place of a tempo session names the right reason.** In a week too small for a tempo session, or next to
  a race of the season, the description blamed a “hard fixed appointment” – in plans without any appointment too.
- **No ring around the page title after a tap.** Safari on the iPhone and iPad drew the focus ring for keyboard users
  after every change of page.
- **Figures and words that broke or were cut off on phones:** the key figures of a finished session (“1:5|1:3|8”), on
  very narrow phones also those of races, nutrition and training load; tasks, dishes and lab values that ended in “…”;
  the open tab of “Progress” that lay outside the screen. On a tablet the labels of the elevation profile were twice the
  size of the text. Forms keep an even distance between their fields.

### For existing installations

- Your plans stay as they are. Where the new rules would change something, the plan offers to recalculate from today;
  your fixed commitments and matches are entered under “Fixed commitments” on the page of the plan.
- With `CATOFIT_BASIC_AUTH`, whoever holds a calendar link with its key can fetch that calendar without the sign-in in
  front. If you have passed links on more freely than you like, replace the key with “Renew subscription links”.
- If your own reverse proxy asks for a sign-in, subscribed calendars need one exception there; the
  [installation guide](docs/operations/installation.md) has it.
- A device that still runs an older version shows plans calculated by this one, but does not recalculate them.
  Reloading the app updates it.

### Known limits

- The GPX file holds the simplified route the app keeps, not the recording of your watch: no heart rate, times estimated
  from your splits, and on winding paths a noticeably shorter line. The app says how much shorter.
- Club calendars cannot be read in; matches are entered by hand. If you would use an import, tell us in
  [Discussions › Ideas](https://github.com/Bingerminger/cat-o-fit/discussions/categories/ideas).

## [4.3.0] – 2026-12-25

Every exercise shown anew: one figure, one stage and one light from the smallest picture to the whole session –
and movements that are solved on a real skeleton instead of drawn joint by joint. Updates now arrive by themselves,
and an older app on another device can no longer undo what a newer one saved.

### Added

- **Look at an exercise from all sides.** The player shows the trainer in space; turn the figure with a finger, the
  mouse or the arrow keys. The figure you choose (Blonde · Redhead · Man) now shows the exercises everywhere: in the
  pictures of the library, in the player and in the non-stop session.
- **A ring of light on the floor** fills with every repetition, and hands and feet leave a trail of light where the
  movement is large.
- **A studio in the colour of the exercise** as the new look of the session, next to the beach and the night arena.

### Changed

- **All 120 movements are described anew**, in the words a coach uses – where the feet stand, how far the knee bends,
  where the weight is – and solved on the skeleton of the figure that shows them. Knees and elbows are hinges, the back
  bends as a whole, planted feet and hands stay where they are, and a jump follows gravity. A measurement of every frame
  on both bodies (joint ranges, contact with the floor, slipping, balance, jerks) is part of the tests.
- **Between two exercises the trainer goes the way a person would:** finish the repetition, stand up, turn, walk over,
  get down again.
- **The pictures of the library** are rendered from the same stage – the start of a movement as a shade, its goal in
  full. They are kept on the device, so the library also works offline.
- **New figures:** hands with fingers, real shoes, hair with strands and a ponytail that swings; the working muscles
  glow in their own shape. The cat was redrawn as well.
- **Reduced motion:** the session now shows the same stage with a still camera instead of a different figure; in the
  library the picture stays until you tap it.
- **Updates arrive by themselves.** An app that stays open for days – on a home network without HTTPS nothing told it
  about a new version – notices the newer one at its next sync and reloads before it writes anything. Never during a
  workout, with an open sheet or while you are typing; changes that were not sent yet go out afterwards.
- **A plan calculated by a newer version** is shown on a device that has not updated yet, but not recalculated or
  shortened there; the plan says why and offers to reload the app.
- **Docker image on PHP 8.6** (before: 8.4).

### Removed

- The drawn figure and the look “drawn”. Devices without WebGL 2 show the pictures of the exercises.

### Fixed

- **An old app on a new device could still empty a profile.** Apps up to v4.1 save the whole profile as that device
  knows it – after a first sign-in almost nothing. The server now keeps every field such a write does not name, whatever
  version the device runs. Restoring a backup still sets the profile exactly as it is in the backup.
- **A new device could switch the units** (km or miles, kg or lb) to its own region when you changed a setting in the
  first moments after signing in. It now takes the whole profile from the server and lays the change on top.

### Security

- **Docker image with the built-in sign-in** (`CATOFIT_BASIC_AUTH`): the exception for the health intake applies to the
  API address only.

### For existing installations

- **This once, reload the app yourself** on devices where it is still open (close it and open it again): noticing an
  update without help starts with 4.3.
- **Own scripts that write a profile with `upsert`:** fields you leave out now stay. Send `replace` to set the whole
  profile, `null` to clear a field ([API](docs/API.md)).
- **Own reverse proxy with a sign-in:** if you exempted the health intake by its query, limit the exception to the path
  `/api/api.php` ([installation guide](docs/operations/installation.md)).

### Known limits

- An app up to v4.2.1 that signs in on a new device may still set the units (km or miles, kg or lb) to its own region.
  Change them back under Settings; from v4.3 on it does not happen.

## [4.2.1] – 2026-11-19

Race plans with fixed commitments build up again – in 4.2.0 such a plan could stop growing at some
16 km a week – and they keep what you chose: the number of runs and the strength sessions.

### Fixed

- **Race plans with fixed commitments stopped growing** (4.2.0 only). When a fixed commitment took the
  day of a run – with four or more run days a match on the day of the recovery run is enough –, the run
  was dropped together with its kilometres. The week ended below its target, the next week may rise only
  from the last one as planned, and the plan stayed at some 16 km a week, also for a marathon. Now the
  runs that take place carry the week.
- **A run whose day a fixed commitment takes moves to a free day** instead of being dropped; only
  mobility drops out on a commitment day. You keep the number of runs you chose while the week has a day
  for each. A run that finds no free day leaves its kilometres to the others.
- **Strength in run plans** was not planned at all in a week with several demanding commitments
  (football twice a week and a match, say). Calm days still come first; what is missing of the number
  you chose is planned all the same on the day that disturbs least – never on a commitment or on the day
  of a long run or quality session, never the day before a match or race, never on two days in a row.
- **Where sessions had to move, the shortest easy run sits where the day has to be gentlest:** the day
  before a match first, then the days next to the long run. Before, the week's second-longest run could
  land right before the long run.
- **Level suggestion:** one long run in the last four weeks – a race, for instance – no longer makes
  *Advanced* on its own; the weekly volume counts. The suggestion affects new plans only.

### Changed

- **Strength in run plans: the number you chose in every week up to the taper.** Before, only the base
  phase carried it, and build, peak and deload weeks one session. What the sessions hold still follows
  the phase (general strength, jumps for power, short sessions to keep it); the taper stays free. From
  the build phase on a second session is the week's fourth demanding one – the week check says so.

### For existing installations

- Race plans show **“New plan logic available”** once more. If your plan has fixed commitments,
  recalculate it from today (the past stays as it is, and so do sessions you added or moved yourself) –
  and have a look at the level while you are there. The runs of plans without fixed commitments are built
  exactly as before; its strength sessions follow the new number when you recalculate.

### Tests

- A new plan invariant over all patterns of fixed commitments, long plans from a small start and a
  combined pattern (football twice a week plus a match): the plan gets as far as one built for the run
  days that remain, the person keeps their runs while a day is free, and the easy runs are ordered by how
  gentle their day has to be. The weekly volume rules (no week above its target, no jump, deload, taper)
  are now checked with fixed commitments too, and the strength invariant states the new rules. All of them
  were red before the fix.

## [4.2.0] – 2026-11-14

Strength in depth, following along on a 3D stage with a real trainer, a library of 120 exercises – and a
large round of fixes for sync, plans, training figures, health values and imports.

### Added

- **Follow along on a 3D stage.** The non-stop session now plays in space: a trainer with a real body and
  skeleton shows every exercise in rhythm, with dumbbells, kettlebell, ball, band, box, wall or bar where
  the exercise needs them; the camera moves with the session. You choose **who leads** (a blonde or
  red-haired woman, or a man), the **tempo** (calm, brisk, fast – workouts start brisk) and, while it
  runs, one of **three looks** (natural on a beach, a night arena, drawn with an ink line). The trainer
  blinks and smiles; the cat trains along – it jumps, squats and lies down with the trainer and dances
  at the end. Points, a combo and stars count what you get through, for the session only. With Reduce
  Motion or without 3D graphics the session shows the drawn instructor instead.
- **A library of 120 exercises** (27 new) – among them floor press, renegade row, push press, box squat,
  wall and decline push-ups, sit-up, plank up-downs, reverse plank, boat hold, forward folds, squat to
  stand, star, tuck, split and box jumps and jump rope – each animated, in all seven languages, with a
  spoken name. **Five new workouts:** a gentle start with a chair and a wall, upper body with dumbbells, a
  strong core, jump power and gentle stretching (30 in total).
- **Strength in depth:** estimated one-rep max (Brzycki, up to 10 reps) and best values per exercise, a
  notice when a set is a personal record, records in the evaluation, a plate calculator (kg/lb); a rest
  timer per exercise that starts after “+ Set”; starter programmes for home and for the gym (A/B, up to
  three strength days); a plan shared as a file or PDF; your own exercises, your own follow-along
  workouts, and a workout assigned to a planned session.
- **Plans:** strength inside a run plan (0–2× a week, following the plan phase, off by default); an
  automatic volume adjustment from the load signals (only downwards, at most −15 %, can be switched off,
  with undo); season planning – B and C races inside the plan of an A race get a short taper and
  recovery, a C race replaces the tempo session.
- **Performance test:** threshold pace, FTP and CSS from a test; **heat and treadmill** per session count
  in the form estimate.
- The admin's full backup names the areas that did not come from the server (in the file and as a note).
- **Project site:** a start page in English and German with the demo under `/demo/`, the roadmap also in
  German, an ideas template, a public board and a milestone per release.

### Changed

- **Plan generator:** the sessions you see keep the rules of the plan – weekly volume, progression, the
  long run's share, distance between hard sessions and fixed appointments, a shake-out before the race;
  a standard marathon plan reaches the volume behind its prediction. Existing plans show “New plan logic
  available”; nothing changes unless you ask for it.
- **Progression hint for strength** (ACSM 2009): more weight only after two sessions in a row with 12 reps
  in every set, about 5 % on the smallest step; with light dumbbells (a step of more than 10 %) first 15
  reps or one more set.
- The gentle strength round of the programmes plays the wall push-up and the sit-to-stand as exercises of
  their own (they stood in as incline push-up and squat before).
- The admin's full backup fetches each member in one request (four in parallel) instead of area by area;
  the content of the file is the same, older servers get the old way.
- The demo lives under `/cat-o-fit/demo/`; old links with a route and installed demo apps end up there.
  The project site is built on a release.
- Development: the store lies in parts (`js/store-*.js`) behind `js/storage.js`, public names unchanged.

### Fixed

- **Data and sync:** signing in on a new device could overwrite the profile on the server with defaults –
  profile settings are now written field by field, and nothing automatic writes before the profile has
  been fetched. With device storage full, a change that was taken back is no longer synced later. “Reset
  app” reports only what really happened and keeps its own session to the end. The server no longer
  drops invalid changes silently; every error keeps its format.
- **Offline:** the app starts offline again (the service worker had not been registered since 4.0).
- **Plans:** “Recalculate from today” and changing fixed appointments keep your own, moved and made-up
  sessions; undoing an older automatic adjustment no longer overwrites what a newer one changed; phase
  names appear in the person's language.
- **Training figures:** the form rating is no longer pushed negative from day 90 on; the HRV rating stays
  on days without an HRV value; the form estimate counts calendar weeks and names the run behind the
  number; HR zone 5 never above HRmax; a pace in min/mi comes back as typed; distance ranges in miles on
  both ends (app and calendar feed); limits at 10 % and 3 VDOT points without floating-point slips.
- **Health intake:** a workout that is sent again (rolling 48 h window) no longer replaces the session –
  effort rating, notes and the link to the plan stay, deleted sessions stay deleted; a paused workout has
  the same duration on both ways in; the full import reads steps and active energy.
- **Health values:** energy for a distance without a duration; a lab value on the shown limit lies inside
  it; the BMI guard unrounded; with only a year of birth the youth profile lasts through the year of
  turning 19; lower haemoglobin limit for men 13.0 g/dL (WHO 2024); CRP, TSH and CK trends only beyond
  natural variation; weekly goal for children 60 min a day.
- **Cycle:** no question about a missing period under hormonal contraception or with the cycle switched
  off; no prediction made up between two real period starts or before the first entry; the weekly streak
  pauses on period days as it does when ill; a bleed of more than 14 days stays one period.
- **Imports:** GPX with single quotes and with several segments, TCX laps added up, day values with a
  thousands separator; in a strength import a set's effort rating is not the session's.
- **Formats:** calendar lines of at most 75 octets also with emoji, control characters removed; the date
  on reports and certificates follows the device calendar instead of UTC; the CSV export defuses an
  invalid date. The shopping list counts singular and plural as one item in all seven languages.
- **Operation:** toasts let taps through; contrast of at least 4.5:1 for race countdown, changes of
  figures, statistics, locked badges, lab percentages, neighbouring months and the demo bar; tap targets
  of at least 32 px for section actions and filter chips; the category bar scrolls instead of
  hyphenating; the effort legend is no longer German in every language.
- **Follow along** plays exactly the round the plan text names; a sentence about harder variants adds
  nothing to it, a hold exercise the plan gives in repetitions keeps them.

### Security

- The sign-in in front of the app in the Docker image is enforced for every action.
- General hardening of the server, the image and the demo.
- The published image is signed, comes with an SBOM and provenance, and is scanned for known
  vulnerabilities.

### For existing installations

- **Admins without a PIN** lose their admin rights until they set a PIN (“Today” says so). Check before
  updating whether an admin of your installation has none.
- **Calendar subscriptions without a key** (links made before keys were introduced) stop working after
  30 November 2026. Export the appointment or plan once again from the app; the export dialog explains it.
- Existing plans keep their sessions and show “New plan logic available”.
- Stored heart-rate zones from a threshold are corrected (zone 5 ≤ HRmax) the next time the zones are
  saved; an old, undated threshold pace in the profile does not count.
- The strength hint “more weight” now comes after the second session with 12 reps – whoever just changed
  over sees “once more, then increase” once.
- The image grows by a few megabytes (two trainer models, 189 voice clips). The models are fetched when a
  follow-along session is opened for the first time; after that the stage works offline.

### Known limits

- Season races only in run plans and up to 25 km; a week with a C race and fixed appointments can turn
  out very light.
- The 3D stage needs WebGL. The trainers' hair does not move, and points are not stored.

### Tests

- A browser test in CI (Chromium and WebKit, seven languages, offline start, demo, start page), a weekly
  run of all tests under a moved clock, a smoke test of the Docker image, the rules of the start page
  and the consistency of a release.
- Sync with a second device against one server; the admin's full backup against the PHP server.
- Tests on the sessions the plan generator writes (weekly sums, long-run share, distance to fixed
  appointments).
- The skeleton posing of the trainer models is checked against Blender to the millimetre; every exercise
  is posed on both models; every plan and programme text is checked against the search terms of the
  exercises.

### Documentation

- The training guide (English and German) describes strength in depth, the 3D stage, the performance
  test and the plan rules; the API description is complete; the methods table is held to the constants
  by a test; AGENTS.md states the project's rules for contributors.

## [4.1.1] – 2026-10-31

### Added

- A voluntary support link (Buy Me a Coffee) under Settings → About & legal, in all seven languages;
  it opens in a new tab without a referrer, nothing in the app depends on it, and a minor's profile
  does not show it. The README and GitHub's Sponsor button point to it as well.

## [4.1.0] – 2026-10-06

Your units: miles, pounds, °F, the first day of the week and conventional lab units – chosen per
person, stored metric.

### Added

- **Units per person** under Settings → Appearance → Units: kilometres or miles (pace in min/km or
  min/mi, elevation in metres or feet), kilograms or pounds (height in centimetres or feet and
  inches), °C or °F. Without a choice the app follows the browser's region – miles, pounds and °F in
  the United States, metric elsewhere – and saves that once, so the person keeps it on every device.
- **Everything shown follows the units:** Today, calendar, plans and their generated texts, sessions,
  statistics and charts, body values and goals, races and predictions, badges, team and family
  figures, weather and the printable reports. Storage stays metric, so switching back and forth
  changes no data; reports keep the units of the day they were written.
- **Everything typed follows them too:** logging and editing sessions, planned sessions and their
  target pace, strength sets in workout mode, a race's own distance, height, weight and target
  weight, weight goals and body values. A field saved unchanged keeps the stored value exactly.
- **First day of the week:** Monday, Saturday or Sunday (Sunday by default in the United States) –
  for the calendar, weekly figures, goals and charts. New plans start on that day; existing plans
  keep their days.
- **Conventional lab units:** lab values, ranges, trends and charts in units such as ng/mL and mg/dL
  instead of SI units (the default in the United States). Storage and ratings stay canonical.
- **Mile splits:** imported GPX and TCX runs also keep splits per mile.
- The calendar feed (.ics) and the CSV export use the person's units; the CSV headings name them.
- A help article in all seven languages on units and the first day of the week.

### Changed

- Saving a planned session with an unchanged target pace keeps its pace range instead of resetting
  the upper end to pace + 10 s.

### Documentation

- FAQ, getting started, settings, labs and training science describe the units; the README and the
  roadmap describe 4.1.

## [4.0.1] – 2026-10-06

### Added

- A help article in all seven languages on bringing strength history from Strong, Hevy or FitNotes,
  and the import described in the training guide.

### Fixed

- The in-app help names buttons, menu entries and sections exactly as the app shows them – 33 places in
  German, Italian, Brazilian Portuguese and Dutch (e.g. the German menu entry "Ziele & Pläne").
- The PIN hint for new members gives the full path Settings → Account → Change PIN.

### Documentation

- The labs guide explains when the German routes to lab values apply; the README and the comparison
  table describe 4.0.

## [4.0.0] – 2026-10-06

The first public release: Cat-O-Fit speaks seven languages, is developed in English and is licensed
under the GNU AGPL v3.0 or later.

### Added

- **Seven languages:** English, German, French, Spanish, Italian, Brazilian Portuguese and Dutch –
  every screen, the in-app help, all exercises with their movement cues, the follow-along workouts,
  recipes, lab values and badges. A new language is a set of catalog files plus one entry in
  `locales/languages.json`.
- **A language per person:** the app starts in the browser's language, the first admin's language
  becomes the instance default, and every member picks their own in Settings → Appearance. Instances
  set up before 4.0.0 stay German until an admin changes the default.
- **The server speaks the person's language:** calendar files and the titles of imported workouts
  follow the person they belong to; error messages carry a stable code that the app translates.
- **Recorded voice cues in every language:** 190 clips per language, made with Piper voices under free
  licences (public domain, CC0, CC BY 4.0) – see CREDITS.md.
- **Ingredients in every language:** quantities, units and shopping categories of recipes and the
  calorie estimate work the same in all seven languages.
- **Public demo** for GitHub Pages (`tools/build-demo.mjs`): the app without a server, an example
  family with full sample data, a language switch, nothing saved.
- **Import from Strong, Hevy and FitNotes:** strength history from their CSV exports, with sets in kg
  (pounds converted); exercises the library knows are matched, all others keep their own name.
- **Unraid and CasaOS templates** in `deploy/`.
- **Issue forms** for bugs, ideas and translation corrections.
- **Documentation in English and German**, with screenshots rendered per language.

### Changed

- **Licence:** GNU AGPL v3.0 or later (until 3.23.x: MIT). Contributions are accepted under the same
  licence, without a CLA; Settings → About links to the source code.
- **Development in English:** code comments, test names, commit messages and the developer
  documentation.
- The CSV export uses the spreadsheet format of the app's language (English: comma and decimal point).
- Recipe tags, chart axis dates and all numbers follow the active language.
- Where to get lab values: the German routes (insurers, fee schedule, prices) show for people in
  Germany – by their place, or by German as the app language; everyone else gets a general note.
- The planned-km tile of a plan shows the number only; the certificate stacks its goal line.

### Fixed

- German food matching: "ei" no longer matched inside "Reis", "Hackfleisch" or "Pizzateig", and
  pineapple counts as fruit in every language.
- The PIN field at first setup had a German placeholder in every language.
- After an update, an older catalog from the browser cache could meet newer scripts and show raw keys.

### Known limitations

- French, Spanish, Italian, Portuguese and Dutch are machine-translated and checked against the app,
  not yet by native speakers – corrections are welcome (`locales/REVIEW.md`). The same goes for the
  new voices.
- Units are metric; imperial units are planned for 4.1.

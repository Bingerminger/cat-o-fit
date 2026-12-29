/* =========================================================================
   content.mjs — the texts of the project site (built by tools/build-site.mjs).

   English at the site root, German under de/. Every factual statement carries a claim id (`c`);
   tools/site/claims.md says what each one claims and where it is backed, and
   `node tools/build-site.mjs --check` fails when a page uses an id the register lacks, the register
   has a row no page uses, or English and German back different ids.

   Numbers in braces come from the code at build time, never typed:
   {exercises} (js/exercises.js), {people} (MAX_MEMBERS in js/storage.js), {languages}
   (locales/languages.json), {foods} (assets/foods/bls.json).

   Pictures and films lie in docs/assets/site/<lang>/ (`film` = name.mp4 with its still name.webp, `shot` = name.webp,
   each with a dark twin name-dark.* unless `oneLook` says that both schemes look the same); tools/render-site-media.mjs
   makes them, they are copied when the site is built.
   In the headline, words joined by \u00a0 stay on one line as long as that line fits.
   `tone` is the colour of the stage something stands on: the category colours of the app's exercise library.
   ========================================================================= */

/** Where each language lives, relative to the site root. */
export const PAGE_PATHS = { en: '', de: 'de/' };
export const SITE_URL = 'https://bingerminger.github.io/cat-o-fit/';
export const REPO_URL = 'https://github.com/Bingerminger/cat-o-fit';

/** What the stage at the top of the page shows, in this order (ids from js/exercises.js; names come from the catalogs). */
export const STAGE = ['overhead_press', 'jumping_jack', 'reverse_lunge', 'worlds_greatest_stretch', 'kettlebell_swing', 'side_plank'];

export const TEXT = {
  en: {
    htmlLang: 'en',
    ogLocale: 'en_GB',
    title: 'Cat-O-Fit – the self-hosted training planner for the whole family',
    description: 'Periodized plans and load management with nutrition, cycle and lab values in context. No subscription, no account, on your own hardware. Try the demo in your browser.',
    banner: { file: 'banner.png', alt: 'Cat-O-Fit – training planning for the whole family' },
    skip: 'Skip to content',
    nav: { label: 'Page', answers: 'What it does', who: 'Who it is for', data: 'Your data', faq: 'FAQ', install: 'Install', demo: 'Start the demo', other: 'Deutsch', otherLabel: 'Diese Seite auf Deutsch' },
    hero: {
      h: { c: 'tagline', t: 'Training for the whole family, on\u00a0your\u00a0own\u00a0server.' },
      lead: { c: 'context', t: 'Plans, load, nutrition, cycle and lab values in one place, and in context. No subscription, no account.' },
      demo: 'Start the demo', install: 'Install',
      note: { c: 'demo-browser', t: 'The demo runs in your browser, with an invented family, and saves nothing.' },
      stage: { c: 'stage', t: 'This is the app\'s 3D stage, live' },
      still: 'The trainer on the app\'s 3D stage, the cat beside the mat', pause: 'Pause', play: 'Play', next: 'Next exercise',
    },
    film: { play: 'Play film', pause: 'Pause film' },
    fresh: {
      h: 'New in 4.5',
      lead: 'Write down what was on your plate, see blood values beside the recommended limits, and keep a tempo run beside club training.',
      items: [
        { tone: 'orange', film: 'food', alt: '“Log what you ate”: rice typed in, chicken picked from the list, calories and protein counted', h: 'Rice, as it was on the plate', text: [
          { c: 'foods', t: '{foods} foods with calories and protein now ship with the app. The search runs on your device, even without a network.' },
          { c: 'cooked', t: 'Rice, pasta and quinoa count as cooked: 250 g of rice are 300 kcal. If you weighed it dry, add “raw”.' }] },
        { tone: 'teal', film: 'labs', alt: 'Blood sugar entered in the lab area, with the question whether you were fasting and the recommended limit', h: 'Blood sugar and cholesterol, put in their place', text: [
          { c: 'lipids', t: 'HbA1c, glucose, cholesterol and triglycerides stand beside the limits recommended by specialist societies. If your lab has its own, those count.' },
          { c: 'fasting', t: '“Fasting?” is asked right where it matters. Without the answer a slightly raised blood sugar is not rated.' }] },
      ],
      more: [
        { h: 'Tempo beside the club', c: 'club-tempo', t: 'In build weeks without a match the run plan gets a short tempo run, even beside two club sessions.' },
        { h: 'Strength on training days', c: 'club-strength', t: 'Strength shares the day with club training, so the days in between are easier.' },
        { h: 'Cycle from Apple Health', c: 'cycle-import', t: 'The current format of Health Auto Export arrives. Only the bleeding is read, nothing else in that list is stored.' },
      ],
      note: { c: 'foods-names', t: 'Food names are in German and English. In the other languages the app estimates as before.' },
      demo: 'See it in the demo', changelog: 'Everything in the changelog',
    },
    answers: {
      h: 'Ask it something',
      lead: 'Every picture comes from the running app. The people in it are invented.',
      demo: 'Try it in the demo',
      items: [
        { id: 'coach', tone: 'violet', route: '#/', q: 'Was that too much?', film: 'coach', alt: 'A tap on “hard” raises the load, and the coach suggests a recovery day', text: [
          { c: 'load', t: 'One tap says how hard it was. Minutes times effort makes the load, across all sports.' },
          { c: 'coach', t: 'The coach gives one recommendation per day, with its “why”. It does not promise to prevent injuries.' }] },
        { id: 'plan', tone: 'green', route: '#/plan/demo-e1', q: 'Does the plan fit around my club?', film: 'plan', alt: 'Club training moves from Wednesday to Thursday, and the plan is calculated again', text: [
          { c: 'plans-today', t: 'Club sessions and matches are fixed appointments. If one moves, the plan is recalculated from today, and the past stays as it was.' }] },
        { id: 'follow', tone: 'violet', route: '#/uebungen', q: 'How does the exercise go?', film: 'follow', oneLook: true, alt: 'Following along on the phone: countdown, squat, cue and remaining time', text: [
          { c: 'exercises', t: '{exercises} exercises shown by a trainer in 3D, to look at from all sides.' },
          { c: 'non-stop', t: 'Whole sessions play at a stretch like a workout video, with music on the beat and recorded voice cues.' }] },
        { id: 'today', tone: 'orange', route: '#/', q: 'What is on today?', shot: 'today', alt: '“Today” with the countdown to the race and the session of the day', text: [
          { c: 'plans', t: 'Race plans from 5 km to the marathon, or programmes without a race, set up by your level and your running days.' }] },
        { id: 'cycle', tone: 'violet', route: '#/zyklus', q: 'Where am I in my cycle?', shot: 'cycle', alt: 'Cycle calendar with phases and forecast', text: [
          { c: 'cycle', t: 'Phases and forecast stand in a calendar of their own. If your period starts on a hard day, the app offers to ease it.' },
          { c: 'private', t: 'In the app, cycle, lab values and supplements are visible to you alone, not even to admins.' }] },
        { id: 'shopping', tone: 'teal', route: '#/shopping', q: 'What do we need to buy?', shot: 'shopping', alt: 'Shared shopping list built from everybody\'s meal plans', text: [
          { c: 'kitchen', t: 'The shopping list builds itself from everybody\'s meal plans, minus what is in the pantry.' }] },
        { id: 'team', tone: 'green', route: '#/family', q: 'How are the others doing?', shot: 'team', alt: 'Team dashboard with the week together', text: [
          { c: 'family', t: 'Up to {people} people, each with goals and plans of their own, in teams if you like. Admins plan for the kids too.' }] },
      ],
    },
    who: {
      h: 'Who it is for',
      items: [
        { h: 'You are training for a race', c: 'who-race', t: 'From your first 5 km to the marathon, starting from the kilometres you run today. Triathlon and Hyrox are in beta.', route: '#/plan/demo-e1' },
        { h: 'You play in a club', c: 'who-club', t: 'Training and matches stand firm. Runs and strength go where the week has room.', route: '#/calendar' },
        { h: 'You want to get stronger', c: 'strength-depth', t: 'Sets with a hint for the next step, personal records and a plate calculator. Your history comes along from Strong, Hevy or FitNotes.', route: '#/uebungen' },
        { h: 'You want to understand your body', c: 'health-import', t: 'Body values from Apple Health or Health Connect, runs from your watch as GPX, TCX or FIT, lab values from your report.', route: '#/labor' },
        { h: 'You are doing it together', c: 'who-family', t: 'One household or one team: a shared dashboard, a shared shopping list, and privacy where it belongs.', route: '#/family' },
      ],
      demo: 'Show me',
    },
    data: {
      h: 'What leaves your home',
      lead: { c: 'services', t: 'Two services on the net, both optional. No account, no advertising, no telemetry.' },
      head: ['Service', 'What for', 'What it gets to know', 'Off in the settings under'],
      rows: [
        ['Open-Meteo', 'Weather in the calendar', 'The place name when you search, then coordinates', 'Location & weather'],
        ['Open Food Facts', 'Nutrition values and barcodes', 'The name of the ingredient or the barcode', 'Nutrition, off at first'],
      ],
      points: [
        { h: 'Your files', c: 'own-server', t: 'Everything lies as JSON files on your own server. There is no database.' },
        { h: 'Private stays private', c: 'private-server', t: 'The server hands out cycle, lab values and supplements only after that person has signed in with their PIN. On the disk they are not encrypted.' },
        { h: 'To take along', c: 'take-out', t: 'Backup as JSON, training as a table, plan as a calendar, routes as GPX.' },
        { h: 'Without a network', c: 'offline', t: 'The app also works offline and syncs later.' },
        { h: 'Open', c: 'open-source', t: 'The code is public under the AGPL, without third-party packages.' },
      ],
      warn: { c: 'home-network', t: 'Built for your own network: any device that reaches the server can read training, plans and body values. From the internet only with a sign-in in front (VPN, a proxy with login or the built-in Basic Auth) and HTTPS.' },
      more: 'All about privacy',
    },
    faq: {
      h: 'Frequently asked',
      items: [
        { q: 'What does it cost?', a: [{ c: 'free', t: 'Nothing. The app is free and has no paid extras.' }] },
        { q: 'Is there an app in the App Store?', a: [{ c: 'pwa', t: 'No. You open Cat-O-Fit in the browser and add it to your home screen. With HTTPS it then behaves like an app.' }] },
        { q: 'Can I connect Garmin or Strava?', a: [{ c: 'no-cloud', t: 'Not directly. Activities come as a file from your watch or as a whole export from Garmin or Strava.' }] },
        { q: 'What do I need to run it?', a: [{ c: 'docker', t: 'Something that runs Docker (amd64 or arm64), or a web server with PHP 8.1 or newer. A NAS or a small computer at home will do.' }] },
        { q: 'Does it replace a doctor?', a: [{ c: 'not-diagnosis', t: 'No. Cat-O-Fit is for documentation and general information for healthy adults. It is not a medical device and makes no diagnosis.' }] },
        { q: 'Which languages does it speak?', a: [{ c: 'languages', t: '{languages}, one per person: {languageList}.' }, { c: 'translations', t: 'French, Spanish, Italian, Portuguese and Dutch are machine-translated and checked against the app, but not yet read by native speakers.' }], demos: true },
        { q: 'Miles or kilometres?', a: [{ c: 'units', t: 'Everybody chooses: kilometres or miles, kilograms or pounds, °C or °F, the first day of the week, lab values in SI or conventional units.' }] },
      ],
    },
    install: {
      h: 'Install',
      ways: [
        { h: 'Docker', code: true, steps: ['Start the container with this command.', 'Open http://localhost:8080.', 'Create the first person, with a demo family if you like.'], link: 'Docker step by step', to: 'docker' },
        { h: 'Synology', steps: ['Create a project in Container Manager.', 'Paste the file from the guide.', 'Open the address of your NAS with port 8080.'], link: 'Synology step by step', to: 'synology' },
        { h: 'Web server', steps: ['Copy the files to a server with PHP 8.1 or newer.', 'Make the data folder writable.', 'Open the address.'], link: 'Web server step by step', to: 'web' },
      ],
      copy: 'Copy', copied: 'Copied',
    },
    footer: {
      docs: 'Documentation', roadmap: 'Roadmap', changelog: 'Changelog', security: 'Security', github: 'Code on GitHub',
      licence: 'Licence (AGPL-3.0-or-later)', support: 'Support the project',
      privacy: { c: 'site-privacy', t: 'This page sets no cookies, stores nothing and loads nothing from other servers.' },
    },
    notFound: { h: 'Page not found', text: 'This address does not exist here.', home: 'To the start page', demo: 'to the demo' },
  },

  de: {
    htmlLang: 'de',
    ogLocale: 'de_DE',
    title: 'Cat-O-Fit – der selbst gehostete Trainingsplaner für die ganze Familie',
    description: 'Periodisierte Pläne und Belastungssteuerung mit Ernährung, Zyklus und Laborwerten im Zusammenhang. Ohne Abo, ohne Konto, auf eigener Hardware. Probier die Demo im Browser aus.',
    banner: { file: 'banner.de.png', alt: 'Cat-O-Fit – Trainingsplanung für die ganze Familie' },
    skip: 'Zum Inhalt',
    nav: { label: 'Seite', answers: 'Was es kann', who: 'Für wen', data: 'Deine Daten', faq: 'Häufige Fragen', install: 'Installieren', demo: 'Demo starten', other: 'English', otherLabel: 'This page in English' },
    hero: {
      h: { c: 'tagline', t: 'Training für die ganze Familie, auf\u00a0deinem\u00a0Server.' },
      lead: { c: 'context', t: 'Pläne, Belastung, Ernährung, Zyklus und Laborwerte an einem Ort und im Zusammenhang. Ohne Abo, ohne Konto.' },
      demo: 'Demo starten', install: 'Installieren',
      note: { c: 'demo-browser', t: 'Die Demo läuft in deinem Browser, mit einer erfundenen Familie, und speichert nichts.' },
      stage: { c: 'stage', t: 'Das ist die 3D-Bühne der App, live' },
      still: 'Die Trainerin auf der 3D-Bühne der App, neben der Matte die Katze', pause: 'Anhalten', play: 'Abspielen', next: 'Nächste Übung',
    },
    film: { play: 'Film abspielen', pause: 'Film anhalten' },
    fresh: {
      h: 'Neu in 4.5',
      lead: 'Aufschreiben, was auf dem Teller lag. Blutwerte neben den empfohlenen Grenzen sehen. Und ein Tempolauf, der neben das Vereinstraining passt.',
      items: [
        { tone: 'orange', film: 'food', alt: '„Gegessenes erfassen“: Reis eingetippt, Hähnchen aus der Liste gewählt, Kalorien und Eiweiß gezählt', h: 'Reis, wie er auf dem Teller lag', text: [
          { c: 'foods', t: '{foods} Lebensmittel mit Kalorien und Eiweiß liegen jetzt in der App. Die Suche läuft auf deinem Gerät, auch ohne Netz.' },
          { c: 'cooked', t: 'Reis, Nudeln und Quinoa zählen gekocht: 250 g Reis sind 300 kcal. Trocken gewogen? Dann schreib „roh“ dazu.' }] },
        { tone: 'teal', film: 'labs', alt: 'Blutzucker im Labor-Bereich erfasst, mit der Frage nach nüchtern und der empfohlenen Grenze', h: 'Blutzucker und Cholesterin, eingeordnet', text: [
          { c: 'lipids', t: 'HbA1c, Blutzucker, Cholesterin und Triglyceride stehen neben den Grenzen, die Fachgesellschaften empfehlen. Hat dein Labor eigene, gelten die.' },
          { c: 'fasting', t: '„Nüchtern?“ fragt die App genau dort, wo es zählt. Ohne Antwort bewertet sie einen leicht erhöhten Blutzucker nicht.' }] },
      ],
      more: [
        { h: 'Tempo neben dem Verein', c: 'club-tempo', t: 'In Aufbauwochen ohne Spiel bekommt der Laufplan einen kurzen Tempolauf, auch neben zwei Vereinstrainings.' },
        { h: 'Kraft am Trainingstag', c: 'club-strength', t: 'Kraft teilt sich den Tag mit dem Vereinstraining. So werden die Tage dazwischen leichter.' },
        { h: 'Zyklus aus Apple Health', c: 'cycle-import', t: 'Das aktuelle Format von Health Auto Export kommt an. Gelesen wird nur die Blutung, sonst wird aus dieser Liste nichts gespeichert.' },
      ],
      note: { c: 'foods-names', t: 'Die Namen der Lebensmittel gibt es auf Deutsch und Englisch. In den anderen Sprachen schätzt die App wie bisher.' },
      demo: 'In der Demo ansehen', changelog: 'Alles im Changelog',
    },
    answers: {
      h: 'Frag die App',
      lead: 'Alle Bilder stammen aus der laufenden App. Die Personen darin sind erfunden.',
      demo: 'In der Demo ausprobieren',
      items: [
        { id: 'coach', tone: 'violet', route: '#/', q: 'War das zu viel?', film: 'coach', alt: 'Ein Tipp auf „hart“ erhöht die Belastung, und der Coach empfiehlt einen Erholungstag', text: [
          { c: 'load', t: 'Ein Tipp sagt, wie hart es war. Aus Minuten mal Anstrengung wird die Belastung, über alle Sportarten.' },
          { c: 'coach', t: 'Der Coach gibt eine Empfehlung am Tag, mit ihrem „Warum“. Dass er Verletzungen verhindert, verspricht er nicht.' }] },
        { id: 'plan', tone: 'green', route: '#/plan/demo-e1', q: 'Passt der Plan zu meinem Verein?', film: 'plan', alt: 'Das Vereinstraining zieht von Mittwoch auf Donnerstag um, der Plan wird neu berechnet', text: [
          { c: 'plans-today', t: 'Vereinstraining und Spiele sind feste Termine. Zieht einer um, wird der Plan ab heute neu berechnet, und Vergangenes bleibt, wie es war.' }] },
        { id: 'follow', tone: 'violet', route: '#/uebungen', q: 'Wie geht die Übung?', film: 'follow', oneLook: true, alt: 'Mitmachen am Handy: Countdown, Kniebeuge, Hinweis und Restzeit', text: [
          { c: 'exercises', t: '{exercises} Übungen macht dir eine Figur in 3D vor, von allen Seiten anzusehen.' },
          { c: 'non-stop', t: 'Ganze Einheiten laufen am Stück wie ein Workout-Video, mit Musik im Takt und eingesprochenen Ansagen.' }] },
        { id: 'today', tone: 'orange', route: '#/', q: 'Was steht heute an?', shot: 'today', alt: '„Heute“ mit dem Countdown zum Rennen und der Einheit des Tages', text: [
          { c: 'plans', t: 'Wettkampfpläne von 5 km bis zum Marathon oder Programme ohne Rennen, eingerichtet nach deinem Niveau und deinen Lauftagen.' }] },
        { id: 'cycle', tone: 'violet', route: '#/zyklus', q: 'Wo stehe ich im Zyklus?', shot: 'cycle', alt: 'Zykluskalender mit Phasen und Prognose', text: [
          { c: 'cycle', t: 'Phasen und Prognose stehen in einem eigenen Kalender. Beginnt die Periode an einem harten Tag, bietet die App an, ihn zu entschärfen.' },
          { c: 'private', t: 'Zyklus, Laborwerte und Ergänzungen siehst in der App nur du, nicht einmal Admins.' }] },
        { id: 'shopping', tone: 'teal', route: '#/shopping', q: 'Was müssen wir einkaufen?', shot: 'shopping', alt: 'Gemeinsame Einkaufsliste aus den Speiseplänen aller', text: [
          { c: 'kitchen', t: 'Die Einkaufsliste entsteht aus den Speiseplänen aller, abzüglich dessen, was noch im Lager ist.' }] },
        { id: 'team', tone: 'green', route: '#/family', q: 'Wie läuft es bei den anderen?', shot: 'team', alt: 'Team-Dashboard mit der gemeinsamen Woche', text: [
          { c: 'family', t: 'Bis zu {people} Personen, jede mit eigenen Zielen und Plänen, auf Wunsch in Teams. Admins planen auch für die Kinder.' }] },
      ],
    },
    who: {
      h: 'Für wen das ist',
      items: [
        { h: 'Du trainierst auf ein Rennen', c: 'who-race', t: 'Vom ersten 5-km-Lauf bis zum Marathon, ab den Kilometern, die du heute läufst. Triathlon und Hyrox sind in der Beta.', route: '#/plan/demo-e1' },
        { h: 'Du spielst im Verein', c: 'who-club', t: 'Training und Spiele stehen fest. Läufe und Kraft kommen dorthin, wo die Woche Platz hat.', route: '#/calendar' },
        { h: 'Du willst stärker werden', c: 'strength-depth', t: 'Sätze mit Hinweis für den nächsten Schritt, Bestleistungen und ein Scheibenrechner. Deine Historie kommt aus Strong, Hevy oder FitNotes mit.', route: '#/uebungen' },
        { h: 'Du willst deinen Körper verstehen', c: 'health-import', t: 'Körperwerte aus Apple Health oder Health Connect, Läufe von der Uhr als GPX, TCX oder FIT, Laborwerte vom Befund.', route: '#/labor' },
        { h: 'Ihr macht das zusammen', c: 'who-family', t: 'Ein Haushalt oder ein Team: ein gemeinsames Dashboard, eine gemeinsame Einkaufsliste, und privat bleibt, was privat ist.', route: '#/family' },
      ],
      demo: 'Zeig mir das',
    },
    data: {
      h: 'Was dein Zuhause verlässt',
      lead: { c: 'services', t: 'Zwei Dienste im Netz, beide freiwillig. Kein Konto, keine Werbung, keine Telemetrie.' },
      head: ['Dienst', 'Wofür', 'Was er erfährt', 'Aus in den Einstellungen unter'],
      rows: [
        ['Open-Meteo', 'Wetter im Kalender', 'Den Ortsnamen bei der Suche, danach Koordinaten', 'Standort & Wetter'],
        ['Open Food Facts', 'Nährwerte und Strichcodes', 'Den Namen der Zutat oder den Strichcode', 'Ernährung, am Anfang aus'],
      ],
      points: [
        { h: 'Deine Dateien', c: 'own-server', t: 'Alles liegt als JSON-Dateien auf deinem Server. Eine Datenbank gibt es nicht.' },
        { h: 'Privat bleibt privat', c: 'private-server', t: 'Zyklus, Laborwerte und Ergänzungen gibt der Server erst heraus, wenn sich die Person mit ihrer PIN angemeldet hat. Auf der Festplatte sind sie nicht verschlüsselt.' },
        { h: 'Zum Mitnehmen', c: 'take-out', t: 'Backup als JSON, Training als Tabelle, Plan als Kalender, Strecken als GPX.' },
        { h: 'Auch ohne Netz', c: 'offline', t: 'Die App läuft auch offline und gleicht später ab.' },
        { h: 'Offen', c: 'open-source', t: 'Der Code ist öffentlich unter der AGPL, ohne Pakete von Dritten.' },
      ],
      warn: { c: 'home-network', t: 'Gebaut für dein eigenes Netz: Jedes Gerät, das den Server erreicht, kann Trainings, Pläne und Körperwerte lesen. Aus dem Internet nur mit einer Anmeldung davor (VPN, Proxy mit Login oder das eingebaute Basic Auth) und HTTPS.' },
      more: 'Alles zum Datenschutz',
    },
    faq: {
      h: 'Häufige Fragen',
      items: [
        { q: 'Was kostet das?', a: [{ c: 'free', t: 'Nichts. Die App ist kostenlos und hat keine kostenpflichtigen Extras.' }] },
        { q: 'Gibt es eine App im App Store?', a: [{ c: 'pwa', t: 'Nein. Du öffnest Cat-O-Fit im Browser und legst es auf den Home-Bildschirm. Mit HTTPS verhält es sich dann wie eine App.' }] },
        { q: 'Kann ich Garmin oder Strava verbinden?', a: [{ c: 'no-cloud', t: 'Nicht direkt. Aktivitäten kommen als Datei von der Uhr oder als ganzer Export aus Garmin oder Strava.' }] },
        { q: 'Was brauche ich dafür?', a: [{ c: 'docker', t: 'Etwas, auf dem Docker läuft (amd64 oder arm64), oder einen Webserver mit PHP 8.1 oder neuer. Ein NAS oder ein kleiner Rechner zu Hause genügt.' }] },
        { q: 'Ersetzt das ärztlichen Rat?', a: [{ c: 'not-diagnosis', t: 'Nein. Cat-O-Fit dient der Dokumentation und allgemeinen Information für gesunde Erwachsene. Es ist kein Medizinprodukt und stellt keine Diagnose.' }] },
        { q: 'Welche Sprachen spricht es?', a: [{ c: 'languages', t: '{languages}, eine je Person: {languageList}.' }, { c: 'translations', t: 'Französisch, Spanisch, Italienisch, Portugiesisch und Niederländisch sind maschinell übersetzt und gegen die App geprüft, aber noch nicht von Muttersprachlern gelesen.' }], demos: true },
        { q: 'Kilometer oder Meilen?', a: [{ c: 'units', t: 'Das wählt jede Person selbst: Kilometer oder Meilen, Kilogramm oder Pfund, °C oder °F, den ersten Tag der Woche, Laborwerte in SI- oder konventionellen Einheiten.' }] },
      ],
    },
    install: {
      h: 'Installieren',
      ways: [
        { h: 'Docker', code: true, steps: ['Den Container mit diesem Befehl starten.', 'http://localhost:8080 öffnen.', 'Die erste Person anlegen, auf Wunsch mit Demo-Familie.'], link: 'Docker Schritt für Schritt', to: 'docker' },
        { h: 'Synology', steps: ['Im Container Manager ein Projekt anlegen.', 'Die Datei aus der Anleitung einfügen.', 'Die Adresse deines NAS mit Port 8080 öffnen.'], link: 'Synology Schritt für Schritt', to: 'synology' },
        { h: 'Webserver', steps: ['Die Dateien auf einen Server mit PHP 8.1 oder neuer kopieren.', 'Den Datenordner beschreibbar machen.', 'Die Adresse öffnen.'], link: 'Webserver Schritt für Schritt', to: 'web' },
      ],
      copy: 'Kopieren', copied: 'Kopiert',
    },
    footer: {
      docs: 'Dokumentation', roadmap: 'Roadmap', changelog: 'Changelog', security: 'Sicherheit', github: 'Code auf GitHub',
      licence: 'Lizenz (AGPL-3.0-or-later)', support: 'Das Projekt unterstützen',
      privacy: { c: 'site-privacy', t: 'Diese Seite setzt keine Cookies, speichert nichts und lädt nichts von anderen Servern.' },
    },
    notFound: { h: 'Seite nicht gefunden', text: 'Diese Adresse gibt es hier nicht.', home: 'Zur Startseite', demo: 'zur Demo' },
  },
};

/** Links per language: the German pages point to the German documentation where it exists. */
const DOCS = { en: `${REPO_URL}/blob/main/docs`, de: `${REPO_URL}/blob/main/docs/de` };
export const LINKS = {
  en: {
    docs: `${DOCS.en}/README.md`, roadmap: `${DOCS.en}/ROADMAP.md`, privacy: `${DOCS.en}/operations/privacy.md`,
    docker: `${DOCS.en}/operations/installation.md#option-1-docker`, synology: `${DOCS.en}/operations/installation.md#option-2-synology-container-manager`,
    web: `${DOCS.en}/operations/installation.md#option-3-web-hosting-or-synology-web-station`,
  },
  de: {
    docs: `${DOCS.de}/README.md`, roadmap: `${DOCS.de}/ROADMAP.md`, privacy: `${DOCS.de}/operations/privacy.md`,
    docker: `${DOCS.de}/operations/installation.md#weg-1-docker`, synology: `${DOCS.de}/operations/installation.md#weg-2-synology-container-manager`,
    web: `${DOCS.de}/operations/installation.md#weg-3-webspace-oder-synology-web-station`,
  },
  common: {
    github: REPO_URL,
    changelog: `${REPO_URL}/blob/main/CHANGELOG.md`,
    security: `${REPO_URL}/blob/main/SECURITY.md`,
    licence: `${REPO_URL}/blob/main/LICENSE`,
    support: 'https://buymeacoffee.com/bingerminger',
  },
};

/** The command of the install section (as in the README's quick start). */
export const DOCKER_RUN = `docker run -d --name cat-o-fit -p 8080:80 \\
  -v cat-o-fit-data:/var/www/html/data \\
  -e TZ=Europe/Berlin \\
  ghcr.io/bingerminger/cat-o-fit:latest`;

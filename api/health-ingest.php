<?php
/**
 * health-ingest.php — automatic, INCREMENTAL health intake.
 *
 * Receives small JSON payloads from the iOS app "Health Auto Export" (REST API
 * automation, JSON v2), the lean daily format of a Shortcuts template
 * ({ "date": …, "weight": …, … }, see hi_parse_simple) or the arrays of an
 * Android bridge for Health Connect (hi_parse_hcw) – and writes from them
 * SERVER-SIDE into the user's areas:
 *   - health  : one entry per day, merged field by field (weight, resting HR, HRV,
 *               VO₂max, sleep, body fat, lean mass, steps, active energy)
 *   - sessions: workout summaries, deduplicated by HealthKit UUID or start time
 *   - cycle   : periods, if the source sends them (private area); a period that is under way grows
 * The client pulls the new values on the next sync – no upload, no
 * client rework. Instead of a 300 MB full export only KB-sized daily data flows.
 *
 * The PURE mapping logic lives in health-map.php (`hi_parse`, no DB – testable,
 * see tools/test-health-ingest.php). Here: auth + merge/dedup + writing.
 *
 * Auth: the endpoint sits behind the site's .htpasswd; IN ADDITION a
 * per-user token (profile.healthToken). Call:
 *   POST api/api.php?action=health-ingest&user=<id>   with header  X-Catofit-Token: <secret>
 * (recommended, the key then ends up in no access log) or – as before –
 *   POST api/api.php?action=health-ingest&user=<id>&token=<secret>
 *
 * Included by api.php (respond()/fail() are available there).
 */
declare(strict_types=1);

// Part of api.php (included there, after its checks); called directly it would only end in a PHP error.
if (!function_exists('respond')) {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/health-map.php';

// --- User + token -------------------------------------------------------
$user  = isset($_GET['user']) ? (string) $_GET['user'] : '';
$token = isset($_GET['token']) ? (string) $_GET['token']
       : (string) ($_SERVER['HTTP_X_CATOFIT_TOKEN'] ?? '');

if ($user === '' || !is_valid_user($user)) {
    fail('Invalid or missing user ID.', 400, 'invalid_or_missing_user');
}
$profileStore = read_store('profile', 'user', $user);
$expected = (string) ($profileStore['records']['profile']['healthToken'] ?? '');
if ($expected === '') {
    fail('No health token has been set up for this user yet (app → Health import → Apple Health).', 403, 'no_health_token');
}
if ($token === '' || !hash_equals($expected, $token)) {
    fail('Invalid token.', 401, 'invalid_token');
}

// --- Read body -----------------------------------------------------------
$raw = file_get_contents('php://input');
if ($raw === false || $raw === '') {
    fail('Empty request body.', 400, 'empty_body');
}
if (strlen($raw) > 24 * 1024 * 1024) {   // Safety limit; aggregate payloads are KB-sized (use batches).
    fail('Payload too large – turn on "Batch requests" or send shorter periods.', 413, 'payload_too_large');
}
$in = json_decode($raw, true);
if (!is_array($in)) {
    fail('Expected JSON.', 400, 'invalid_json');
}
// Health Auto Export wraps its content under "data"; stay tolerant.
$data = is_array($in['data'] ?? null) ? $in['data'] : $in;

// --- Pure conversion (health-map.php) ------------------------------------
// Health Connect (Android bridge), lean daily format (Shortcuts, own scripts)
// or Health Auto Export payload.
// Session titles in the person's language.
require_once __DIR__ . '/icstz.php';
$lang = person_language($user);
$parsed = hi_is_hcw($data) ? hi_parse_hcw($data, ics_timezone(), $lang)
    : (hi_is_simple($data) ? hi_parse_simple($data, $lang) : hi_parse($data, $lang));
$ingestSource = $parsed['source'] ?? 'apple-health';

// --- health: merge by date (one entry/day; keep user fields) ---
$now = date('c');
$healthOps = [];
if ($parsed['healthByDate']) {
    $store = read_store('health', 'user', $user);
    $byDate = [];
    foreach ($store['records'] as $rec) {
        if (is_array($rec) && !($rec['deleted'] ?? false) && isset($rec['date'])) $byDate[$rec['date']] = $rec;
    }
    foreach ($parsed['healthByDate'] as $date => $fields) {
        $base = $byDate[$date] ?? ['id' => 'h-' . $date, 'date' => $date, 'createdAt' => $now];
        unset($base['rev'], $base['updatedAt']);
        $merged = array_merge($base, $fields);        // device values overwrite; mood/energy/notes stay
        // Set the origin only for new days or days already imported automatically. A day with
        // a different origin (by hand, demo) keeps it – otherwise the app would read its smart-scale
        // muscle mass as an old Apple "Lean Body Mass", i.e. as lean mass.
        $src = (string) ($base['source'] ?? '');
        $merged['source'] = in_array($src, ['', 'apple-health', 'health', 'health-connect'], true) ? $ingestSource : $src;
        $healthOps[] = ['op' => 'upsert', 'record' => $merged];
    }
}

// --- sessions: dedup per hk UUID + against manually logged sessions -------
$sessionOps = [];
$skippedDup = 0;
if ($parsed['newSessions']) {
    $store = read_store('sessions', 'user', $user);
    $existing = array_values(array_filter($store['records'], fn ($r) => is_array($r) && !($r['deleted'] ?? false)));
    foreach ($parsed['newSessions'] as $id => $s) {
        $isReimport = isset($store['records'][$id]);
        if (!$isReimport) {
            foreach ($existing as $ex) {
                if (($ex['date'] ?? '') !== $s['date']) continue;
                if (strncmp((string) ($ex['id'] ?? ''), 'hk-', 3) === 0) continue;
                $dd = abs((float) ($ex['distanceKm'] ?? 0) - (float) ($s['distanceKm'] ?? 0));
                $dt = abs((int) ($ex['durationSec'] ?? 0) - (int) ($s['durationSec'] ?? 0));
                if ($dd < 0.4 && $dt < 120) { $skippedDup++; continue 2; }   // the manual session wins
            }
        }
        if ($isReimport && is_array($store['records'][$id])) {
            $old = $store['records'][$id];
            // Deleted in the app: stays deleted (the bridge resends a rolling 48 h).
            if ($old['deleted'] ?? false) { $skippedDup++; continue; }
            // Sent again: the device's measured values win; what the person added or changed in the app
            // stays – effort, feeling, notes, the link to a planned session, sport, title, and indoors or
            // a temperature set by hand. Before 4.2 the whole record was replaced.
            unset($old['rev'], $old['updatedAt']);
            $measured = array_intersect_key($s, array_flip(['distanceKm', 'durationSec', 'paceSecPerKm', 'avgHr', 'maxHr', 'kcal']));
            $weather = (array_key_exists('indoor', $old) || array_key_exists('tempC', $old)) ? [] : array_intersect_key($s, array_flip(['indoor', 'tempC']));
            $s = array_merge($old, array_filter($measured, fn ($v) => $v !== null), $weather);
        }
        $s['createdAt'] = $store['records'][$id]['createdAt'] ?? $now;
        $sessionOps[] = ['op' => 'upsert', 'record' => $s];
    }
}

// --- cycle: periods (private area of the person; only what the source sends) ---
// Every stretch of bleeding days meets the stored records under the lock under which it is written: an export split
// into several requests must not create two starts (health-map.php hi_cycle_record).
// The answer holds numbers only: how many entries came, how many days were read as bleeding, and what became of them.
$cycle = ['entries' => $parsed['cycleEntries'], 'bleedingDays' => count(array_unique($parsed['flowDays'])), 'new' => 0, 'extended' => 0,
    'waiting' => 0, 'known' => 0, 'byHand' => 0, 'deleted' => 0];
$cycleRuns = hi_flow_runs($parsed['flowDays']);
if ($cycleRuns) {
    apply_ops('cycle', 'user', $user, array_map(static fn(array $run): array => ['op' => 'upsert', 'run' => $run], $cycleRuns),
        static function (array $op, array $store) use ($ingestSource, $now, &$cycle) {
            $why = '';
            $record = hi_cycle_record($op['run'], $store['records'], $ingestSource, $now, $why);
            $cycle[$why]++;
            return $record === null ? 'unchanged' : ['op' => 'upsert', 'record' => $record];
        });
}
$cycle = ['periods' => $cycle['new']] + $cycle;   // the name of this number up to 4.4
unset($cycle['new']);

// --- Write (atomic, with rev) ------------------------------------------
// The counts report what was really stored (v4.2), not what was sent to the store.
$stored = static fn(array $ops, string $area): int => $ops ? count(apply_ops($area, 'user', $user, $ops)['records']) : 0;
$healthStored  = $stored($healthOps, 'health');
$sessionStored = $stored($sessionOps, 'sessions');

respond([
    'ok' => true,
    'received'       => $parsed['received'],
    'health'         => ['days' => $healthStored, 'dates' => array_slice(array_keys($parsed['healthByDate']), 0, 10)],
    'sessions'       => ['imported' => $sessionStored, 'skippedDuplicate' => $skippedDup, 'skippedUnmappedType' => $parsed['skippedUnmappedType']],
    'cycle'          => $cycle,
    'ignoredMetrics' => $parsed['ignoredMetrics'],   // which metric names are not (yet) mapped
    'ignoredFields'  => $parsed['ignoredFields'],    // which top-level fields are not read
    'warnings'       => $parsed['warnings'],
]);

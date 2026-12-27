<?php
/**
 * api.php — lean REST-style API for Cat-O-Fit.
 *
 * Endpoints (all relative to /api/api.php):
 *   GET  ?action=changes&area=<a>&user=<u>&since=<rev>  -> changed records
 *   POST ?action=ops&area=<a>&user=<u>   (body {ops:[…]}) -> apply operations
 *   GET  ?area=<area>               -> logical view (list/object) – debug/compat
 *   GET  ?action=ping              -> API health check (with apiVersion)
 *   GET  ?action=ics&...           -> .ics calendar export (see ics.php)
 *   POST ?action=health-import     -> import an Apple Health export (see health-import.php)
 *   POST ?action=health-ingest     -> automatic health intake (token, see health-ingest.php)
 *   GET  ?action=changes-all&user=<u>&since=<a>:<rev>,… -> changes of several areas at once
 *   GET  ?action=read&user=<u>     -> read access for own tools (token, see read-access.php)
 *   POST ?action=delete-user&user= -> delete a user's data directory (admin session)
 *   POST ?action=login   {user,pin}       -> server session after PIN verification (cookie)
 *   POST ?action=logout                   -> end the session
 *   GET  ?action=session                  -> {user, role} of the current session
 *   POST ?action=set-pin {user,pin,old?}  -> change PIN (own with the old PIN, someone else's as admin)
 *   POST ?action=ics-token {user,rotate?} -> key for calendar links
 *
 * The app is "local-first": the frontend saves locally straight away and
 * syncs in the background. Since v3.0.0 the SERVER is the merge authority:
 * clients send operations, the server assigns a monotonic `rev` per
 * record (see storage.php). Since v3.20.0 the server hands out the private
 * areas (cycle, labs, supplements) only to the signed-in person themselves
 * (see auth.php); all other areas stay in the home-network model.
 */

declare(strict_types=1);

require __DIR__ . '/storage.php';
require __DIR__ . '/auth.php';

/** Version of the interface (docs/API.md). Only raise on incompatible changes. */
const API_VERSION = 1;
/** Additive capabilities (older clients ignore them): bulk fetch, "since" in the ops response,
    field-wise profile writes (op `merge`, v4.2). */
const API_FEATURES = ['changes-all', 'ops-since', 'merge-ops'];

// ---------------------------------------------------------------------------
// Headers: JSON responses, no caching of the dynamic data.
// (Same origin: the app lives on the same Synology -> no CORS needed.)
// ---------------------------------------------------------------------------
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');

/** Uniform JSON response + clean abort. */
function respond(mixed $payload, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Error response in the uniform format. `code` is the stable, machine-readable reason; the app
 * translates it (server.<code> in locales/<lang>/ui.json, placeholders filled from the other
 * fields). The English `error` text is only a fallback for API clients.
 */
function fail(string $message, int $status = 400, ?string $code = null, array $extra = []): never
{
    respond(['ok' => false, 'error' => $message] + ($code !== null ? ['code' => $code] : []) + $extra, $status);
}

// ---------------------------------------------------------------------------
// PHP's own error output never ends up in a response – on every server, not only in the Docker
// image (with Apache on a NAS or `php -S` it is often on): it carries server paths, and it would break
// the JSON. Whatever is not caught further down (a damaged data file at sign-in, in the calendar …)
// still answers in the documented error format; the details go to the server log.
// ---------------------------------------------------------------------------
ini_set('display_errors', '0');
ini_set('log_errors', '1');
/** 500 for a caught exception: the message (it may carry server paths, e.g. in a TypeError) goes to the
    server log, the response names only the code (API.md: "the details go to the server log"). */
function fail_exception(Throwable $e, string $code): never
{
    error_log('Cat-O-Fit API: ' . get_class($e) . ': ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    fail('Server error – the details are in the server log.', 500, $code);
}
/** The documented error answer for an error nobody caught (500, details only in the log). */
function fail_uncaught(string $logLine): void
{
    error_log('Cat-O-Fit API: ' . $logLine);
    if (headers_sent()) {
        return;
    }
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => 'Server error – the details are in the server log.', 'code' => 'server_error']);
}
set_exception_handler(static function (Throwable $e): void {
    fail_uncaught((string) $e);
});
register_shutdown_function(static function (): void {
    $e = error_get_last();
    if ($e !== null && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
        fail_uncaught("{$e['message']} in {$e['file']}:{$e['line']}");
    }
});

// ---------------------------------------------------------------------------
// Optional host check against DNS rebinding: CATOFIT_ALLOWED_HOSTS="nas.local,fit.example.org"
// (without the variable, any host is accepted as before). Loopback is always allowed (health check).
// ---------------------------------------------------------------------------
$allowedHosts = trim((string) (getenv('CATOFIT_ALLOWED_HOSTS') ?: ($_SERVER['CATOFIT_ALLOWED_HOSTS'] ?? '')));
if ($allowedHosts !== '') {
    $reqHost = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $bareHost = (string) preg_replace('/:\d+$/', '', $reqHost);
    $allowed = array_filter(array_map(static fn($h) => strtolower(trim($h)), explode(',', $allowedHosts)));
    $allowed = array_merge($allowed, ['localhost', '127.0.0.1', '[::1]']);
    if (!in_array($reqHost, $allowed, true) && !in_array($bareHost, $allowed, true)) {
        fail('Unknown host.', 421, 'host');
    }
}

/**
 * A query parameter as text (v4.2). Given more than once – literally, percent-encoded or as a list
 * (`name[]=`) – the request is rejected before anything runs: PHP keeps the LAST value, while a rule
 * that reads the raw query string (the web server's exceptions for links with a key) sees the FIRST,
 * and the two must never disagree about what runs or for whom.
 */
function query_param(string $name): ?string
{
    $seen = 0;
    foreach (explode('&', (string) ($_SERVER['QUERY_STRING'] ?? '')) as $pair) {
        if ($pair === '') {
            continue;
        }
        // Like PHP's own parsing: decoded, leading spaces dropped, `[…]` marks a list.
        $key = ltrim(urldecode(explode('=', $pair, 2)[0]), ' ');
        if ((string) preg_replace('/\[.*$/s', '', $key) === $name) {
            $seen++;
        }
    }
    $value = $_GET[$name] ?? null;
    if ($seen > 1 || is_array($value)) {
        fail("The parameter {$name} may be given only once.", 400, 'invalid_parameter', ['parameter' => $name]);
    }
    return $value === null ? null : (string) $value;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = query_param('action') ?? '';
$area   = query_param('area') ?? '';
$scope  = query_param('scope') === 'family' ? 'family' : 'user';
$user   = query_param('user');

// ---------------------------------------------------------------------------
// Sign-in in front of the app (Docker image, CATOFIT_BASIC_AUTH; the entrypoint sets
// CATOFIT_BASIC_AUTH_ACTIVE): the web server lets the health intake and calendar links with a key
// through without it, because they carry their own key (health-ingest.php and ics.php check it), and
// the container's own health check. PHP checks the action it really runs, so that exception can never
// cover another one. A calendar link without a key is not one of them, not even with an app session.
// ---------------------------------------------------------------------------
$basicAuth = (string) (($_SERVER['CATOFIT_BASIC_AUTH_ACTIVE'] ?? '') ?: (getenv('CATOFIT_BASIC_AUTH_ACTIVE') ?: ''));
$ownKey = $action === 'health-ingest' || ($action === 'ics' && (query_param('token') ?? '') !== '');
if ($basicAuth === '1' && !$ownKey && (string) ($_SERVER['REMOTE_USER'] ?? '') === '') {
    $local = in_array((string) ($_SERVER['REMOTE_ADDR'] ?? ''), ['127.0.0.1', '::1'], true);
    if (!($local && $action === 'ping')) {
        header('WWW-Authenticate: Basic realm="Cat-O-Fit"');
        fail('Please sign in.', 401, 'basic_auth');
    }
}

/** State-changing calls: JSON only and not from foreign sites (CSRF). */
function require_write_request(): void
{
    if (request_cross_site()) {
        fail('Request from another site rejected.', 403, 'origin');
    }
    if (!request_is_json()) {
        fail('Expected Content-Type application/json.', 415, 'content-type');
    }
}

function require_post(string $action, string $method): void
{
    if ($method !== 'POST') {
        fail("{$action} expects POST.", 405, 'method_not_allowed', ['action' => $action, 'expected' => 'POST']);
    }
}

/** Valid session or 401. */
function require_session(): array
{
    $s = current_session();
    if ($s === null) {
        fail('Please sign in – the sign-in at the server is missing or has expired.', 401, 'session');
    }
    return $s;
}

// ---------------------------------------------------------------------------
// Special actions ahead of the generic area API.
// ---------------------------------------------------------------------------
/** Version of the app files next to this API (js/version.js, the single source) – an app that is still running an
    older one reloads before it writes (js/app-update.js, v4.3). null: not readable. */
function app_version(): ?string
{
    $file = __DIR__ . '/../js/version.js';
    $source = is_file($file) ? (string) file_get_contents($file, false, null, 0, 4096) : '';
    return preg_match("/^export const APP_VERSION = '(\d+\.\d+\.\d+)';/m", $source, $m) === 1 ? $m[1] : null;
}

if ($action === 'ping') {
    respond(['ok' => true, 'pong' => true, 'apiVersion' => API_VERSION, 'appVersion' => app_version(), 'features' => API_FEATURES, 'time' => date('c'), 'php' => (string) PHP_MAJOR_VERSION]);
}

if ($action === 'session') {
    $s = current_session();
    respond(['ok' => true, 'user' => $s['user'] ?? null, 'role' => $s['role'] ?? null]);
}

if ($action === 'login') {
    require_post('login', $method);
    require_write_request();
    ensure_bootstrap();
    $body = request_json();
    $uid = (string) ($body['user'] ?? '');
    $pin = (string) ($body['pin'] ?? '');
    if (!is_valid_user($uid)) {
        fail('Invalid user ID.', 400, 'invalid_user');
    }
    $member = family_member($uid);
    if ($member === null) {
        fail('This profile does not exist (any more).', 404, 'unknown');
    }
    if (member_has_pin($member)) {
        $wait = fails_locked($uid);
        if ($wait > 0) {
            fail('Too many failed attempts – please wait a moment.', 429, 'locked', ['retryAfter' => $wait]);
        }
        if (!pin_matches($member, $uid, $pin)) {
            $left = fails_register($uid);
            if ($left > 0) {
                fail('Wrong PIN.', 401, 'pin', ['left' => $left]);
            }
            fail('Too many failed attempts – please wait a moment.', 429, 'locked', ['retryAfter' => fails_locked($uid)]);
        }
        fails_reset($uid);
    }
    $previous = session_token();
    if ($previous !== '') {
        @unlink(session_path($previous));   // switching person in the same browser
    }
    session_create($uid);
    respond([
        'ok' => true, 'user' => $uid,
        'role' => effective_role($member),
        'weakPin' => !member_has_pin($member) || $pin === '0000',
        // An admin without a PIN: the admin rights apply once they have set one (see effective_role()).
        'adminPinRequired' => ($member['role'] ?? 'user') === 'admin' && !member_has_pin($member),
    ]);
}

if ($action === 'logout') {
    require_post('logout', $method);
    require_write_request();
    session_end();
    respond(['ok' => true]);
}

if ($action === 'set-pin') {
    require_post('set-pin', $method);
    require_write_request();
    $session = require_session();
    $body = request_json();
    $uid = (string) ($body['user'] ?? '');
    $pin = (string) ($body['pin'] ?? '');
    if (!is_valid_user($uid)) {
        fail('Invalid user ID.', 400, 'invalid_user');
    }
    $member = family_member($uid);
    if ($member === null) {
        fail('This profile does not exist (any more).', 404, 'unknown');
    }
    $self = $session['user'] === $uid;
    if ($self) {
        // Change one's own PIN only with the current one (guards against someone else's open session on a shared device).
        if (member_has_pin($member)) {
            $wait = fails_locked($uid);
            if ($wait > 0) {
                fail('Too many failed attempts – please wait a moment.', 429, 'locked', ['retryAfter' => $wait]);
            }
            if (!pin_matches($member, $uid, (string) ($body['old'] ?? ''))) {
                $left = fails_register($uid);
                fail('The current PIN is wrong.', 401, 'pin', ['left' => $left]);
            }
        }
    } elseif ($session['role'] !== 'admin') {
        fail("Only an admin can set another person's PIN.", 403, 'admin');
    }
    if (!valid_new_pin($pin)) {
        fail('The PIN needs 4 to 8 digits and must not be 0000.', 400, 'weak');
    }
    set_member_pin_hash($uid, pin_hash($uid, $pin));
    fails_reset($uid);
    // End the other sessions of this person (the current one stays).
    sessions_delete_user($uid, $self ? $session['token'] : null);
    respond(['ok' => true]);
}

if ($action === 'ics-token') {
    require_post('ics-token', $method);
    require_write_request();
    $session = require_session();
    $body = request_json();
    $uid = (string) ($body['user'] ?? '');
    if (!is_valid_user($uid) || family_member($uid) === null) {
        fail('This profile does not exist (any more).', 404, 'unknown');
    }
    if ($session['user'] !== $uid && $session['role'] !== 'admin') {
        fail('Only an admin can create calendar links for other people.', 403, 'admin');
    }
    try {
        respond(['ok' => true, 'token' => ics_token($uid, !empty($body['rotate']))]);
    } catch (Throwable $e) {
        fail_exception($e, 'server_error');
    }
}

if ($action === 'ics') {
    // The calendar export sets its own headers (text/calendar) -> hand over here.
    require __DIR__ . '/ics.php';
    exit;
}

if ($action === 'foodfacts') {
    // Open Food Facts nutrition proxy with local cache (see foodfacts.php).
    require __DIR__ . '/foodfacts.php';
    exit;
}

if ($action === 'health-import') {
    require_post('health-import', $method);
    // File upload (multipart) – only from the app itself with a valid login.
    if (request_cross_site()) {
        fail('Request from another site rejected.', 403, 'origin');
    }
    $session = require_session();
    require __DIR__ . '/health-import.php';
    exit;
}

if ($action === 'health-ingest') {
    // Automatic, incremental health intake (app "Health Auto Export", via token).
    require_post('health-ingest', $method);
    require __DIR__ . '/health-ingest.php';
    exit;
}

if ($action === 'read') {
    // Read access for own tools (via key, off by default; see read-access.php).
    if ($method !== 'GET') {
        fail('read expects GET.', 405, 'method_not_allowed', ['action' => 'read', 'expected' => 'GET']);
    }
    require __DIR__ . '/read-access.php';
    exit;
}

if ($action === 'delete-user') {
    require_post('delete-user', $method);
    require_write_request();
    $session = require_session();
    if ($session['role'] !== 'admin') {
        fail('Only an admin can delete members.', 403, 'admin');
    }
    if ($user === null || !is_valid_user($user)) {
        fail('Invalid or missing user ID.', 400, 'invalid_or_missing_user');
    }
    try {
        delete_user($user);
        // Every session of the deleted person ends – except the caller's own when deleting
        // themself: "reset the app" deletes the others and the family afterwards with that session
        // (it ends anyway once the family no longer holds the person, see current_session()).
        sessions_delete_user($user, $user === $session['user'] ? $session['token'] : null);
        fails_reset($user);
        respond(['ok' => true, 'deleted' => $user]);
    } catch (Throwable $e) {
        fail_exception($e, 'delete_failed');
    }
}

// ---------------------------------------------------------------------------
// Bulk fetch: changes of several areas of one person in ONE response (instead of one
// request per area – when on the move every latency counts 13 times).
//   GET ?action=changes-all&user=<id>&since=sessions:120,health:55,plans:0
// Only the named areas; same rules as the single fetch: private areas
// exist only with the person's own session – otherwise they appear under "locked". Response:
//   { ok, revs: {area: rev}, changes: {area: [records]}, locked: [areas] }
// The single fetch (?area=…&action=changes) stays unchanged; "ping" reports the capability.
// ---------------------------------------------------------------------------
if ($action === 'changes-all') {
    if ($method !== 'GET') {
        fail('changes-all expects GET.', 405, 'method_not_allowed', ['action' => 'changes-all', 'expected' => 'GET']);
    }
    ensure_bootstrap();
    if ($user === null || !is_valid_user($user)) {
        fail('Invalid or missing user ID.', 400, 'invalid_or_missing_user');
    }
    $since = [];
    foreach (explode(',', (string) ($_GET['since'] ?? '')) as $pair) {
        if (preg_match('/^([a-z]+):(\d{1,12})$/', trim($pair), $m) && is_valid_area($m[1], 'user')) {
            $since[$m[1]] = (int) $m[2];
        }
    }
    if (!$since) {
        fail('Parameter "since" is missing (e.g. since=sessions:0,health:0).', 400, 'missing_since');
    }
    $sess = current_session();
    $own = $sess !== null && ($sess['user'] ?? null) === $user;
    $revs = [];
    $changes = [];
    $locked = [];
    try {
        foreach ($since as $a => $rev) {
            if (in_array($a, PRIVATE_AREAS, true) && !$own) { $locked[] = $a; continue; }
            $res = changes_since($a, 'user', $user, $rev);
            $revs[$a] = $res['rev'];
            if ($res['records']) $changes[$a] = $res['records'];
        }
    } catch (Throwable $e) {
        fail_exception($e, 'server_error');
    }
    respond(['ok' => true, 'revs' => (object) $revs, 'changes' => (object) $changes, 'locked' => $locked]);
}

// ---------------------------------------------------------------------------
// Area API (operations/changes, per user or family-wide).
// ---------------------------------------------------------------------------
// Ensure the one-off migration of old single-user data to the first family.
ensure_bootstrap();

if ($area === '') {
    fail('Parameter "area" or "action" is missing.', 400, 'missing_area');
}
if (!is_valid_area($area, $scope)) {
    fail("Unknown area: {$area}", 404, 'unknown_area', ['area' => $area]);
}
// A person's areas need a valid person – a client error (400), not a server error.
if ($scope === 'user' && ($user === null || !is_valid_user($user))) {
    fail('Invalid or missing user ID.', 400, 'invalid_or_missing_user');
}

// Private areas: only the signed-in person may read and write them.
if ($scope === 'user' && in_array($area, PRIVATE_AREAS, true)) {
    $session = require_session();
    if ($user === null || $session['user'] !== $user) {
        fail('This area is private.', 403, 'private');
    }
}

try {
    // Fetch incremental changes: ?action=changes&since=<rev>
    if ($action === 'changes') {
        if ($method !== 'GET') {
            fail('changes expects GET.', 405, 'method_not_allowed', ['action' => 'changes', 'expected' => 'GET']);
        }
        $since = isset($_GET['since']) ? max(0, (int) $_GET['since']) : 0;
        $res = changes_since($area, $scope, $user, $since);
        $records = $scope === 'family' ? array_map('public_family_record', $res['records']) : $res['records'];
        respond(['ok' => true, 'area' => $area, 'rev' => $res['rev'], 'records' => $records]);
    }

    // Apply operations: ?action=ops  (body {ops:[…]})
    if ($action === 'ops') {
        require_post('ops', $method);
        require_write_request();
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            fail('Empty request body.', 400, 'empty_body');
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded) || !isset($decoded['ops']) || !is_array($decoded['ops'])) {
            fail('Expected {"ops": [...]}.', 400, 'invalid_ops');
        }
        if (count($decoded['ops']) > 2000) {
            fail('Too many operations in one batch.', 413, 'too_many_ops');
        }
        // A number JSON cannot hold (1e400 decodes to INF) could not be stored afterwards.
        if (json_encode($decoded['ops']) === false) {
            fail('The operations contain a value that cannot be stored (e.g. an infinite number).', 400, 'invalid_ops');
        }
        $guard = null;
        if ($scope === 'family') {
            $session = current_session();
            $guard = static fn(array $op, array $store) => family_guard($op, $store, $session);
        }
        $res = apply_ops($area, $scope, $user, $decoded['ops'], $guard);
        $records = $scope === 'family' ? array_map('public_family_record', $res['records']) : $res['records'];
        $out = ['ok' => true, 'area' => $area, 'rev' => $res['rev'], 'records' => $records];
        if (!empty($res['rejected'])) {
            $out['rejected'] = array_map('family_rejection', $res['rejected']);
        }
        // Optional (additive): with {"since": <rev>} all changes since that rev come back as well –
        // own and others'. The follow-up fetch is then unnecessary.
        if (isset($decoded['since']) && is_int($decoded['since']) && $decoded['since'] >= 0) {
            $ch = changes_since($area, $scope, $user, $decoded['since']);
            $out['changes'] = ['rev' => $ch['rev'], 'records' => $scope === 'family' ? array_map('public_family_record', $ch['records']) : $ch['records']];
        }
        respond($out);
    }

    // Debug/compatibility: logical view of an area.
    if ($method === 'GET') {
        $data = load_area($area, $scope, $user);
        if ($scope === 'family' && is_object($data) && isset($data->members) && is_array($data->members)) {
            $data->members = array_map(static fn($m) => public_family_record((array) $m), $data->members);
        }
        respond(['ok' => true, 'area' => $area, 'data' => $data]);
    }

    fail('Unknown action. Use ?action=changes (GET) or ?action=ops (POST).', 400, 'unknown_action');
} catch (Throwable $e) {
    fail_exception($e, 'server_error');
}

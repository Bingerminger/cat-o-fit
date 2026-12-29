<?php
/**
 * test-api.php — tests the real API over HTTP against a PHP server of its own with
 * an empty temp data directory (never touches real data): server session after
 * PIN verification, private areas, protection against foreign sites (CSRF), family rules,
 * PIN hashes in responses, calendar keys, health-import limits, host list.
 *
 *   php tools/test-api.php
 *
 * Exit code 0 = all green, 1 = at least one failure. Also runs in CI (.github/workflows/ci.yml).
 */
declare(strict_types=1);

$root = realpath(__DIR__ . '/..');
$tmp = sys_get_temp_dir() . '/catofit-api-test-' . getmypid();
@mkdir($tmp . '/api', 0775, true);
@mkdir($tmp . '/data', 0775, true);
foreach (glob($root . '/api/*.php') as $f) {
    copy($f, $tmp . '/api/' . basename($f));
}
// Server texts (calendar, import titles) come from locales/<lang>/server.json.
@mkdir($tmp . '/locales', 0775, true);
copy($root . '/locales/languages.json', $tmp . '/locales/languages.json');
foreach (glob($root . '/locales/*/server.json') as $f) {
    @mkdir($tmp . '/locales/' . basename(dirname($f)), 0775, true);
    copy($f, $tmp . '/locales/' . basename(dirname($f)) . '/server.json');
}

function rrmdir(string $dir): void {
    foreach (glob($dir . '/{,.}*', GLOB_BRACE) ?: [] as $f) {
        if (in_array(basename($f), ['.', '..'], true)) continue;
        if (is_dir($f)) rrmdir($f); else @unlink($f);
    }
    @rmdir($dir);
}

// Find a free port and start the server (with host list for the DNS rebinding test).
$probe = stream_socket_server('tcp://127.0.0.1:0');
$port = (int) substr(strrchr(stream_socket_get_name($probe, false), ':'), 1);
fclose($probe);
// Without a TZ setting: calendar in Europe/Berlin as before (DOC-25, see test-ics.php).
$env = array_merge(getenv(), ['CATOFIT_ALLOWED_HOSTS' => 'nas.local', 'TZ' => '', 'CATOFIT_TZ' => '']);
$proc = proc_open([PHP_BINARY, '-S', "127.0.0.1:{$port}", '-t', $tmp], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, $tmp, $env);
register_shutdown_function(static function () use ($proc, $tmp) {
    if (is_resource($proc)) { proc_terminate($proc); proc_close($proc); }
    rrmdir($tmp);
});
$base = "http://127.0.0.1:{$port}/api/api.php";

/** HTTP request; $jar = cookie store of a simulated browser. */
function http(string $method, string $query, ?array $json = null, array &$jar = [], array $headers = [], ?string $raw = null, ?string $ctype = null): array {
    global $base;
    $h = $headers;
    if ($json !== null) { $raw = json_encode($json); $ctype ??= 'application/json'; }
    if ($ctype !== null) $h[] = "Content-Type: {$ctype}";
    if ($jar) $h[] = 'Cookie: ' . implode('; ', array_map(static fn($k, $v) => "{$k}={$v}", array_keys($jar), $jar));
    $ctx = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $h), 'content' => $raw ?? '', 'ignore_errors' => true, 'timeout' => 20]]);
    $body = @file_get_contents($base . $query, false, $ctx);
    $status = 0; $cookies = [];
    foreach ($http_response_header ?? [] as $line) {
        if (preg_match('#^HTTP/\S+ (\d+)#', $line, $m)) $status = (int) $m[1];
        if (stripos($line, 'Set-Cookie:') === 0) {
            $cookies[] = $line;
            if (preg_match('/^Set-Cookie:\s*([^=]+)=([^;]*)/i', $line, $c)) {
                if ($c[2] === '' || stripos($line, 'expires=Thu, 01 Jan 1970') !== false) unset($jar[$c[1]]); else $jar[$c[1]] = $c[2];
            }
        }
    }
    return ['status' => $status, 'json' => json_decode((string) $body, true), 'body' => (string) $body, 'cookies' => $cookies];
}

$pass = 0; $fail = 0;
function check(string $name, bool $cond, $got = null): void {
    global $pass, $fail;
    if ($cond) { $pass++; echo "  OK  $name\n"; }
    else { $fail++; echo "  FAILED  $name" . ($got !== null ? "  (got: " . json_encode($got, JSON_UNESCAPED_UNICODE) . ")" : "") . "\n"; }
}
$H = static fn(string $id, string $pin) => hash('sha256', "catofit:{$id}:{$pin}");

// Server ready?
$ready = false;
for ($i = 0; $i < 50 && !$ready; $i++) { usleep(100000); $none = []; $ready = (http('GET', '?action=ping', null, $none)['json']['ok'] ?? false) === true; }
if (!$ready) { echo "Test server does not start.\n"; exit(1); }

$nobody = [];
$r = http('GET', '?action=ping', null, $nobody);
check('ping returns apiVersion', ($r['json']['apiVersion'] ?? null) === 1, $r['json']);

// --- Initial setup: the first admin person may be created without a session ---
$setup = http('POST', '?action=ops&area=family&scope=family', ['ops' => [
    ['op' => 'upsert', 'record' => ['id' => 'u-a', '_kind' => 'member', 'name' => 'Admin', 'role' => 'admin', 'createdAt' => '2026-01-01T00:00:00Z', 'pinHash' => $H('u-a', '2468')]],
]], $nobody);
check('Initial setup: admin created without a session', $setup['status'] === 200 && empty($setup['json']['rejected']), $setup['json']);
$late = http('POST', '?action=ops&area=family&scope=family', ['ops' => [
    ['op' => 'upsert', 'record' => ['id' => 'u-x', '_kind' => 'member', 'name' => 'Fremd', 'role' => 'admin', 'pinHash' => $H('u-x', '1111')]],
]], $nobody);
check('Afterwards: new member without an admin session rejected', count($late['json']['rejected'] ?? []) === 1, $late['json']);
check('… with a code (the app translates it) and an English reason', ($late['json']['rejected'][0]['code'] ?? '') === 'admin_add_member'
    && str_starts_with((string) ($late['json']['rejected'][0]['reason'] ?? ''), 'Only an admin'), $late['json']['rejected'] ?? null);

$fam = http('GET', '?action=changes&area=family&scope=family&since=0', null, $nobody);
$raw = $fam['body'];
check('Family response without PIN hash', !str_contains($raw, $H('u-a', '2468')));
$ua = null;
foreach ($fam['json']['records'] ?? [] as $rec) if (($rec['id'] ?? '') === 'u-a') $ua = $rec;
check('Family response: hasPin + placeholder', ($ua['hasPin'] ?? null) === true && ($ua['pinHash'] ?? null) === 'server', $ua);

// --- Sign-in ---
$admin = [];
$bad = http('POST', '?action=login', ['user' => 'u-a', 'pin' => '0000'], $admin);
check('Wrong PIN → 401 code pin', $bad['status'] === 401 && ($bad['json']['code'] ?? '') === 'pin', $bad['json']);
$r = http('POST', '?action=login', ['user' => '../x', 'pin' => '1'], $nobody);
check('Invalid user ID → 400 code invalid_user (English text)', $r['status'] === 400 && ($r['json']['code'] ?? '') === 'invalid_user'
    && ($r['json']['error'] ?? '') === 'Invalid user ID.', $r['json']);
$r = http('GET', '?action=login', null, $nobody);
check('Wrong method → 405 code method_not_allowed with action/expected', $r['status'] === 405 && ($r['json']['code'] ?? '') === 'method_not_allowed'
    && ($r['json']['action'] ?? '') === 'login' && ($r['json']['expected'] ?? '') === 'POST', $r['json']);
$r = http('GET', '?area=gibtsnicht&user=u-a', null, $nobody);
check('Unknown area → 404 code unknown_area with area', $r['status'] === 404 && ($r['json']['code'] ?? '') === 'unknown_area' && ($r['json']['area'] ?? '') === 'gibtsnicht', $r['json']);
$ok = http('POST', '?action=login', ['user' => 'u-a', 'pin' => '2468'], $admin);
check('Correct PIN → session', $ok['status'] === 200 && isset($admin['catofit_sid']), $ok['json']);
$cookieLine = implode(' ', $ok['cookies']);
check('Cookie: HttpOnly + SameSite=Strict', stripos($cookieLine, 'httponly') !== false && stripos($cookieLine, 'samesite=strict') !== false, $cookieLine);
$sess = http('GET', '?action=session', null, $admin);
check('session names the person', ($sess['json']['user'] ?? null) === 'u-a' && ($sess['json']['role'] ?? null) === 'admin', $sess['json']);

// Admin creates a member (start PIN 0000 as hash) – allowed with a session.
$add = http('POST', '?action=ops&area=family&scope=family', ['ops' => [
    ['op' => 'upsert', 'record' => ['id' => 'u-k', '_kind' => 'member', 'name' => 'Kind', 'role' => 'user', 'createdAt' => '2026-01-02T00:00:00Z', 'pinHash' => $H('u-k', '0000')]],
]], $admin);
check('Admin session: member created', $add['status'] === 200 && empty($add['json']['rejected']), $add['json']);

// An admin without a PIN (e.g. after a full backup restored on a new server) has a member's rights until
// they set one (4.2) – their own PIN needs no old one.
http('POST', '?action=ops&area=family&scope=family', ['ops' => [
    ['op' => 'upsert', 'record' => ['id' => 'u-n', '_kind' => 'member', 'name' => 'Neu', 'role' => 'admin', 'createdAt' => '2026-01-03T00:00:00Z']],
]], $admin);
$noPin = [];
$r = http('POST', '?action=login', ['user' => 'u-n', 'pin' => ''], $noPin);
check('admin without a PIN: signs in, but as a member, and is told to set a PIN', $r['status'] === 200 && ($r['json']['role'] ?? '') === 'user'
    && ($r['json']['adminPinRequired'] ?? null) === true, $r['json']);
$r = http('POST', '?action=ops&area=family&scope=family', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'u-z', '_kind' => 'member', 'name' => 'Z', 'role' => 'admin']]]], $noPin);
check('… no admin action before the PIN', ($r['json']['rejected'][0]['code'] ?? '') === 'admin_add_member', $r['json']);
$r = http('POST', '?action=set-pin', ['user' => 'u-n', 'pin' => '8642'], $noPin);
check('… sets their own PIN without an old one', $r['status'] === 200, $r['json']);
$r = http('GET', '?action=session', null, $noPin);
check('… and has the admin rights from then on', ($r['json']['role'] ?? '') === 'admin', $r['json']);
http('POST', '?action=ops&area=family&scope=family', ['ops' => [['op' => 'delete', 'id' => 'u-n']]], $admin);

// --- Private areas ---
$w = http('POST', '?action=ops&area=labs&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'l1', 'analyte' => 'ferritin', 'value' => 40]]]], $admin);
check('Own private area: write', $w['status'] === 200, $w['json']);
$r = http('GET', '?area=labs&user=u-a', null, $nobody);
check('Private area without a session → 401', $r['status'] === 401 && ($r['json']['code'] ?? '') === 'session', $r['json']);
$kid = [];
http('POST', '?action=login', ['user' => 'u-k', 'pin' => '0000'], $kid);
$r = http('GET', '?action=changes&area=labs&user=u-a&since=0', null, $kid);
check('Session of another person cannot read → 403', $r['status'] === 403 && ($r['json']['code'] ?? '') === 'private', $r['json']);
$r = http('GET', '?action=changes&area=cycle&user=u-k&since=0', null, $admin);
check('Not even the admin person → 403', $r['status'] === 403, $r['json']);
$r = http('GET', '?action=changes&area=health&user=u-k&since=0', null, $nobody);
check('Non-private areas work without a session as before', $r['status'] === 200, $r['json']);

// --- Protection against foreign sites (CSRF) ---
$r = http('POST', '?action=ops&area=diary&user=u-a', null, $admin, [], '{"ops":[]}', 'text/plain');
check('ops with text/plain → 415', $r['status'] === 415, $r['json']);
$r = http('POST', '?action=ops&area=diary&user=u-a', ['ops' => []], $admin, ['Sec-Fetch-Site: cross-site']);
check('ops from a foreign site → 403', $r['status'] === 403 && ($r['json']['code'] ?? '') === 'origin', $r['json']);
$r = http('POST', '?action=delete-user&user=u-k', [], $nobody);
check('delete-user without a session → 401', $r['status'] === 401, $r['json']);
$r = http('POST', '?action=delete-user&user=u-a', [], $kid);
check('delete-user as a member → 403', $r['status'] === 403, $r['json']);
$r = http('POST', '?action=health-import', null, $nobody, [], 'x', 'multipart/form-data; boundary=zz');
check('health-import without a session → 401', $r['status'] === 401, $r['json']);

// --- Family rules ---
$r = http('POST', '?action=ops&area=family&scope=family', ['ops' => [
    ['op' => 'upsert', 'record' => ['id' => 'u-k', '_kind' => 'member', 'name' => 'Kind', 'role' => 'admin', 'pinHash' => $H('u-k', '9999')]],
]], $kid);
check('A member cannot make themselves admin', count($r['json']['rejected'] ?? []) === 1, $r['json']);
$r = http('POST', '?action=ops&area=family&scope=family', ['ops' => [
    ['op' => 'upsert', 'record' => ['id' => 'u-k', '_kind' => 'member', 'name' => 'Lena', 'role' => 'user', 'pinHash' => $H('u-k', '9999')]],
]], $kid);
check('Name change works, a foreign PIN hash is ignored', empty($r['json']['rejected']) && !str_contains($r['body'], $H('u-k', '9999')), $r['json']);
$relog = []; $rr = http('POST', '?action=login', ['user' => 'u-k', 'pin' => '0000'], $relog);
check('… the PIN stays the old one', $rr['status'] === 200, $rr['json']);
check('Default PIN is reported as weak', ($rr['json']['weakPin'] ?? null) === true, $rr['json']);

// --- Changing the PIN ---
$r = http('POST', '?action=set-pin', ['user' => 'u-k', 'pin' => '1357', 'old' => '1111'], $kid);
check('Own PIN with wrong old PIN → 401', $r['status'] === 401, $r['json']);
$r = http('POST', '?action=set-pin', ['user' => 'u-k', 'pin' => '0000', 'old' => '0000'], $kid);
check('0000 as new PIN → 400 weak', $r['status'] === 400 && ($r['json']['code'] ?? '') === 'weak', $r['json']);
$r = http('POST', '?action=set-pin', ['user' => 'u-a', 'pin' => '1357'], $kid);
check('PIN of another person as a member → 403', $r['status'] === 403, $r['json']);
$r = http('POST', '?action=set-pin', ['user' => 'u-k', 'pin' => '1357', 'old' => '0000'], $kid);
check('Own PIN with correct old PIN → ok', $r['status'] === 200, $r['json']);
$r = http('GET', '?action=session', null, $relog);
check('Other sessions of the person ended', is_array($r['json']) && array_key_exists('user', $r['json']) && $r['json']['user'] === null, $r['json']);
$r = http('POST', '?action=set-pin', ['user' => 'u-k', 'pin' => '8642'], $admin);
check('Admin sets the PIN of a member without the old one → ok', $r['status'] === 200, $r['json']);

// --- Failed-attempt lockout ---
$locker = [];
for ($i = 0; $i < 4; $i++) http('POST', '?action=login', ['user' => 'u-k', 'pin' => '0001'], $locker);
$r = http('POST', '?action=login', ['user' => 'u-k', 'pin' => '0001'], $locker);
check('Fifth failed attempt → 429 locked', $r['status'] === 429 && ($r['json']['code'] ?? '') === 'locked', $r['json']);
$r = http('POST', '?action=login', ['user' => 'u-k', 'pin' => '8642'], $locker);
check('Even the correct PIN has to wait out the pause', $r['status'] === 429, $r['json']);

// --- Calendar keys ---
http('POST', '?action=ops&area=events&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'e1', 'name' => 'Stadtlauf', 'date' => '2026-10-10', 'location' => 'Dresden']]]], $admin);
$t = http('POST', '?action=ics-token', ['user' => 'u-a'], $admin);
$token = (string) ($t['json']['token'] ?? '');
check('ics-token for the own person', preg_match('/^[0-9a-f]{48}$/', $token) === 1, $t['json']);
$r = http('GET', "?action=ics&scope=race&id=e1&user=u-a&token={$token}", null, $nobody);
check('Calendar link with key → .ics', $r['status'] === 200 && str_contains($r['body'], 'BEGIN:VCALENDAR'), $r['status']);
check('Without a TZ setting the calendar zone stays Europe/Berlin (existing subscriptions unchanged)', str_contains($r['body'], "TZID:Europe/Berlin\r\n") && str_contains($r['body'], 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU'), substr($r['body'], 0, 300));
$r = http('GET', '?action=ics&scope=race&id=e1&user=u-a&token=' . str_repeat('0', 48), null, $nobody);
check('Wrong key → 403', $r['status'] === 403, $r['status']);
// Language of the calendar: own choice → instance default → German for instances from before v4.0.0 → English.
$icsBody = static function () use ($token, $nobody): string {
    $n = $nobody;
    return http('GET', "?action=ics&scope=race&id=e1&user=u-a&token={$token}", null, $n)['body'];
};
$setLang = static function (?string $person, ?string $instance) use ($admin): void {
    $a = $admin;
    // `replace` sets the whole profile – an `upsert` would keep the language chosen before (v4.3).
    http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'replace', 'records' => [['id' => 'profile', 'name' => 'Admin', 'settings' => $person ? ['language' => $person] : []]]]]], $a);
    http('POST', '?action=ops&area=family&scope=family', ['ops' => [['op' => 'upsert', 'record' => ['id' => '__settings', '_kind' => 'settings'] + ($instance ? ['language' => $instance] : [])]]], $a);
};
http('POST', '?action=ops&area=events&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'e1', 'name' => 'Stadtlauf', 'date' => '2026-10-10', 'location' => 'Dresden', 'distanceType' => 'HM', 'distanceKm' => 21.0975, 'priority' => 'A']]]], $admin);
$b = $icsBody();
check('Calendar: instance from before v4.0.0 (members, no language) → German as before', str_contains($b, "CATEGORIES:Wettkampf\r\n")
    && str_contains($b, 'Distanz: HM (21\\,1 km)') && str_contains($b, 'Priorität: A') && str_contains($b, 'DESCRIPTION:Morgen Wettkampf: Stadtlauf')
    && str_contains($b, 'X-WR-CALNAME:Catofit Training'), $b);
$r = http('GET', '?action=ics&scope=race&id=e1&user=u-a&token=' . str_repeat('0', 48), null, $nobody);
check('… also the error message of an invalid link', str_contains($r['body'], 'Dieser Kalender-Link ist nicht (mehr) gültig'), $r['body']);
$setLang('en', null);
$b = $icsBody();
check('Calendar: person with English → English labels and decimal point', str_contains($b, "CATEGORIES:Race\r\n")
    && str_contains($b, 'Distance: HM (21.1 km)') && str_contains($b, 'Priority: A') && str_contains($b, 'DESCRIPTION:Race tomorrow: Stadtlauf')
    && !str_contains($b, 'Wettkampf'), $b);
$setLang('de', 'en');
check('Calendar: own choice (German) before the instance default (English)', str_contains($icsBody(), "CATEGORIES:Wettkampf\r\n"));
$setLang(null, 'en');
check('Calendar: without an own choice the instance default applies', str_contains($icsBody(), "CATEGORIES:Race\r\n"));
$setLang('fr', 'en');
check('Calendar: person with French → French labels, decimal comma', str_contains($b = $icsBody(), "CATEGORIES:Course\r\n") && str_contains($b, '(21\\,1 km)'), $b);
$setLang('xx', 'en');
check('Calendar: unsupported language → the instance default', str_contains($icsBody(), "CATEGORIES:Race\r\n"));
// 4.1: the person's distance unit – miles in the race distance.
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'profile', 'name' => 'Admin', 'settings' => ['language' => 'en', 'distanceUnit' => 'mi']]]]], $admin);
check('Calendar: person on miles → race distance in miles', str_contains($b = $icsBody(), 'Distance: HM (13.11 mi)'), $b);
$setLang('xx', 'en');   // back to the state the next checks expect
// 4.4: the time of a single appointment – local, before and after the clocks change; without a time the default of the type.
$match = static fn(string $id, string $date, ?string $time): array => ['id' => $id, 'date' => $date, 'time' => $time, 'type' => 'match', 'title' => 'Match', 'targetDurationMin' => 120, 'fixed' => true, 'status' => 'geplant'];
http('POST', '?action=ops&area=plans&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'p-ics', 'eventId' => 'e1', 'units' => [
    $match('m1', '2027-03-21', '14:00'), $match('m2', '2027-04-04', '11:30'), $match('m3', '2027-04-11', null)]]]]], $admin);
$b = http('GET', "?action=ics&scope=event&id=e1&user=u-a&token={$token}", null, $nobody)['body'];
check('Calendar: a match starts at its time and lasts as planned', str_contains($b, "DTSTART;TZID=Europe/Berlin:20270321T140000\r\nDURATION:PT120M\r\n")
    && str_contains($b, "DTSTART;TZID=Europe/Berlin:20270404T113000\r\n") && str_contains($b, "DTSTART;TZID=Europe/Berlin:20270411T180000\r\n"), $b);
http('POST', '?action=ops&area=plans&user=u-a', ['ops' => [['op' => 'delete', 'id' => 'p-ics']]], $admin);
$r = http('POST', '?action=ics-token', ['user' => 'u-a'], $kid);
check('Key of another person as a member → 403', $r['status'] === 403 || $r['status'] === 401, $r['json']);
$r = http('POST', '?action=ics-token', ['user' => 'u-a', 'rotate' => true], $admin);
$renewed = (string) ($r['json']['token'] ?? '');
check('Renewed key: a different one', preg_match('/^[0-9a-f]{48}$/', $renewed) === 1 && $renewed !== $token, $r['json']);
$r = http('GET', "?action=ics&scope=race&id=e1&user=u-a&token={$token}", null, $nobody);
check('… the old link no longer works', $r['status'] === 403 && !str_contains($r['body'], 'VCALENDAR'), $r['status']);
$r = http('GET', "?action=ics&scope=race&id=e1&user=u-a&token={$renewed}", null, $nobody);
check('… the new one does', $r['status'] === 200 && str_contains($r['body'], 'BEGIN:VCALENDAR'), $r['status']);

// --- Host list (DNS rebinding) ---
$r = http('GET', '?action=ping', null, $nobody, ['Host: evil.example']);
check('Foreign host → 421', $r['status'] === 421, $r['json']);
$r = http('GET', '?action=ping', null, $nobody, ['Host: nas.local']);
check('Allowed host → 200', $r['status'] === 200, $r['json']);

// --- Health import: an implausibly heavily packed archive is rejected ---
if (class_exists('ZipArchive')) {
    $zipPath = $tmp . '/bomb.zip';
    $zip = new ZipArchive();
    $zip->open($zipPath, ZipArchive::CREATE);
    $zip->addFromString('apple_health_export/export.xml', '<HealthData>' . str_repeat(' ', 40 * 1024 * 1024) . '</HealthData>');
    $zip->close();
    $bnd = 'catofitgrenze';
    $body = "--{$bnd}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"export.zip\"\r\nContent-Type: application/zip\r\n\r\n" . file_get_contents($zipPath) . "\r\n--{$bnd}--\r\n";
    $r = http('POST', '?action=health-import', null, $admin, [], $body, "multipart/form-data; boundary={$bnd}");
    check('ZIP with an extreme compression ratio → 413', $r['status'] === 413, $r['json']);
} else {
    echo "  --  ZIP test skipped (ZipArchive missing)\n";
}

// --- Health intake: lean daily format of a Shortcuts template (MKT-01) ---
$hkToken = str_repeat('ab', 24);
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'profile', 'name' => 'Admin', 'healthToken' => $hkToken]]]], $admin);
$r = http('POST', '?action=health-ingest&user=u-a', ['date' => '2026-09-29', 'weight' => '72,4', 'restingHr' => 52], $nobody, ["X-Catofit-Token: {$hkToken}"]);
check('Shortcuts format is accepted', $r['status'] === 200 && ($r['json']['health']['days'] ?? 0) === 1, $r['json']);
$r = http('GET', '?area=health&user=u-a', null, $admin);
$day = array_values(array_filter($r['json']['data'] ?? [], fn ($x) => ($x['date'] ?? '') === '2026-09-29'))[0] ?? [];
check('… and ends up as a daily value (72.4 kg, resting heart rate 52)', ($day['weight'] ?? null) == 72.4 && ($day['restingHr'] ?? null) == 52, $day);
$r = http('POST', '?action=health-ingest&user=u-a', ['date' => '2026-09-29', 'weight' => 72], $nobody, ['X-Catofit-Token: falsch']);
check('… only with the correct key', $r['status'] === 401, $r['status']);
// A day with a different origin (here: demo scale) keeps it – otherwise its muscle mass
// would be read in the app as an old Apple "Lean Body Mass" and thus as lean mass.
http('POST', '?action=ops&area=health&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'h-scale', 'date' => '2026-09-27', 'source' => 'demo', 'muscleMass' => 28.2]]]], $admin);
http('POST', '?action=health-ingest&user=u-a', ['date' => '2026-09-27', 'weight' => 72.1], $nobody, ["X-Catofit-Token: {$hkToken}"]);
http('POST', '?action=health-ingest&user=u-a', ['date' => '2026-09-26', 'weight' => 72.3], $nobody, ["X-Catofit-Token: {$hkToken}"]);
$r = http('GET', '?area=health&user=u-a', null, $admin);
$byDate = [];
foreach ($r['json']['data'] ?? [] as $x) $byDate[$x['date'] ?? ''] = $x;
check('Auto import into a day of a different origin: origin and muscle mass are kept', ($byDate['2026-09-27']['source'] ?? '') === 'demo' && ($byDate['2026-09-27']['muscleMass'] ?? null) == 28.2 && ($byDate['2026-09-27']['weight'] ?? null) == 72.1, $byDate['2026-09-27'] ?? null);
check('… a new day comes from Apple Health', ($byDate['2026-09-26']['source'] ?? '') === 'apple-health', $byDate['2026-09-26'] ?? null);

// --- Cycle day by day (4.5): one send per day with the last two days, as the automatic exports do ---
$cycleOf = static function () use (&$admin): array {
    $out = array_values(array_filter(http('GET', '?area=cycle&user=u-a', null, $admin)['json']['data'] ?? [], static fn($x) => empty($x['_kind']) && isset($x['startDate'])));
    usort($out, static fn($a, $b) => strcmp($a['startDate'], $b['startDate']));
    return $out;
};
$cycleClear = static function () use (&$admin): void { http('POST', '?action=ops&area=cycle&user=u-a', ['ops' => [['op' => 'replace', 'records' => []]]], $admin); };
$day = static fn(int $n): string => gmdate('Y-m-d', gmmktime(12, 0, 0, 3, 1 + $n, 2022));   // years before the other tests of this file
$send = static fn(array $body) => http('POST', '?action=health-ingest&user=u-a', $body, $nobody, ["X-Catofit-Token: {$hkToken}"]);
$ways = [
    'cycleTracking' => static fn(array $days): array => ['data' => ['cycleTracking' => array_map(static fn($d) => ['start' => "{$d} 00:00:00 +0100", 'end' => "{$d} 23:59:59 +0100", 'name' => 'Menstrual Flow', 'value' => 'Medium'], $days)]],
    'metrics' => static fn(array $days): array => ['data' => ['metrics' => [['name' => 'menstrual_flow', 'data' => array_map(static fn($d) => ['date' => "{$d} 00:00:00 +0100", 'value' => 'medium'], $days)]]]],
    'Health Connect, flow per day' => static fn(array $days): array => ['app_version' => '1', 'menstruation_flow' => array_map(static fn($d) => ['flow' => 2, 'time' => "{$d}T08:00:00Z"], $days)],
    'Shortcuts' => static fn(array $days): array => ['days' => array_map(static fn($d) => ['date' => $d, 'menstrualFlow' => 'medium'], $days)],
];
// (Tombstones of one round would hold back the next: each round is in months of its own.)
$offset = 0; $wrong = [];
foreach ($ways as $way => $body) foreach ([5, 6, 7, 9] as $len) {
    $cycleClear();
    $offset += 60;
    foreach ([0, 28] as $cycleNo) for ($i = 0; $i < $len; $i++) $send($body($i ? [$day($offset + $cycleNo + $i - 1), $day($offset + $cycleNo + $i)] : [$day($offset + $cycleNo)]));
    $got = array_map(static fn($x) => [$x['startDate'], $x['periodLength']], $cycleOf());
    if ($got !== [[$day($offset), $len], [$day($offset + 28), $len]]) $wrong["{$way}, {$len} days"] = $got;
}
check('two periods of 5, 6, 7 and 9 days sent day by day are two entries of that length, on every way', $wrong === [], $wrong);
$cycleClear(); $offset += 60;
for ($i = 0; $i < 7; $i++) $r = $send(['app_version' => '1', 'menstruation_period' => [['start_time' => $day($offset) . 'T08:00:00Z', 'end_time' => $day($offset + $i) . 'T08:00:00Z']]]);
check('Health Connect: a period whose end grows day by day', array_map(static fn($x) => [$x['startDate'], $x['periodLength']], $cycleOf()) === [[$day($offset), 7]]
    && ($r['json']['cycle'] ?? null) === ['periods' => 0, 'entries' => 1, 'bleedingDays' => 7, 'extended' => 1, 'waiting' => 0, 'known' => 0, 'byHand' => 0, 'deleted' => 0], [$cycleOf(), $r['json']]);
$r = http('GET', '?area=cycle&user=u-a', null, $admin); $id = $cycleOf()[0]['id'] ?? '';
http('POST', '?action=ops&area=cycle&user=u-a', ['ops' => [['op' => 'delete', 'id' => $id]]], $admin);
$r = $send($ways['cycleTracking']([$day($offset + 5), $day($offset + 6)]));
check('… deleted in the app it stays deleted', $cycleOf() === [] && ($r['json']['cycle']['deleted'] ?? null) === 1, [$cycleOf(), $r['json']]);
$offset += 60; $cycleClear();
$r = $send(['data' => ['cycleTracking' => [['start' => $day($offset) . ' 00:00:00 +0100', 'end' => $day($offset) . ' 23:59:59 +0100', 'name' => 'Sexual Activity', 'value' => 'Unprotected'],
    ['start' => $day($offset) . ' 00:00:00 +0100', 'end' => $day($offset) . ' 23:59:59 +0100', 'name' => 'Pregnancy Test Result', 'value' => 'Positive']], 'symptoms' => []]]);
$files = ''; foreach (glob($tmp . '/data/users/u-a/*') ?: [] as $f) if (is_file($f)) $files .= file_get_contents($f);
check('other entries of the cycle tracking are neither stored nor named in the answer', $r['status'] === 200 && $cycleOf() === [] && !preg_match('/sexual|unprotected|pregnan|positive/i', $r['body'] . $files)
    && ($r['json']['ignoredFields'] ?? null) === ['symptoms'] && ($r['json']['cycle']['entries'] ?? null) === 2 && ($r['json']['cycle']['bleedingDays'] ?? null) === 0, $r['body']);

// --- Bulk fetch and "since" in the ops response (FE-26) ---
$r = http('GET', '?action=ping', null, $nobody);
check('ping reports bulk fetch and since (API version stays 1)', ($r['json']['apiVersion'] ?? null) === 1 && in_array('changes-all', $r['json']['features'] ?? [], true) && in_array('ops-since', $r['json']['features'] ?? [], true), $r['json']);
$r = http('GET', '?action=changes-all&user=u-a&since=' . rawurlencode('sessions:0,health:0,labs:0'), null, $admin);
check('changes-all: several areas in one response, private ones with an own session', $r['status'] === 200
    && isset($r['json']['revs']['sessions'], $r['json']['revs']['labs']) && ($r['json']['locked'] ?? null) === [] && !empty($r['json']['changes']['health']), $r['json']);
$r = http('GET', '?action=changes-all&user=u-a&since=' . rawurlencode('sessions:0,labs:0,cycle:0'), null, $nobody);
check('… without a session: private areas locked, the rest delivered', $r['status'] === 200
    && ($r['json']['locked'] ?? []) === ['labs', 'cycle'] && isset($r['json']['revs']['sessions']) && !isset($r['json']['revs']['labs']), $r['json']);
$r = http('GET', '?action=changes-all&user=u-a&since=' . rawurlencode('gibtsnicht:0'), null, $admin);
check('… unknown areas do not count (400 without a valid area)', $r['status'] === 400, $r['json']);
$before = http('GET', '?action=changes&area=sessions&user=u-a&since=0', null, $admin)['json']['rev'] ?? 0;
http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'fremd-1', 'date' => '2026-09-20']]]], $admin);
$r = http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'eigen-1', 'date' => '2026-09-21']]], 'since' => $before], $admin);
$ids = array_column($r['json']['changes']['records'] ?? [], 'id');
check('ops with since: response also contains the foreign change', in_array('fremd-1', $ids, true) && in_array('eigen-1', $ids, true) && ($r['json']['changes']['rev'] ?? 0) === ($r['json']['rev'] ?? -1), $r['json']['changes'] ?? null);
$r = http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'eigen-2', 'date' => '2026-09-22']]]], $admin);
check('ops without since: response as before', !isset($r['json']['changes']), array_keys($r['json'] ?? []));

// --- Nutrition lookup: only for a signed-in person with the switch on (4.2), only valid GTINs go out ---
$r = http('GET', '?action=foodfacts&q=' . rawurlencode('Haferflocken'), null, $nobody);
check('Food lookup without a session → 401 session, nothing asked', $r['status'] === 401 && ($r['json']['code'] ?? '') === 'session', [$r['status'], $r['json']]);
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'merge', 'record' => ['id' => 'profile', 'settings' => ['foodLookup' => false]]]]], $admin);
$r = http('GET', '?action=foodfacts&q=' . rawurlencode('Haferflocken'), null, $admin);
check('Food lookup with the switch off → disabled, nothing asked', ($r['json']['found'] ?? null) === false && ($r['json']['disabled'] ?? null) === true, $r['json']);
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'merge', 'record' => ['id' => 'profile', 'settings' => ['foodLookup' => true]]]]], $admin);
$r = http('GET', '?action=foodfacts&code=' . rawurlencode('4006381333932'), null, $admin);
check('Barcode with a wrong check digit is rejected without a lookup', ($r['json']['found'] ?? null) === false && ($r['json']['error'] ?? '') === 'Invalid barcode', $r['json']);
$r = http('GET', '?action=foodfacts&code=' . rawurlencode('../../etc/passwd'), null, $admin);
check('… nonsense in the code parameter likewise', ($r['json']['found'] ?? null) === false && isset($r['json']['error']), $r['json']);

// --- Read access for own tools (MKT-15): off by default, read-only, nothing private ---
$r = http('GET', '?action=read&user=u-a', null, $nobody, ['X-Catofit-Token: ' . str_repeat('cd', 24)]);
check('Read access: without an enabled key → 401', $r['status'] === 401, $r['json']);
$readTok = str_repeat('cd', 24);
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'profile', 'name' => 'Admin', 'healthToken' => $hkToken, 'readToken' => $readTok, 'maxHr' => 188]]]], $admin);
http('POST', '?action=ops&area=labs&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'lab-r', 'analyte' => 'ferritin', 'value' => 40, 'date' => '2026-09-01']]]], $admin);
$r = http('GET', '?action=read&user=u-a&areas=' . rawurlencode('sessions,labs,cycle') . '&from=2026-09-21', null, $nobody, ["X-Catofit-Token: {$readTok}"]);
$data = $r['json']['data'] ?? [];
check('Read access: with the key the own sessions (starting at from)', $r['status'] === 200 && isset($data['sessions'])
    && !in_array('2026-09-20', array_column($data['sessions'], 'date'), true) && in_array('eigen-1', array_column($data['sessions'], 'id'), true), $r['json']);
check('… labs and cycle not even on request', !isset($data['labs']) && !isset($data['cycle']) && !str_contains($r['body'], 'ferritin'), array_keys($data));
check('… profile without keys', ($r['json']['profile']['maxHr'] ?? null) === 188 && !str_contains($r['body'], $hkToken) && !str_contains($r['body'], $readTok), $r['json']['profile'] ?? null);
$r = http('GET', '?action=read&user=u-a', null, $nobody, ['X-Catofit-Token: ' . str_repeat('ab', 24)]);
check('… wrong key → 401', $r['status'] === 401, $r['json']);
$r = http('POST', '?action=read&user=u-a', ['x' => 1], $nobody, ["X-Catofit-Token: {$readTok}"]);
check('… read-only (POST → 405)', $r['status'] === 405, $r['json']);
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'profile', 'name' => 'Admin', 'healthToken' => $hkToken, 'readToken' => null]]]], $admin);
$r = http('GET', '?action=read&user=u-a', null, $nobody, ["X-Catofit-Token: {$readTok}"]);
check('… disabled → the old key stops working immediately', $r['status'] === 401, $r['json']);

// --- Android: Health Connect via a bridge app (MKT-02, MKT-19) ---
$hc = ['app_version' => '1.4.0',
    'weight' => [['kilograms' => 71.8, 'time' => '2026-09-25T05:00:00Z']],
    'exercise' => [['type' => 'RUNNING', 'start_time' => '2026-09-25T16:00:00Z', 'end_time' => '2026-09-25T16:45:00Z', 'duration_seconds' => 2700, 'distance_meters' => 8000]],
    'heart_rate' => [['bpm' => 148, 'time' => '2026-09-25T16:20:00Z']],
    'menstruation_period' => [['start_time' => '2026-09-10T06:00:00Z', 'end_time' => '2026-09-13T06:00:00Z']]];
$r1 = http('POST', '?action=health-ingest&user=u-a', $hc, $nobody, ["X-Catofit-Token: {$hkToken}"]);
$r2 = http('POST', '?action=health-ingest&user=u-a', $hc, $nobody, ["X-Catofit-Token: {$hkToken}"]);   // the bridge sends a rolling 48 h
check('Health Connect: daily value, session and period accepted', $r1['status'] === 200 && ($r1['json']['sessions']['imported'] ?? 0) === 1 && ($r1['json']['cycle']['periods'] ?? 0) === 1, $r1['json']);
check('… a repeated submission creates no duplicates', ($r2['json']['cycle']['periods'] ?? -1) === 0, $r2['json']);
$s = http('GET', '?area=sessions&user=u-a', null, $admin);
$hcs = array_values(array_filter($s['json']['data'] ?? [], fn ($x) => ($x['source'] ?? '') === 'health-connect'));
check('… one session with average HR, origin Health Connect', count($hcs) === 1 && ($hcs[0]['avgHr'] ?? null) === 148 && ($hcs[0]['date'] ?? '') === '2026-09-25', $hcs);
check('… title in the language of the person (here: instance default, English)', ($hcs[0]['title'] ?? '') === 'Run (Health Connect)', $hcs[0]['title'] ?? null);
// What the person adds in the app survives the next resend (4.2): effort, notes, the planned link, indoors.
$own = array_merge($hcs[0], ['rpe' => 6, 'notes' => 'windig', 'plannedId' => 'u-plan', 'type' => 'tempo', 'indoor' => true]);
unset($own['rev'], $own['updatedAt']);
http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'upsert', 'record' => $own]]], $admin);
http('POST', '?action=health-ingest&user=u-a', $hc, $nobody, ["X-Catofit-Token: {$hkToken}"]);
$s = http('GET', '?area=sessions&user=u-a', null, $admin);
$again = array_values(array_filter($s['json']['data'] ?? [], fn ($x) => ($x['id'] ?? '') === $hcs[0]['id']))[0] ?? [];
check('… resent: the device values stay, effort/notes/link/sport/indoors added in the app too',
    ($again['rpe'] ?? null) === 6 && ($again['notes'] ?? '') === 'windig' && ($again['plannedId'] ?? null) === 'u-plan'
    && ($again['type'] ?? '') === 'tempo' && ($again['indoor'] ?? null) === true && ($again['avgHr'] ?? null) === 148, $again);
http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'delete', 'id' => $hcs[0]['id']]]], $admin);
http('POST', '?action=health-ingest&user=u-a', $hc, $nobody, ["X-Catofit-Token: {$hkToken}"]);
$s = http('GET', '?area=sessions&user=u-a', null, $admin);
check('… deleted in the app: a resend does not bring it back',
    !array_filter($s['json']['data'] ?? [], fn ($x) => ($x['id'] ?? '') === $hcs[0]['id'] && !($x['deleted'] ?? false)), $s['json']['data'] ?? null);
$c = http('GET', '?area=cycle&user=u-a', null, $admin);
$per = array_values(array_filter($c['json']['data'] ?? [], fn ($x) => ($x['startDate'] ?? '') === '2026-09-10'));
check('… period in the private cycle area (4 days)', count($per) === 1 && ($per[0]['periodLength'] ?? null) === 4, $c['json']['data'] ?? null);

// --- Sign out ---
http('POST', '?action=logout', [], $admin);
$r = http('GET', '?area=labs&user=u-a', null, $admin);
check('No access after signing out', $r['status'] === 401, $r['json']);

// --- The only admin person has forgotten the PIN: tool for the server (DOC-10) ---
@mkdir($tmp . '/tools', 0775, true);
copy($root . '/tools/reset-pin.php', $tmp . '/tools/reset-pin.php');
$again = [];
http('POST', '?action=login', ['user' => 'u-a', 'pin' => '2468'], $again);   // open session that has to end
exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($tmp . '/tools/reset-pin.php') . ' Admin 0000 2>&1', $o1, $c1);
check('reset-pin: 0000 is rejected', $c1 === 1, implode(' ', $o1));
exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($tmp . '/tools/reset-pin.php') . ' Admin 1357 2>&1', $o2, $c2);
check('reset-pin: new PIN set', $c2 === 0, implode(' ', $o2));
$r = http('GET', '?area=labs&user=u-a', null, $again);
check('reset-pin: existing sessions of the person ended', $r['status'] === 401, $r['status']);
$fresh = [];
$r = http('POST', '?action=login', ['user' => 'u-a', 'pin' => '2468'], $fresh);
check('reset-pin: old PIN no longer valid', $r['status'] === 401, $r['json']);
$r = http('POST', '?action=login', ['user' => 'u-a', 'pin' => '1357'], $fresh);
check('reset-pin: sign-in with the new PIN', $r['status'] === 200, $r['json']);
$ctx = stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 5]]);
$webBody = @file_get_contents("http://127.0.0.1:{$port}/tools/reset-pin.php?x=1", false, $ctx);
check('reset-pin does not run over the web (403, no output)', str_contains((string) ($http_response_header[0] ?? ''), ' 403') && $webBody === '', $http_response_header[0] ?? null);

// --- Field-wise profile writes (op `merge`, v4.2) -------------------------
$r = http('GET', '?action=ping', null, $nobody);
check('ping announces merge-ops', in_array('merge-ops', $r['json']['features'] ?? [], true), $r['json']['features'] ?? null);
// The version of the app files next to the API (js/version.js, the single source) – older apps reload (v4.3).
check('ping without readable app files: no version', array_key_exists('appVersion', $r['json'] ?? []) && $r['json']['appVersion'] === null, $r['json']);
@mkdir($tmp . '/js');
file_put_contents($tmp . '/js/version.js', "/* APP_VERSION = '0.0.1' in a comment */\nexport const APP_VERSION = '9.8.7';\n");
$r = http('GET', '?action=ping', null, $nobody);
check('ping names the app version the server hands out', ($r['json']['appVersion'] ?? null) === '9.8.7', $r['json']);
http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'replace', 'records' => [['id' => 'profile', 'name' => 'Admin', 'heightCm' => 179, 'birthYear' => 1990, 'settings' => ['distanceUnit' => 'km', 'accent' => 'teal']]]]]], $admin);
$r = http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'merge', 'record' => ['id' => 'profile', 'weightKg' => 71, 'targetWeightKg' => null, 'settings' => ['showVoice' => false]]]]], $admin);
$p = $r['json']['records'][0] ?? [];
check('merge: given fields set, others kept', ($p['weightKg'] ?? null) === 71 && ($p['heightCm'] ?? null) === 179 && ($p['birthYear'] ?? null) === 1990 && ($p['name'] ?? null) === 'Admin', $p);
check('merge: settings combined per key', ($p['settings'] ?? null) === ['distanceUnit' => 'km', 'accent' => 'teal', 'showVoice' => false], $p['settings'] ?? null);
check('merge: null clears a field', array_key_exists('targetWeightKg', $p) && $p['targetWeightKg'] === null, $p);
check('merge: server sets rev and updatedAt', is_int($p['rev'] ?? null) && !empty($p['updatedAt']), $p);
$r = http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'merge', 'record' => ['id' => 's1', 'note' => 'x']]]], $admin);
check('merge: only for the profile', empty($r['json']['records']) && (($r['json']['rejected'][0]['code'] ?? '') === 'merge_not_allowed'), $r['json']);
$r = http('POST', '?action=ops&area=family&scope=family', ['ops' => [['op' => 'merge', 'record' => ['id' => 'u-a', 'role' => 'user']]]], $admin);
$fam = http('GET', '?action=changes&area=family&scope=family&since=0', null, $admin);
$role = null;
foreach ($fam['json']['records'] ?? [] as $rec) if (($rec['id'] ?? '') === 'u-a') $role = $rec['role'] ?? null;
check('merge: never on family records (roles stay)', $role === 'admin' && !empty($r['json']['rejected']), ['role' => $role, 'resp' => $r['json']]);

// --- Whole-profile writes of older apps (v4.3) -----------------------------
// Up to v4.1 the app sent the whole profile as `upsert` – from a device that had not fetched it yet that was
// only what this device knew. The server keeps every field such a write does not carry.
$profileOps = static fn(array $ops) => http('POST', '?action=ops&area=profile&user=u-a', ['ops' => $ops], $admin);
$profileOps([['op' => 'replace', 'records' => [['id' => 'profile', 'name' => 'Admin', 'heightCm' => 179, 'settings' => ['accent' => 'teal', 'distanceUnit' => 'km']]]]]);
$r = $profileOps([['op' => 'upsert', 'record' => ['id' => 'profile', 'updatedAt' => '2026-01-01T00:00:00Z', 'settings' => ['showVoice' => true]]]]);
$p = $r['json']['records'][0] ?? [];
check('older app: a profile it has not fetched wipes nothing', ($p['heightCm'] ?? null) === 179 && ($p['name'] ?? null) === 'Admin', $p);
check('older app: settings it does not know stay, its own arrive', ($p['settings'] ?? null) === ['accent' => 'teal', 'distanceUnit' => 'km', 'showVoice' => true], $p['settings'] ?? null);
$r = $profileOps([['op' => 'upsert', 'record' => ['id' => 'profile', 'heightCm' => 180, 'settings' => []]]]);
$p = $r['json']['records'][0] ?? [];
check('older app: a changed field arrives, empty settings empty nothing', ($p['heightCm'] ?? null) === 180 && count($p['settings'] ?? []) === 3, $p);
$r = $profileOps([['op' => 'upsert', 'record' => ['id' => 'a/b', 'heightCm' => 1]]]);
check('older app: an invalid id is still named as such', (($r['json']['rejected'][0]['code'] ?? '') === 'invalid_id'), $r['json']);
$r = $profileOps([['op' => 'replace', 'records' => [['id' => 'profile', 'name' => 'Restored']]]]);
$p = $r['json']['records'][0] ?? [];
check('replace sets exactly the given profile (restore)', ($p['name'] ?? null) === 'Restored' && !isset($p['heightCm']) && !isset($p['settings']), $p);
$r = $profileOps([['op' => 'delete', 'id' => 'profile'], ['op' => 'upsert', 'record' => ['id' => 'profile', 'name' => 'Admin']]]);
$p = $r['json']['records'][1] ?? [];
check('a deleted profile starts afresh', ($p['name'] ?? null) === 'Admin' && !isset($p['deleted']), $r['json']);
// Only the profile: every other area keeps `upsert` = the whole record.
http('POST', '?action=ops&area=diary&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'd-w', 'a' => 1, 'b' => 2]]]], $admin);
$r = http('POST', '?action=ops&area=diary&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'd-w', 'a' => 3]]]], $admin);
check('other areas: upsert still replaces the whole record', !array_key_exists('b', $r['json']['records'][0] ?? ['b' => 1]), $r['json']);

// --- One value per parameter (v4.2) ---------------------------------------
// A rule that reads the raw query string sees the first `action`, PHP the last – both must never
// disagree about what runs. Twice, percent-encoded or as a list: rejected before anything happens.
foreach ([
    'twice' => '?action=ping&action=changes-all&user=u-a&since=sessions:0',
    'percent-encoded name' => '?action=ping&%61ction=changes-all&user=u-a&since=sessions:0',
    'list' => '?action[]=changes-all&user=u-a&since=sessions:0',
    'list after a value' => '?action=ping&action[]=x',
    'area as a list' => '?action=changes&area[]=sessions&user=u-a&since=0',
    'user twice' => '?action=changes&area=sessions&user=u-a&user=u-x&since=0',
] as $label => $q) {
    $r = http('GET', $q, null, $admin);
    check("parameter {$label}: 400 invalid_parameter", $r['status'] === 400 && ($r['json']['code'] ?? '') === 'invalid_parameter', [$r['status'], $r['json']]);
}
$ctx = stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 5]]);
foreach (['foodfacts.php?code=x', 'read-access.php', 'health-ingest.php', 'health-import.php', 'ics.php'] as $part) {
    $body = (string) @file_get_contents("http://127.0.0.1:{$port}/api/{$part}", false, $ctx);
    check("api/{$part} called directly: 404 without a PHP error", str_contains((string) ($http_response_header[0] ?? ''), ' 404') && !preg_match('/Fatal|Warning|Uncaught|\/api\//', $body), [$http_response_header[0] ?? null, substr($body, 0, 120)]);
}

// --- Sign-in in front of the app (CATOFIT_BASIC_AUTH, Docker) --------------
// The web server lets the health intake through without the sign-in; PHP checks the action it
// really runs. php -S cannot sign in, so here every request counts as "not signed in".
$probe = stream_socket_server('tcp://127.0.0.1:0');
$port2 = (int) substr(strrchr(stream_socket_get_name($probe, false), ':'), 1);
fclose($probe);
$proc2 = proc_open([PHP_BINARY, '-S', "127.0.0.1:{$port2}", '-t', $tmp], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes2, $tmp, array_merge($env, ['CATOFIT_BASIC_AUTH_ACTIVE' => '1']));
$base1 = $base;
$base = "http://127.0.0.1:{$port2}/api/api.php";
$ready2 = false;
for ($i = 0; $i < 50 && !$ready2; $i++) { usleep(100000); $none = []; $ready2 = http('GET', '?action=ping', null, $none)['status'] > 0; }
$none = [];
$r = http('GET', '?action=ping', null, $none);
check('sign-in active: the local health check (ping) still answers', $r['status'] === 200, [$r['status'], $r['json']]);
$r = http('GET', '?action=changes-all&user=u-a&since=sessions:0', null, $none);
check('sign-in active: another action without sign-in → 401', $r['status'] === 401 && ($r['json']['code'] ?? '') === 'basic_auth', [$r['status'], $r['json']]);
$r = http('POST', '?action=ops&area=sessions&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 's-x']]]], $none);
check('sign-in active: writing without sign-in → 401', $r['status'] === 401, [$r['status'], $r['json']]);
$r = http('GET', '?action=health-ingest&action=changes-all&user=u-a&since=sessions:0', null, $none);
check('sign-in active: health-ingest plus a second action → 400, no data', $r['status'] === 400 && !isset($r['json']['changes']), [$r['status'], $r['json']]);
$r = http('POST', '?action=health-ingest&user=u-a', ['data' => []], $none, ['X-Catofit-Token: wrong']);
check('sign-in active: the health intake itself is reached (its key decides)', in_array($r['status'], [400, 401, 403], true) && ($r['json']['code'] ?? '') !== 'basic_auth', [$r['status'], $r['json']]);
// Calendar links carry a personal key, calendars cannot sign in (v4.4): the key opens the calendar, and nothing else.
$link = '?action=ics&scope=race&id=e1&user=u-a';
$lang = static function (string $code) use (&$base, $base1, $admin): void {   // u-a's language, set through the server without the sign-in
    [$here, $base, $jar] = [$base, $base1, $admin];
    http('POST', '?action=ops&area=profile&user=u-a', ['ops' => [['op' => 'upsert', 'record' => ['id' => 'profile', 'settings' => ['language' => $code]]]]], $jar);
    $base = $here;
};
$lang('fr');
$key = trim((string) file_get_contents($tmp . '/data/users/u-a/.ics-token'));
$r = http('GET', "{$link}&token={$key}", null, $none);
check('sign-in active: a calendar link with its key → the calendar', $r['status'] === 200 && str_contains($r['body'], 'BEGIN:VCALENDAR'), [$r['status'], substr($r['body'], 0, 120)]);
$wrong = http('GET', "{$link}&token=" . str_repeat('0', 48), null, $none);
check('sign-in active: a wrong key → 403, no calendar', $wrong['status'] === 403 && !str_contains($wrong['body'], 'VCALENDAR'), [$wrong['status'], $wrong['body']]);
$other = http('GET', '?action=ics&scope=race&id=e1&user=u-nobody&token=' . str_repeat('0', 48), null, $none);
check('sign-in active: the answer to a wrong key does not say whether the person exists', $other['status'] === $wrong['status'] && $other['body'] === $wrong['body'], [$wrong['body'], $other['body']]);
$r = http('GET', "{$link}&token={$key}", null, $none);
check('sign-in active: … with the right key the calendar is in the person\'s language', str_contains($r['body'], "CATEGORIES:Course\r\n"), substr($r['body'], 0, 400));
$lang('en');
foreach (['' => 'without a key', '&token=' => 'with an empty key'] as $q => $what) {
    $r = http('GET', $link . $q, null, $none);
    check("sign-in active: a calendar link {$what} → 401", $r['status'] === 401 && ($r['json']['code'] ?? '') === 'basic_auth', [$r['status'], $r['body']]);
    $cookie = $admin;
    $r = http('GET', $link . $q, null, $cookie);
    check("sign-in active: … {$what}, also with a session of the app → 401", $r['status'] === 401 && ($r['json']['code'] ?? '') === 'basic_auth', [$r['status'], $r['body']]);
}
foreach (['?action=changes-all&user=u-a&since=events:0', '?action=ICS&scope=race&id=e1&user=u-a', '?area=events&user=u-a', '?action=read&user=u-a'] as $q) {
    $r = http('GET', "{$q}&token={$key}", null, $none);
    check("sign-in active: the calendar key opens nothing else ({$q}) → 401", $r['status'] === 401 && ($r['json']['code'] ?? '') === 'basic_auth', [$r['status'], $r['body']]);
}
foreach (['&action=changes-all&since=events:0', '&%61ction=changes-all', '&user=u-k', '&token=' . str_repeat('0', 48), '&token[]=x', '&id=e2'] as $q) {
    $r = http('GET', "{$link}&token={$key}{$q}", null, $none);
    check("sign-in active: calendar link with a second value ({$q}) → 400, no data", $r['status'] === 400 && ($r['json']['code'] ?? '') === 'invalid_parameter' && !str_contains($r['body'], 'VCALENDAR'), [$r['status'], $r['body']]);
}
$base = $base1;
proc_terminate($proc2); proc_close($proc2);

// --- Nothing is lost silently, errors keep their format (v4.2) -------------
$bad = [
    ['op' => 'upsert', 'record' => ['id' => 5]],
    ['op' => 'upsert', 'record' => ['id' => 'a/b']],
    ['op' => 'upsert', 'record' => ['name' => 'no id']],
    ['op' => 'upsert', 'record' => 'text'],
    ['record' => ['id' => 'x1']],
    'just a string',
    ['op' => 'patch', 'record' => ['id' => 'x2']],
    ['op' => 'delete', 'id' => 7],
    ['op' => 'replace', 'records' => 'text'],
    ['op' => 'upsert', 'record' => ['id' => 'ok-1', 'name' => 'valid']],
];
$r = http('POST', '?action=ops&area=checklist&user=u-a', ['ops' => $bad], $nobody);
check('invalid ops: the valid one is stored', count($r['json']['records'] ?? []) === 1 && ($r['json']['records'][0]['id'] ?? '') === 'ok-1', $r['json']);
check('invalid ops: every other one comes back in rejected', count($r['json']['rejected'] ?? []) === 9, $r['json']['rejected'] ?? null);
foreach (['?action=changes&area=checklist&since=0', '?action=changes&area=checklist&user=..%2Fx&since=0', '?action=changes&area=checklist&user=' . str_repeat('a', 65) . '&since=0', '?area=checklist'] as $q) {
    $r = http('GET', $q, null, $nobody);
    check("missing or invalid person → 400 ({$q})", $r['status'] === 400 && ($r['json']['code'] ?? '') === 'invalid_or_missing_user', [$r['status'], $r['json']]);
}
$r = http('POST', '?action=ops&area=checklist&user=u-a', null, $nobody, [], '{"ops":[{"op":"upsert","record":{"id":"inf","v":1e400}}]}', 'application/json');
check('a number JSON cannot hold → 400, nothing stored', $r['status'] === 400 && ($r['json']['code'] ?? '') === 'invalid_ops', [$r['status'], $r['json']]);
// Damaged files: every entry point still answers in the error format (JSON), never with a PHP error.
$famFile = $tmp . '/data/family/family.json';
$famBackup = (string) file_get_contents($famFile);
file_put_contents($famFile, substr($famBackup, 0, (int) (strlen($famBackup) / 2)));
$jar = [];
$r = http('POST', '?action=login', ['user' => 'u-a', 'pin' => '1357'], $jar);
check('damaged family.json: login answers JSON, no PHP error', is_array($r['json']) && ($r['json']['ok'] ?? null) === false && $r['status'] >= 500 && !preg_match('/Fatal|Uncaught|\/data\//', $r['body']), [$r['status'], substr($r['body'], 0, 160)]);
$r = http('GET', '?action=session', null, $fresh);
check('damaged family.json: session answers JSON', is_array($r['json']) && !preg_match('/Fatal|Uncaught/', $r['body']), [$r['status'], substr($r['body'], 0, 160)]);
file_put_contents($famFile, $famBackup);
foreach (glob($tmp . '/data/family/family.json.corrupt-*') ?: [] as $f) @unlink($f);
$evFile = $tmp . '/data/users/u-a/events.json';
if (is_file($evFile)) {
    $evBackup = (string) file_get_contents($evFile);
    file_put_contents($evFile, substr($evBackup, 0, (int) (strlen($evBackup) / 2)));
    $raw = (string) @file_get_contents("http://127.0.0.1:{$port}/api/api.php?action=ics&scope=event&id=e1&user=u-a", false, stream_context_create(['http' => ['ignore_errors' => true, 'header' => 'Cookie: ' . implode('; ', array_map(static fn($k, $v) => "{$k}={$v}", array_keys($fresh), $fresh))]]));
    check('damaged events.json: calendar answers without a PHP error', !preg_match('/Fatal|Uncaught|\/data\//', $raw), substr($raw, 0, 160));
    $r = http('GET', '?action=changes&area=events&user=u-a&since=0', null, $fresh);
    check('damaged events.json: 500 server_error, the details only in the log (4.2)', $r['status'] === 500
        && ($r['json']['code'] ?? '') === 'server_error' && !isset($r['json']['detail']) && !str_contains((string) ($r['json']['error'] ?? ''), 'events'), $r['json']);
    file_put_contents($evFile, $evBackup);
    foreach (glob($evFile . '.corrupt-*') ?: [] as $f) @unlink($f);
}

// --- Reset the app: the admin deletes themself, then the family (v4.2) -----
// (last block: it empties the instance; $fresh = the session signed in with the new PIN above)
$r = http('POST', '?action=delete-user&user=u-a', [], $fresh);
check('reset: the admin deletes their own data', $r['status'] === 200, [$r['status'], $r['json']]);
$r = http('GET', '?action=session', null, $fresh);
check('reset: their own session stays for the rest of the reset', ($r['json']['user'] ?? null) === 'u-a', $r['json']);
$r = http('POST', '?action=ops&area=family&scope=family', ['ops' => [['op' => 'replace', 'records' => []]]], $fresh);
check('reset: then the family can be emptied', $r['status'] === 200 && empty($r['json']['rejected']), $r['json']);
$r = http('GET', '?action=session', null, $fresh);
check('reset: with the family gone, the session ends', ($r['json']['user'] ?? null) === null, $r['json']);

// --- Result --------------------------------------------------------------
echo "\napi: {$pass} ok, {$fail} failed\n";
exit($fail === 0 ? 0 : 1);

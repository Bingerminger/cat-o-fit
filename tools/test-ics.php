<?php
/**
 * test-ics.php — time zone of the calendar files (api/icstz.php).
 *
 *   php tools/test-ics.php
 *
 * Before v3.21.0 ics.php hard-coded TZID=Europe/Berlin, even when the container ran with a
 * different TZ – outside Central Europe, appointments ended up shifted by hours in the
 * calendar. Existing subscriptions in Europe/Berlin must not change as a result.
 * Exit code 0 = all green, 1 = at least one failure. Also runs in CI.
 */
declare(strict_types=1);

require __DIR__ . '/../api/icstz.php';
require __DIR__ . '/../api/i18n.php';

$pass = 0;
$fail = 0;
function check(string $name, bool $cond, $got = null): void
{
    global $pass, $fail;
    if ($cond) { $pass++; echo "  ok  {$name}\n"; return; }
    $fail++;
    echo "  XX  {$name}" . ($got !== null ? ' → ' . json_encode($got, JSON_UNESCAPED_UNICODE) : '') . "\n";
}
function withEnv(array $vars, callable $fn)
{
    $old = [];
    foreach ($vars as $k => $v) { $old[$k] = getenv($k); putenv($v === null ? $k : "{$k}={$v}"); }
    try { return $fn(); } finally {
        foreach ($old as $k => $v) putenv($v === false ? $k : "{$k}={$v}");
    }
}

// --- Which zone? ---------------------------------------------------------
check('without a setting: Europe/Berlin as before', withEnv(['CATOFIT_TZ' => null, 'TZ' => null], 'ics_timezone') === 'Europe/Berlin');
check('TZ from the environment (Docker)', withEnv(['CATOFIT_TZ' => null, 'TZ' => 'America/New_York'], 'ics_timezone') === 'America/New_York');
check('CATOFIT_TZ takes precedence', withEnv(['CATOFIT_TZ' => 'Europe/Vienna', 'TZ' => 'UTC'], 'ics_timezone') === 'Europe/Vienna');
check('nonsensical setting → Europe/Berlin', withEnv(['CATOFIT_TZ' => null, 'TZ' => ':/etc/localtime'], 'ics_timezone') === 'Europe/Berlin');

// --- Offset ---------------------------------------------------------------
check('ics_offset(+1 h)', ics_offset(3600) === '+0100');
check('ics_offset(−4:30 h)', ics_offset(-16200) === '-0430', ics_offset(-16200));

// --- VTIMEZONE -------------------------------------------------------------
$berlin = implode("\n", vtimezone_lines('Europe/Berlin', 2025, 2028));
check('Europe/Berlin byte-identical to the previous output',
    $berlin === "BEGIN:VTIMEZONE\nTZID:Europe/Berlin\nBEGIN:DAYLIGHT\nTZOFFSETFROM:+0100\nTZOFFSETTO:+0200\nTZNAME:CEST\nDTSTART:19700329T020000\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\nEND:DAYLIGHT\nBEGIN:STANDARD\nTZOFFSETFROM:+0200\nTZOFFSETTO:+0100\nTZNAME:CET\nDTSTART:19701025T030000\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\nEND:STANDARD\nEND:VTIMEZONE");

$ny = vtimezone_lines('America/New_York', 2026, 2026);
$nyText = implode("\n", $ny);
check('New York: TZID', in_array('TZID:America/New_York', $ny, true));
check('New York: daylight saving time from 8 March 2026, 2:00 (−5 → −4)',
    str_contains($nyText, "BEGIN:DAYLIGHT\nTZOFFSETFROM:-0500\nTZOFFSETTO:-0400\nTZNAME:EDT\nDTSTART:20260308T020000"), $nyText);
check('New York: standard time from 1 November 2026, 2:00 (−4 → −5)',
    str_contains($nyText, "BEGIN:STANDARD\nTZOFFSETFROM:-0400\nTZOFFSETTO:-0500\nTZNAME:EST\nDTSTART:20261101T020000"), $nyText);
check('New York: block complete', $ny[0] === 'BEGIN:VTIMEZONE' && end($ny) === 'END:VTIMEZONE');

$tokyo = implode("\n", vtimezone_lines('Asia/Tokyo', 2026, 2027));
check('Tokyo (no changeover): one STANDARD component +0900',
    substr_count($tokyo, 'BEGIN:STANDARD') === 1 && str_contains($tokyo, 'TZOFFSETTO:+0900') && !str_contains($tokyo, 'DAYLIGHT'), $tokyo);
check('unknown zone → no block', vtimezone_lines('Mars/Olympus', 2026, 2026) === []);
// With Xdebug (CI) the exception of an unknown zone came through as an Error that no
// catch (Exception) catches – so vtimezone_lines checks the zone BEFORE constructing.
check('unknown zone is rejected before constructing', preg_match(
    '/function vtimezone_lines.*?timezone_identifiers_list\(\).*?new DateTimeZone\(\$name\)/s',
    (string) file_get_contents(__DIR__ . '/../api/icstz.php')) === 1);

// --- Integration in ics.php ---------------------------------------------------
$src = file_get_contents(__DIR__ . '/../api/ics.php');
check('ics.php uses the zone for DTSTART', substr_count($src, "'DTSTART;TZID=' . ics_timezone() . ':'") === 2);
check('ics.php no longer writes a fixed zone', !str_contains($src, 'TZID=Europe/Berlin:'));

// --- Texts and numbers per language (api/i18n.php) ------------------------------
check('Language: exact, via the base language, or none', server_match_language('de-AT') === 'de' && server_match_language('pt') === 'pt-BR'
    && server_match_language('PT_br') === 'pt-BR' && server_match_language('xx') === null && server_match_language(null) === null);
check('Text: placeholders, German as before', server_text('de', 'ics.distance', ['length' => server_distance(10.5, 1, 'de', ['distance' => 'km'])]) === 'Distanz: 10,5 km');
$mi = ['distance' => 'mi'];
check('Units: miles – distance, pace with its unit (4.1)', server_distance(10.0, 1, 'en', $mi) === '6.2 mi'
    && server_pace(300, $mi) . ' ' . server_pace_unit($mi) === '8:03 min/mi' && server_pace(300, []) . ' ' . server_pace_unit([]) === '5:00 min/km',
    [server_distance(10.0, 1, 'en', $mi), server_pace(300, $mi)]);
check('Units: plan texts converted for miles, metres and km/h stay, metric untouched',
    server_localize_units('Long run 18 km at 5:20–5:34 min/km, 6×800 m, bike 25 km/h', 'en', $mi) === 'Long run 11.2 mi at 8:35–8:58 min/mi, 6×800 m, bike 25 km/h'
    && server_localize_units('Long run 18 km', 'de', ['distance' => 'km']) === 'Long run 18 km',
    server_localize_units('Long run 18 km at 5:20–5:34 min/km, 6×800 m, bike 25 km/h', 'en', $mi));
check('Units: ranges of distances convert both ends (4.2)',
    server_localize_units('Bike ~68–85 km, the last 1–2 km, 10-15 km', 'de', $mi) === 'Bike ~42,3–52,8 mi, the last 0,62–1,24 mi, 6,2-9,3 mi'
    && server_localize_units('in Z2 – 10 km, Woche 3 – 12 km', 'de', $mi) === 'in Z2 – 6,2 mi, Woche 3 – 7,5 mi',
    server_localize_units('Bike ~68–85 km, the last 1–2 km, 10-15 km', 'de', $mi));
check('Units: a pace stored to a tenth of a second keeps its typed seconds per mile (4.2)',
    server_pace(479 / KM_PER_MI, $mi) === '7:59' && server_pace(round(479 / KM_PER_MI, 1), $mi) === '7:59',
    [server_pace(round(479 / KM_PER_MI, 1), $mi)]);
check('Text: English', server_text('en', 'ics.alarmTomorrow', ['title' => 'Long run']) === 'Tomorrow: Long run');
check('Text: French catalogue, unsupported language → English, unknown key → the key', server_text('fr', 'ics.race') === 'Course'
    && server_text('xx', 'ics.race') === 'Race' && server_text('de', 'ics.nope') === 'ics.nope');
check('Number: decimal comma (de, fr), decimal point (en), no trailing zeros', server_number(21.0975, 2, 'de') === '21,1'
    && server_number(21.0975, 2, 'en') === '21.1' && server_number(10.0, 1, 'fr') === '10' && server_number(8.25, 2, 'nl') === '8,25',
    [server_number(21.0975, 2, 'de'), server_number(21.0975, 2, 'en'), server_number(10.0, 1, 'fr')]);

// --- Start times (4.5) -------------------------------------------------------
$strength = (object) ['type' => 'strength', 'withClub' => true];
$training = static fn(?string $time): object => (object) ['type' => 'cross_football', 'fixed' => true, 'time' => $time];
check('start time: its own, else the default of the type', session_time((object) ['type' => 'long']) === '09:00'
    && session_time((object) ['type' => 'long', 'time' => '07:15']) === '07:15' && session_time((object) ['type' => 'strength']) === '18:00');
check('strength on a training day: hours before a training in the evening', session_time($strength, [$training(null)]) === '12:30'
    && session_time($strength, [$training('18:30'), (object) ['type' => 'easy']]) === '12:30', session_time($strength, [$training(null)]));
check('strength on a training day: after a training in the morning, or when the training is gone', session_time($strength, [$training('10:00')]) === '18:00'
    && session_time($strength, []) === '18:00' && session_time((object) ['type' => 'strength', 'withClub' => true, 'time' => '06:30'], [$training(null)]) === '06:30');

// --- Line folding and control characters (4.2) ------------------------------
$maxOctets = function (string $folded): int { return max(array_map('strlen', explode("\r\n", $folded))); };
$worst = 0; $broken = false;
foreach (['a', 'ä', '€', '🏃'] as $ch) {
    for ($pre = 60; $pre <= 80; $pre++) {
        $line = 'SUMMARY:' . str_repeat('x', $pre) . $ch . str_repeat('y', 90) . $ch . 'z';
        $f = ics_fold($line);
        $worst = max($worst, $maxOctets($f));
        if (str_replace("\r\n ", '', $f) !== $line || !mb_check_encoding(implode('', explode("\r\n", $f)), 'UTF-8')) $broken = true;
        foreach (explode("\r\n", $f) as $part) if (!mb_check_encoding($part, 'UTF-8')) $broken = true;
    }
}
check('folding: no line over 75 octets, also with a 4-byte emoji at any position', $worst <= 75, $worst);
check('folding: unfolded again it is the same text, no character split', !$broken);
check('control characters except tab are left out of TEXT values', ics_escape("Lauf\x07 mit\x0B Gruppe\t, 5;6") === "Lauf mit Gruppe\t\\, 5\\;6", ics_escape("Lauf\x07 mit\x0B Gruppe\t, 5;6"));

echo "\nics: {$pass} ok, {$fail} failed\n";
exit($fail === 0 ? 0 : 1);

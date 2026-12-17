<?php
/*
 * Wayshelf: a flight's live status (the gate, terminal, delay and baggage belt in What's next).
 *
 * Only for a traveller who has put their own FlightAware AeroAPI key in Wayshelf (More, Live flight status): FlightAware
 * does not answer a phone's browser directly, so the phone asks here and this asks FlightAware with the key the phone
 * sent. The key is used for that one question and never kept, logged or shared; nothing is kept here at all. Each
 * traveller's lookups count against their own FlightAware account, under its personal licence.
 *
 *   GET ?f=<flight, e.g. UX55>&d=<YYYY-MM-DD, the day it leaves>   header X-Wayshelf-Key: <the traveller's key>
 *     -> {flight: {ident, status, cancelled, diverted, from, to, out: {sched, est, actual}, in: {...}, delay_out,
 *                  delay_in, gate_out, gate_in, terminal_out, terminal_in, baggage, progress}}   or {error, why}
 */
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');

function reply(int $code, array $d): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$flight = strtoupper(preg_replace('/\s+/', '', (string)($_GET['f'] ?? '')) ?? '');
$day = (string)($_GET['d'] ?? '');
$key = trim((string)($_SERVER['HTTP_X_WAYSHELF_KEY'] ?? ''));
if (!preg_match('/^(?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]{1,4}[A-Z]?$/', $flight)) { reply(400, ['error' => 'Which flight?']); }
if ($day !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $day)) { reply(400, ['error' => 'Which day?']); }
if (!preg_match('/^[A-Za-z0-9_-]{16,128}$/', $key)) { reply(401, ['error' => 'key', 'why' => 'No FlightAware key was sent, or it does not look like one.']); }

// the flights of that number from two days before to two days after the day asked, as FlightAware knows them
$at = $day !== '' ? strtotime($day . 'T12:00:00Z') : time();
// (FlightAware answers for ten days back and two ahead at most)
$now = time();
$from = max($at - 2 * 86400, $now - 9 * 86400); $to = min($at + 2 * 86400, $now + 2 * 86400 - 60);
if ($from >= $to) { reply(404, ['error' => 'none', 'why' => 'FlightAware has a flight\'s status only from two days before it leaves.']); }
$q = http_build_query(['start' => gmdate('Y-m-d\TH:i:s\Z', $from), 'end' => gmdate('Y-m-d\TH:i:s\Z', $to)]);
if (!function_exists('curl_init')) { reply(501, ['error' => 'This website cannot look flights up (it has no curl).']); }
$c = curl_init('https://aeroapi.flightaware.com/aeroapi/flights/' . rawurlencode($flight) . '?' . $q);
curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12, CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_HTTPHEADER => ['x-apikey: ' . $key, 'Accept: application/json; charset=UTF-8']]);
$body = curl_exec($c);
$code = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
$err = $body === false ? curl_error($c) : '';
curl_close($c);
unset($key);
if ($body === false) { reply(502, ['error' => 'FlightAware could not be reached just now.', 'why' => 'curl: ' . $err]); }
if ($code === 401 || $code === 403) { reply(401, ['error' => 'key', 'why' => 'FlightAware did not accept the key.']); }
if ($code === 429) { reply(429, ['error' => 'busy', 'why' => 'Too many lookups this minute. Try again in a moment.']); }
if ($code !== 200) { reply(502, ['error' => 'FlightAware could not answer just now.', 'why' => 'HTTP ' . $code]); }

$j = json_decode((string)$body, true);
$all = is_array($j['flights'] ?? null) ? $j['flights'] : [];
// the one that leaves on the day asked, where it leaves from (its own time zone); else the nearest to that day
$pick = null; $best = PHP_INT_MAX;
foreach ($all as $f) {
    $out = (string)($f['scheduled_out'] ?? $f['scheduled_off'] ?? '');
    if ($out === '') { continue; }
    $t = strtotime($out);
    $tz = (string)($f['origin']['timezone'] ?? 'UTC');
    try { $local = (new DateTime('@' . $t))->setTimezone(new DateTimeZone($tz))->format('Y-m-d'); } catch (Exception $e) { $local = gmdate('Y-m-d', $t); }
    $gap = $day !== '' && $local === $day ? -1 : abs($t - $at);
    if ($gap < $best) { $best = $gap; $pick = $f; }
}
if (!$pick) { reply(404, ['error' => 'none', 'why' => 'FlightAware has no ' . $flight . ' near that day.']); }

$place = fn($a) => is_array($a) ? ['code' => (string)($a['code_iata'] ?? $a['code'] ?? ''), 'name' => (string)($a['name'] ?? ''), 'city' => (string)($a['city'] ?? ''), 'tz' => (string)($a['timezone'] ?? '')] : null;
reply(200, ['flight' => [
    'ident' => (string)($pick['ident_iata'] ?? $pick['ident'] ?? $flight),
    'status' => (string)($pick['status'] ?? ''),
    'cancelled' => !empty($pick['cancelled']), 'diverted' => !empty($pick['diverted']),
    'from' => $place($pick['origin'] ?? null), 'to' => $place($pick['destination'] ?? null),
    'out' => ['sched' => $pick['scheduled_out'] ?? null, 'est' => $pick['estimated_out'] ?? null, 'actual' => $pick['actual_out'] ?? null],
    'in' => ['sched' => $pick['scheduled_in'] ?? null, 'est' => $pick['estimated_in'] ?? null, 'actual' => $pick['actual_in'] ?? null],
    'delay_out' => isset($pick['departure_delay']) ? (int)$pick['departure_delay'] : null,
    'delay_in' => isset($pick['arrival_delay']) ? (int)$pick['arrival_delay'] : null,
    'gate_out' => (string)($pick['gate_origin'] ?? ''), 'gate_in' => (string)($pick['gate_destination'] ?? ''),
    'terminal_out' => (string)($pick['terminal_origin'] ?? ''), 'terminal_in' => (string)($pick['terminal_destination'] ?? ''),
    'baggage' => (string)($pick['baggage_claim'] ?? ''),
    'progress' => isset($pick['progress_percent']) ? (int)$pick['progress_percent'] : null,
]]);

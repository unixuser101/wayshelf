<?php
/*
 * Wayshelf: travel news where you are (the Local news card).
 *
 * News sites do not answer a phone's browser directly, so the website asks for it: the headlines of the last few days
 * about the place the traveller is in that could change their plans (storms and floods, strikes and protests, airports
 * and flights, roads and borders closed), from Google News, kept here for half an hour so a place is asked about once.
 *
 *   GET ?c=<country>&p=<place>   -> {items: [{t, s, u, d}], at}   (title, source, link, published, newest first)
 *
 * Only the names of a country and a place are sent here, never who asks. Kept in ../_wayshelf_news (never served: its
 * own .htaccess), one small file a place, cleared after a day.
 */
declare(strict_types=1);

const KEEP = 30 * 60;           // a place's news is asked for again after half an hour
const MOST = 20;
const FRESH = 5 * 86400;      // news older than five days is not today's

$root = dirname(__DIR__) . '/_wayshelf_news';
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
function name_ok(string $s): bool { return $s === '' || (mb_strlen($s) <= 60 && preg_match('/^[\p{L}\p{M}0-9 .,\'’()-]+$/u', $s) === 1); }
$why = '';                      // why the news could not be reached, said with the error (no secrets in it)
function fetch_url(string $url): ?string {
    global $why;
    $ua = 'Mozilla/5.0 (compatible; Wayshelf news; +https://github.com/unixuser101/wayshelf)';
    if (function_exists('curl_init')) {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3, CURLOPT_TIMEOUT => 10,
            CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_USERAGENT => $ua, CURLOPT_HTTPHEADER => ['Accept: application/rss+xml, application/xml']]);
        $body = curl_exec($c);
        $code = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        $why = $body === false ? 'curl: ' . curl_error($c) : 'HTTP ' . $code;
        curl_close($c);
        return $body !== false && $code === 200 ? (string)$body : null;
    }
    if (!ini_get('allow_url_fopen')) { $why = 'no curl and no allow_url_fopen'; return null; }
    $ctx = stream_context_create(['http' => ['timeout' => 10, 'header' => "User-Agent: $ua\r\n", 'ignore_errors' => true]]);
    $body = @file_get_contents($url, false, $ctx);
    $status = isset($http_response_header[0]) ? (string)$http_response_header[0] : 'no answer';
    $why = $status;
    return $body !== false && strpos($status, ' 200') !== false ? $body : null;
}

$country = trim((string)($_GET['c'] ?? ''));
$place = trim((string)($_GET['p'] ?? ''));
if ($country === '' || !name_ok($country) || !name_ok($place)) { reply(400, ['error' => 'Which place?']); }

if (!is_dir($root)) {
    @mkdir($root, 0700, true);
    @file_put_contents($root . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    @file_put_contents($root . '/index.html', '');
}
$now = time();
// the place and its country, with the words that mean a journey could be affected
// (a place named after its country, such as Panama City, is asked about as the country: Panama City in Florida is not it)
$where = '"' . $country . '"';
$lp = mb_strtolower($place); $lc = mb_strtolower($country);
if ($place !== '' && !str_contains($lp, $lc) && !str_contains($lc, $lp)) { $where = '("' . $place . '" OR "' . $country . '")'; }
$what = '(storm OR hurricane OR typhoon OR cyclone OR flood OR flooding OR landslide OR earthquake OR tsunami OR volcano OR eruption OR wildfire OR heatwave'
      . ' OR snowstorm OR strike OR strikes OR protest OR protests OR unrest OR riot OR curfew OR blockade OR roadblock OR "state of emergency"'
      . ' OR evacuation OR airport OR flights OR cancelled OR delays OR closure OR closed OR border OR "travel advice" OR "travel warning" OR tourists OR outage OR outbreak)';
$url = 'https://news.google.com/rss/search?' . http_build_query(['q' => $where . ' ' . $what . ' when:4d', 'hl' => 'en-GB', 'gl' => 'GB', 'ceid' => 'GB:en']);

$file = $root . '/' . hash('sha256', $url) . '.json';     // kept by the question asked, so a better question is asked afresh
$kept = json_decode((string)@file_get_contents($file), true);
if (is_array($kept) && ($kept['at'] ?? 0) > $now - KEEP) { reply(200, $kept); }

$xml = fetch_url($url);
$items = [];
if ($xml !== null) {
    $prev = libxml_use_internal_errors(true);
    $rss = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET | LIBXML_NOCDATA);
    libxml_use_internal_errors($prev);
    $seen = [];
    foreach ($rss && isset($rss->channel->item) ? $rss->channel->item : [] as $it) {
        $title = trim(html_entity_decode((string)$it->title, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $source = trim((string)$it->source);
        if ($source !== '' && str_ends_with($title, ' - ' . $source)) { $title = trim(mb_substr($title, 0, mb_strlen($title) - mb_strlen($source) - 3)); }
        $link = (string)$it->link;
        $when = strtotime(preg_replace('/^[A-Za-z]{3},\s*/', '', (string)$it->pubDate) ?? '') ?: 0;     // the date alone: a wrong weekday would move it
        $key = mb_strtolower(preg_replace('/\W+/u', '', $title) ?? $title);
        if ($title === '' || !preg_match('#^https://#', $link) || isset($seen[$key]) || $when < $now - FRESH) { continue; }     // only the last few days
        $seen[$key] = true;
        $items[] = ['t' => $title, 's' => $source, 'u' => $link, 'd' => $when ? gmdate('c', $when) : ''];
    }
    usort($items, fn($a, $b) => strcmp($b['d'], $a['d']));
    $items = array_slice($items, 0, MOST);
} elseif (is_array($kept)) {
    reply(200, $kept);          // the news could not be reached: the last we had is better than none
} else {
    reply(502, ['error' => 'The news could not be reached just now.', 'why' => $why]);
}

$out = ['items' => $items, 'at' => $now];
@file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
foreach (glob($root . '/*.json') ?: [] as $f) { if ((int)filemtime($f) < $now - 86400) { @unlink($f); } }
reply(200, $out);

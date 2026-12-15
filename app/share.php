<?php
/*
 * Wayshelf: books shared by link (FORMAT.md, "Sharing by link").
 *
 * Holds books one phone sends another, for a while. Everything arrives already locked on the sender's phone
 * (AES-GCM; the key is in the link's # part, which browsers never send to a server, and also needs the PIN when the
 * sender chose one), so this keeps only locked pieces under a random name, and never sees a title, a photo or a word.
 *
 *   POST ?a=start         {chunks, size, days, salt, iter, pin}  -> {id, token}    (a new share)
 *   POST ?a=chunk&id&n&token   (body: one locked piece, 4 MB at most)
 *   POST ?a=finish&id&token                                    -> {ok}            (all pieces are here)
 *   GET  ?a=meta&id                                            -> {chunks, size, salt, iter, pin, expires}
 *   GET  ?a=get&id&n                                           (one locked piece)
 *   POST ?a=delete&id&token                                    -> {ok}            (the sender stops sharing)
 *
 * Kept in ../_wayshelf_shares (never served: its own .htaccess, and the names are random). Limits: 400 MB a share,
 * 30 shares a day from one address, 8 GB in all; a share lasts 7, 30 or 90 days, an unfinished one a day.
 */
declare(strict_types=1);

const CHUNK_MAX = 4 * 1024 * 1024 + 1024;
const SHARE_MAX = 400 * 1024 * 1024;
const ALL_MAX = 8 * 1024 * 1024 * 1024;
const PER_DAY = 30;

$root = dirname(__DIR__) . '/_wayshelf_shares';
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');

function reply(int $code, array $d): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($d);
    exit;
}
function fail(int $code, string $why): void { reply($code, ['error' => $why]); }
function id_ok(string $id): bool { return (bool)preg_match('/^[a-f0-9]{32}$/', $id); }
function meta_of(string $dir): ?array {
    $m = @file_get_contents($dir . '/meta.json');
    $m = $m === false ? null : json_decode($m, true);
    return is_array($m) ? $m : null;
}
/* written beside and moved into place, so nobody ever reads half of it */
function write_whole(string $f, string $text): void {
    $tmp = $f . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (file_put_contents($tmp, $text) === false || !@rename($tmp, $f)) { @unlink($tmp); fail(500, 'It could not be saved. Please try again.'); }
}
/* the pieces so far with this one: never more than the sender said there would be */
function fits(string $d, int $n, int $add, int $size, int $chunks): bool {
    $got = $add;
    foreach (glob($d . '/*.bin') ?: [] as $p) { if (basename($p) !== sprintf('%04d.bin', $n)) { $got += (int)filesize($p); } }
    return $got <= $size + 64 * $chunks;
}
function save_meta(string $dir, array $m): void { write_whole($dir . '/meta.json', (string)json_encode($m)); }
function remove_dir(string $dir): void {
    foreach (glob($dir . '/*') ?: [] as $f) { @unlink($f); }
    @rmdir($dir);
}
function token_ok(array $m): bool {
    $t = (string)($_GET['token'] ?? '');
    return preg_match('/^[a-f0-9]{32}$/', $t) === 1 && hash_equals((string)$m['token'], hash('sha256', $t));
}

if (!is_dir($root)) {
    @mkdir($root, 0700, true);
    @file_put_contents($root . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    @file_put_contents($root . '/index.html', '');
}
$a = (string)($_GET['a'] ?? '');
$id = (string)($_GET['id'] ?? '');
$now = time();

if ($a === 'start' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    // tidy up: shares that have run out, and ones never finished
    $total = 0;
    foreach (glob($root . '/*', GLOB_ONLYDIR) ?: [] as $dir) {
        $m = meta_of($dir);
        if (!$m) { if ((int)filemtime($dir) < $now - 86400) { remove_dir($dir); } continue; }
        if ($m['expires'] < $now || (empty($m['done']) && $m['created'] < $now - 86400)) { remove_dir($dir); continue; }
        $total += (int)$m['size'];
    }
    // at most PER_DAY new shares a day from one address (kept as a hash of it)
    $rateFile = $root . '/_rate.json';
    $rate = json_decode((string)@file_get_contents($rateFile), true);
    $day = gmdate('Y-m-d');
    if (!is_array($rate) || ($rate['day'] ?? '') !== $day) { $rate = ['day' => $day, 'n' => []]; }
    $who = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . $day);
    if (($rate['n'][$who] ?? 0) >= PER_DAY) { fail(429, 'Too many shares today from here. Please try again tomorrow.'); }
    $in = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($in)) { fail(400, 'Nothing was sent.'); }
    $chunks = (int)($in['chunks'] ?? 0);
    $size = (int)($in['size'] ?? 0);
    $days = in_array((int)($in['days'] ?? 30), [7, 30, 90], true) ? (int)$in['days'] : 30;
    $salt = (string)($in['salt'] ?? '');
    $iter = (int)($in['iter'] ?? 0);
    if ($chunks < 1 || $chunks > 200 || $size < 1 || $size > SHARE_MAX || !preg_match('/^[A-Za-z0-9_-]{16,64}$/', $salt) || $iter < 1 || $iter > 5000000) {
        fail(400, 'That is too big to share by link (400 MB at most), or something went wrong.');
    }
    if ($total + $size > ALL_MAX) { fail(507, 'Sharing is full just now. Please try again later, or send it as a file.'); }
    $id = bin2hex(random_bytes(16));
    $token = bin2hex(random_bytes(16));
    @mkdir($root . '/' . $id, 0700);
    save_meta($root . '/' . $id, ['created' => $now, 'expires' => $now + $days * 86400, 'chunks' => $chunks, 'size' => $size,
        'salt' => $salt, 'iter' => $iter, 'pin' => !empty($in['pin']), 'token' => hash('sha256', $token), 'done' => false]);
    $rate['n'][$who] = ($rate['n'][$who] ?? 0) + 1;
    write_whole($rateFile, (string)json_encode($rate));
    reply(200, ['id' => $id, 'token' => $token, 'expires' => $now + $days * 86400]);
}

if (!id_ok($id)) { fail(404, 'That link is not right, or the books are no longer shared.'); }
$dir = $root . '/' . $id;
$m = meta_of($dir);
if (!$m || $m['expires'] < $now) {
    if ($m) { remove_dir($dir); }
    fail(404, 'These books are no longer shared. Ask whoever sent them for a new link.');
}

if ($a === 'chunk' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!token_ok($m) || !empty($m['done'])) { fail(403, 'Not allowed.'); }
    $n = (int)($_GET['n'] ?? -1);
    if ($n < 0 || $n >= $m['chunks']) { fail(400, 'Not allowed.'); }
    $body = (string)file_get_contents('php://input');
    if (strlen($body) < 29 || strlen($body) > CHUNK_MAX) { fail(400, 'A piece was the wrong size.'); }
    if (!fits($dir, $n, strlen($body), (int)$m['size'], (int)$m['chunks'])) { fail(400, 'That was bigger than it said.'); }
    file_put_contents(sprintf('%s/%04d.bin', $dir, $n), $body, LOCK_EX);
    reply(200, ['ok' => true]);
}
if ($a === 'finish' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!token_ok($m)) { fail(403, 'Not allowed.'); }
    $got = 0;
    for ($n = 0; $n < $m['chunks']; $n++) {
        $f = sprintf('%s/%04d.bin', $dir, $n);
        if (!is_file($f)) { fail(409, 'Some of it did not arrive. Please try again.'); }
        $got += filesize($f);
    }
    if ($got > $m['size'] + 64 * $m['chunks'] || $got > SHARE_MAX + 64 * 200) { fail(400, 'That was bigger than it said.'); }
    $m['done'] = true;
    save_meta($dir, $m);
    reply(200, ['ok' => true]);
}
if ($a === 'delete' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!token_ok($m)) { fail(403, 'Not allowed.'); }
    remove_dir($dir);
    reply(200, ['ok' => true]);
}
if (empty($m['done'])) { fail(404, 'These books are still being sent. Try again in a minute.'); }
if ($a === 'meta') {
    reply(200, ['chunks' => $m['chunks'], 'size' => $m['size'], 'salt' => $m['salt'], 'iter' => $m['iter'], 'pin' => $m['pin'], 'expires' => $m['expires']]);
}
if ($a === 'get') {
    $n = (int)($_GET['n'] ?? -1);
    $f = sprintf('%s/%04d.bin', $dir, $n);
    if ($n < 0 || $n >= $m['chunks'] || !is_file($f)) { fail(404, 'Not found.'); }
    header('Content-Type: application/octet-stream');
    header('Content-Length: ' . (string)filesize($f));
    readfile($f);
    exit;
}
fail(400, 'Not allowed.');

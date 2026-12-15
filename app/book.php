<?php
/*
 * Wayshelf: books made together (FORMAT.md, "Shared books").
 *
 * A shared book lives here locked: the book key is made on the owner's phone and travels only inside invitation links
 * (after the #, never sent to a server), so this keeps locked pieces under random names and never sees a title, a
 * word, a photo or a voice. Who may do what is proven by tokens, sent in the X-Ws-Token header:
 *   owner: everything; edit: publish new versions, invite, read and clear the contributions waiting for approval;
 *   add: send a contribution. Reading the book needs only its id and, to unlock it, the key.
 *
 *   POST ?a=create                         -> {id, owner, edit, add}
 *   POST ?a=pub_start {chunks,size}  (edit) ; POST ?a=pub_piece&n (edit, body) ; POST ?a=pub_finish (edit) -> {version}
 *   GET  ?a=meta&id -> {version, chunks, size, updated} ;  GET ?a=get&id&v&n  (a locked piece)
 *   POST ?a=inv_add {blob,salt,iter,pin} (edit) -> {iid} ; GET ?a=inv_get&id&iid ; POST ?a=inv_del&iid (edit)
 *   POST ?a=add_start {chunks,size} (add) -> {cid} ; POST ?a=add_piece&cid&n (add) ; POST ?a=add_finish&cid (add)
 *   GET  ?a=inbox (edit) -> [{cid, created, chunks, size}] ; GET ?a=in_get&cid&n (edit) ; POST ?a=in_del&cid (edit)
 *   POST ?a=rotate (owner) -> {edit, add} ; POST ?a=delete (owner)
 *
 * Kept in ../_wayshelf_books (never served). Limits: 500 MB a book, 100 MB a contribution, 300 waiting, 20 new books a
 * day from one address, 20 GB in all. A book nobody has opened for three years is removed.
 */
declare(strict_types=1);

const PIECE_MAX = 4 * 1024 * 1024 + 1024;
const BOOK_MAX = 500 * 1024 * 1024;
const ADD_MAX = 100 * 1024 * 1024;
const INBOX_MAX = 300;
const ALL_MAX = 20 * 1024 * 1024 * 1024;
const PER_DAY = 20;

$root = dirname(__DIR__) . '/_wayshelf_books';
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');

function reply(int $code, $d): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); echo json_encode($d); exit; }
function fail(int $code, string $why): void { reply($code, ['error' => $why]); }
function hexid(string $s): bool { return (bool)preg_match('/^[a-f0-9]{32}$/', $s); }
function jread(string $f): ?array { $m = @file_get_contents($f); $m = $m === false ? null : json_decode($m, true); return is_array($m) ? $m : null; }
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
function jwrite(string $f, array $m): void { write_whole($f, (string)json_encode($m)); }
function rm_tree(string $d): void {
    if (!is_dir($d)) { return; }
    foreach (scandir($d) ?: [] as $f) { if ($f === '.' || $f === '..') { continue; } $p = $d . '/' . $f; is_dir($p) ? rm_tree($p) : @unlink($p); }
    @rmdir($d);
}
function dir_size(string $d): int {
    $n = 0;
    foreach (glob($d . '/*') ?: [] as $p) { $n += is_dir($p) ? dir_size($p) : (int)filesize($p); }
    return $n;
}
function body_json(): array { $j = json_decode((string)file_get_contents('php://input'), true); if (!is_array($j)) { fail(400, 'Nothing was sent.'); } return $j; }
function piece_in(string $d, int $n, int $size, int $chunks): void {
    $b = (string)file_get_contents('php://input');
    if (strlen($b) < 29 || strlen($b) > PIECE_MAX) { fail(400, 'A piece was the wrong size.'); }
    if (!fits($d, $n, strlen($b), $size, $chunks)) { fail(400, 'That was bigger than it said.'); }
    file_put_contents(sprintf('%s/%04d.bin', $d, $n), $b, LOCK_EX);
}
function piece_out(string $f): void {
    if (!is_file($f)) { fail(404, 'Not found.'); }
    header('Content-Type: application/octet-stream'); header('Content-Length: ' . (string)filesize($f)); readfile($f); exit;
}
function pieces_ok(string $d, int $chunks, int $size): bool {
    $got = 0;
    for ($n = 0; $n < $chunks; $n++) { $f = sprintf('%s/%04d.bin', $d, $n); if (!is_file($f)) { return false; } $got += filesize($f); }
    return $got <= $size + 64 * $chunks;
}
function sizes(array $in, int $max): array {
    $chunks = (int)($in['chunks'] ?? 0); $size = (int)($in['size'] ?? 0);
    if ($chunks < 1 || $chunks > 250 || $size < 1 || $size > $max) { fail(400, 'That is too big (' . intdiv($max, 1048576) . ' MB at most), or something went wrong.'); }
    return [$chunks, $size];
}
function rate(string $root): void {
    $f = $root . '/_rate.json'; $day = gmdate('Y-m-d');
    $r = jread($f); if (!$r || ($r['day'] ?? '') !== $day) { $r = ['day' => $day, 'n' => []]; }
    $who = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . $day);
    if (($r['n'][$who] ?? 0) >= PER_DAY) { fail(429, 'Too many new shared books today from here. Please try again tomorrow.'); }
    $r['n'][$who] = ($r['n'][$who] ?? 0) + 1; jwrite($f, $r);
}

if (!is_dir($root)) {
    @mkdir($root, 0700, true);
    @file_put_contents($root . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    @file_put_contents($root . '/index.html', '');
}
$a = (string)($_GET['a'] ?? '');
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
$now = time();

if ($a === 'create' && $post) {
    $total = 0;
    foreach (glob($root . '/*', GLOB_ONLYDIR) ?: [] as $d) {
        $m = jread($d . '/meta.json');
        if (!$m) { if ((int)filemtime($d) < $now - 86400) { error_log('Wayshelf: a shared book with no readable meta.json, left alone: ' . basename($d)); } continue; }
        if (($m['seen'] ?? $m['created']) < $now - 3 * 365 * 86400 || (($m['version'] ?? 0) === 0 && $m['created'] < $now - 86400)) { rm_tree($d); continue; }
        $total += (int)($m['size'] ?? 0);
    }
    if ($total > ALL_MAX) { fail(507, 'Shared books are full just now. Please try again later.'); }
    rate($root);
    $id = bin2hex(random_bytes(16)); $tok = [];
    foreach (['owner', 'edit', 'add'] as $r) { $tok[$r] = bin2hex(random_bytes(16)); }
    @mkdir($root . '/' . $id . '/in', 0700, true); @mkdir($root . '/' . $id . '/inv', 0700, true);
    jwrite($root . '/' . $id . '/meta.json', ['created' => $now, 'updated' => $now, 'seen' => $now, 'version' => 0, 'chunks' => 0, 'size' => 0,
        'tok' => array_map(fn($t) => hash('sha256', $t), $tok)]);
    reply(200, ['id' => $id] + $tok);
}

$id = (string)($_GET['id'] ?? '');
if (!hexid($id)) { fail(404, 'That shared book cannot be found.'); }
$dir = $root . '/' . $id;
$m = jread($dir . '/meta.json');
if (!$m) { fail(404, 'That shared book is no longer shared.'); }
$t = (string)($_SERVER['HTTP_X_WS_TOKEN'] ?? '');
$role = '';
if (preg_match('/^[a-f0-9]{32}$/', $t)) {
    foreach (['owner', 'edit', 'add'] as $r) { if (hash_equals((string)$m['tok'][$r], hash('sha256', $t))) { $role = $r; break; } }
}
$can = ['owner' => ['owner'], 'edit' => ['owner', 'edit'], 'add' => ['owner', 'edit', 'add']];
function need(string $level, string $role, array $can): void { if (!in_array($role, $can[$level], true)) { fail(403, 'Not allowed.'); } }

switch ($a) {
    case 'meta':
        if ($m['version'] < 1) { fail(404, 'This shared book is still being set up. Try again in a minute.'); }
        if (($m['seen'] ?? 0) < $now - 86400) { $m['seen'] = $now; jwrite($dir . '/meta.json', $m); }
        reply(200, ['version' => $m['version'], 'chunks' => $m['chunks'], 'size' => $m['size'], 'updated' => $m['updated']]);
    case 'get':
        $v = (int)($_GET['v'] ?? 0); $n = (int)($_GET['n'] ?? -1);
        if ($v !== $m['version'] || $n < 0 || $n >= $m['chunks']) { fail(409, 'The book has just been updated. Please try again.'); }
        piece_out(sprintf('%s/v%d/%04d.bin', $dir, $v, $n));
    case 'pub_start':
        need('edit', $role, $can); if (!$post) { break; }
        [$chunks, $size] = sizes(body_json(), BOOK_MAX);
        rm_tree($dir . '/next'); @mkdir($dir . '/next', 0700);
        $m['next'] = ['chunks' => $chunks, 'size' => $size, 'at' => $now]; jwrite($dir . '/meta.json', $m);
        reply(200, ['ok' => true]);
    case 'pub_piece':
        need('edit', $role, $can); if (!$post || empty($m['next'])) { break; }
        $n = (int)($_GET['n'] ?? -1); if ($n < 0 || $n >= $m['next']['chunks']) { break; }
        piece_in($dir . '/next', $n, (int)$m['next']['size'], (int)$m['next']['chunks']); reply(200, ['ok' => true]);
    case 'pub_finish':
        need('edit', $role, $can); if (!$post || empty($m['next'])) { break; }
        if (!pieces_ok($dir . '/next', $m['next']['chunks'], $m['next']['size'])) { fail(409, 'Some of it did not arrive. Please try again.'); }
        $old = $m['version']; $v = $old + 1;
        rename($dir . '/next', $dir . '/v' . $v);
        $m['version'] = $v; $m['chunks'] = $m['next']['chunks']; $m['size'] = $m['next']['size']; $m['updated'] = $now; unset($m['next']);
        jwrite($dir . '/meta.json', $m);
        if ($old > 0) { rm_tree($dir . '/v' . $old); }
        reply(200, ['version' => $v]);
    case 'inv_add':
        need('edit', $role, $can); if (!$post) { break; }
        $in = body_json();
        if (!is_string($in['blob'] ?? null) || strlen($in['blob']) > 4096 || !preg_match('/^[A-Za-z0-9_-]{16,64}$/', (string)($in['salt'] ?? '')) || (int)($in['iter'] ?? 0) < 1) { fail(400, 'Not allowed.'); }
        if (count(glob($dir . '/inv/*.json') ?: []) >= 200) { fail(409, 'This book has too many invitations. Remove some first.'); }
        $iid = bin2hex(random_bytes(16));
        jwrite($dir . '/inv/' . $iid . '.json', ['blob' => $in['blob'], 'salt' => $in['salt'], 'iter' => (int)$in['iter'], 'pin' => !empty($in['pin']), 'created' => $now]);
        reply(200, ['iid' => $iid]);
    case 'inv_get':
        $iid = (string)($_GET['iid'] ?? ''); $inv = hexid($iid) ? jread($dir . '/inv/' . $iid . '.json') : null;
        if (!$inv) { fail(404, 'This invitation has been withdrawn. Ask for a new one.'); }
        unset($inv['created']); reply(200, $inv);
    case 'inv_del':
        need('edit', $role, $can); if (!$post) { break; }
        $iid = (string)($_GET['iid'] ?? ''); if (hexid($iid)) { @unlink($dir . '/inv/' . $iid . '.json'); }
        reply(200, ['ok' => true]);
    case 'add_start':
        need('add', $role, $can); if (!$post) { break; }
        [$chunks, $size] = sizes(body_json(), ADD_MAX);
        $waiting = glob($dir . '/in/*', GLOB_ONLYDIR) ?: [];
        foreach ($waiting as $c) { $cm = jread($c . '/meta.json'); if (!$cm || (empty($cm['done']) && $cm['created'] < $now - 86400)) { rm_tree($c); } }
        if (count(glob($dir . '/in/*', GLOB_ONLYDIR) ?: []) >= INBOX_MAX) { fail(409, 'This book has too many contributions waiting for approval. Try again later.'); }
        if (dir_size($dir) + $size > BOOK_MAX * 2) { fail(507, 'This shared book is full.'); }
        $cid = bin2hex(random_bytes(16)); @mkdir($dir . '/in/' . $cid, 0700);
        jwrite($dir . '/in/' . $cid . '/meta.json', ['created' => $now, 'chunks' => $chunks, 'size' => $size, 'done' => false]);
        reply(200, ['cid' => $cid]);
    case 'add_piece':
    case 'add_finish':
    case 'in_get':
    case 'in_del':
        $cid = (string)($_GET['cid'] ?? ''); $cd = $dir . '/in/' . $cid; $cm = hexid($cid) ? jread($cd . '/meta.json') : null;
        if (!$cm) { fail(404, 'That contribution is not here.'); }
        if ($a === 'add_piece' && $post) {
            need('add', $role, $can); $n = (int)($_GET['n'] ?? -1);
            if (!empty($cm['done']) || $n < 0 || $n >= $cm['chunks']) { break; }
            piece_in($cd, $n, (int)$cm['size'], (int)$cm['chunks']); reply(200, ['ok' => true]);
        }
        if ($a === 'add_finish' && $post) {
            need('add', $role, $can);
            if (!pieces_ok($cd, $cm['chunks'], $cm['size'])) { fail(409, 'Some of it did not arrive. Please try again.'); }
            $cm['done'] = true; jwrite($cd . '/meta.json', $cm); reply(200, ['ok' => true]);
        }
        if ($a === 'in_get') { need('edit', $role, $can); $n = (int)($_GET['n'] ?? -1); if ($n < 0 || $n >= $cm['chunks']) { break; } piece_out(sprintf('%s/%04d.bin', $cd, $n)); }
        if ($a === 'in_del' && $post) { need('edit', $role, $can); rm_tree($cd); reply(200, ['ok' => true]); }
        break;
    case 'inbox':
        need('edit', $role, $can); $list = [];
        foreach (glob($dir . '/in/*', GLOB_ONLYDIR) ?: [] as $c) {
            $cm = jread($c . '/meta.json'); if ($cm && !empty($cm['done'])) { $list[] = ['cid' => basename($c), 'created' => $cm['created'], 'chunks' => $cm['chunks'], 'size' => $cm['size']]; }
        }
        usort($list, fn($x, $y) => $x['created'] <=> $y['created']);
        reply(200, $list);
    case 'rotate':
        need('owner', $role, $can); if (!$post) { break; }
        $new = ['edit' => bin2hex(random_bytes(16)), 'add' => bin2hex(random_bytes(16))];
        $m['tok']['edit'] = hash('sha256', $new['edit']); $m['tok']['add'] = hash('sha256', $new['add']);
        foreach (glob($dir . '/inv/*.json') ?: [] as $f) { @unlink($f); }               // every old invitation stops working
        jwrite($dir . '/meta.json', $m); reply(200, $new);
    case 'delete':
        need('owner', $role, $can); if (!$post) { break; }
        rm_tree($dir); reply(200, ['ok' => true]);
}
fail(400, 'Not allowed.');

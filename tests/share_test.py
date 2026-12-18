"""Sharing books by link, end to end: two phones (two separate browsers) and the real share.php, run by PHP's own web
server on 127.0.0.1.

    set WAYSHELF_PHP=<path to php.exe>   (else php on the PATH; it skips itself without one)
    python tests/share_test.py

Covers:
  1. two books with photos sent without a PIN arrive on the other phone, photos and all; the website holds only locked
     pieces: no title or photo can be found in them, and what it tells about a share is its size and dates
  2. with a PIN: a wrong PIN opens nothing, the right one adds the book
  3. Stop sharing: the link no longer works; a link with its secret changed opens nothing
"""
import os, shutil, socket, subprocess, sys, tempfile, time
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print('SKIP: needs Playwright'); sys.exit(0)
php = os.environ.get('WAYSHELF_PHP') or shutil.which('php')
if not php:
    print('SKIP: needs PHP (set WAYSHELF_PHP)'); sys.exit(0)

ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_share_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
with socket.socket() as s:
    s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
srv = subprocess.Popen([php, '-S', f'127.0.0.1:{port}', '-t', str(SITE)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.5)
BASE = f'http://127.0.0.1:{port}/wayshelf/'
STORE = SITE / '_wayshelf_shares'

MAKE = """async ([id, title, colour, kind]) => {
  const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d');
  g.fillStyle = colour; g.fillRect(0, 0, 900, 600); g.fillStyle = '#fff'; g.fillRect(300, 200, 300, 200);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
  await DB.put('photos', { id: 'p-' + id, blob });
  const t = blankTrip(kind); t.id = id; t.title = title; t.start = '2025-06-01'; t.end = '2025-06-03'; t.photos = ['p-' + id]; t.cover = 'p-' + id;
  t.introduction = 'A day to remember: ' + title;
  await DB.put('trips', t); return blob.size; }"""

errors = []
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='chrome')
    phones = [br.new_context(**pw.devices['Pixel 7']) for _ in range(2)]
    a, b = phones[0].new_page(), phones[1].new_page()
    for pg in (a, b):
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('dialog', lambda d: d.accept())
        pg.goto(BASE); pg.wait_for_selector('main.home')

    size1 = a.evaluate(MAKE, ['bk-wedding', 'Emma and James wed', '#7a3b8f', 'event:wedding'])
    a.evaluate(MAKE, ['bk-lisbon', 'Lisbon in the spring', '#2b6f8f', 'memory'])
    # a 7 MB photo, so the share goes in several locked pieces
    a.evaluate("""async () => { const n = 7 * 1024 * 1024, buf = new Uint8Array(n);
      for (let i = 0; i < n; i += 65536) crypto.getRandomValues(buf.subarray(i, Math.min(n, i + 65536)));
      await DB.put('photos', { id: 'p-big', blob: new Blob([buf], { type: 'image/jpeg' }) });
      const t = await DB.get('trips', 'bk-lisbon'); t.photos.push('p-big'); await DB.put('trips', t); }""")

    def make_link(first, more=(), pin=None, days='30'):
        a.goto('about:blank'); a.goto(BASE + '#/trip/' + first); a.wait_for_selector('.titleband')
        a.click('.topbar [data-act="share"]'); a.wait_for_selector('[data-act="share-link"]')
        for m in more:
            a.check(f'#sheet input[value="{m}"]')
        if pin:
            a.check('#sheet input[value="pin"]'); a.fill('#sharepin', pin)
        a.select_option('#sharedays', days)
        shot(a, 'share-sheet')
        a.click('[data-act="share-link"]'); a.wait_for_selector('.linkbox', timeout=60000)
        shot(a, 'share-ready')
        return a.input_value('.linkbox')

    def shot(pg, name):                     # WAYSHELF_SHOTS=<folder>: pictures of the screens, to look at
        if os.environ.get('WAYSHELF_SHOTS'):
            time.sleep(0.4); pg.screenshot(path=str(Path(os.environ['WAYSHELF_SHOTS']) / f'{name}.png'))

    def open_link(url, pin=None):
        b.goto('about:blank'); b.goto(url); b.wait_for_selector('.adding h1')
        shot(b, 'share-receive')
        if pin is not None:
            b.fill('#getpin', pin)
        if b.locator('[data-act="get-books"]').count():
            b.click('[data-act="get-books"]')
            b.wait_for_selector('#getgo .bad, .adding h1:has-text("On your shelf")', timeout=60000)
        return b.inner_text('main')

    # 1. no PIN, two books
    link1 = make_link('bk-wedding', more=['bk-lisbon'])
    assert '#/get/' in link1 and 'PIN' not in a.inner_text('.sharedone')
    text = open_link(link1)
    assert '2 books are on your shelf' in text, text
    got = b.evaluate("Promise.all([DB.all('trips'), DB.get('photos', 'p-bk-wedding')]).then(r => [r[0].map(t => [t.title, t.kind, t.event || '']), r[1] && r[1].blob.size])")
    assert sorted(got[0]) == [['Emma and James wed', 'event', 'wedding'], ['Lisbon in the spring', 'memory', '']] and got[1] == size1, got
    same = b.evaluate("DB.get('photos','p-big').then(p => p.blob.arrayBuffer()).then(b => crypto.subtle.digest('SHA-256', b)).then(d => btoa(String.fromCharCode(...new Uint8Array(d))))")
    sent = a.evaluate("DB.get('photos','p-big').then(p => p.blob.arrayBuffer()).then(b => crypto.subtle.digest('SHA-256', b)).then(d => btoa(String.fromCharCode(...new Uint8Array(d))))")
    assert same == sent and len(list(STORE.rglob('*.bin'))) >= 3, 'the big photo arrives whole, from several pieces'
    stored = b''.join(p.read_bytes() for p in STORE.rglob('*.bin'))
    assert stored and b'Emma and James' not in stored and b'Lisbon' not in stored and b'JFIF' not in stored and b'WSP1' not in stored
    share_id = link1.split('/get/')[1].split('/')[0]
    meta = b.evaluate(f"fetch('share.php?a=meta&id={share_id}').then(r => r.json())")
    assert set(meta) == {'chunks', 'size', 'salt', 'iter', 'pin', 'expires'} and meta['pin'] is False
    assert 'get/' not in b.evaluate('location.hash'), 'the secret does not stay in the address'
    print('Test 1 PASS: two books with photos arrive on the other phone; the website holds only locked pieces, no titles or photos')

    # 2. with a PIN
    a.evaluate(MAKE, ['bk-rosie', 'Welcome, Rosie', '#d38f6b', 'event:birth'])
    link2 = make_link('bk-rosie', pin='4321', days='7')
    assert '4321' in a.inner_text('.pinnote')
    text = open_link(link2, pin='1111')
    assert 'That PIN is not right' in text and b.evaluate("DB.get('trips','bk-rosie')") is None, text
    text = open_link(link2, pin='4321')
    assert '“Welcome, Rosie” is on your shelf' in text, text
    print('Test 2 PASS: with a PIN, a wrong PIN opens nothing and the right one adds the book')

    # 3. stop sharing; a changed secret
    bad = link2[:-3] + ('AAA' if not link2.endswith('AAA') else 'BBB')
    text = open_link(bad, pin='4321')
    assert 'not right' in text or 'not complete' in text, text
    a.goto('about:blank'); a.goto(BASE + '#/more'); a.wait_for_selector('.sharerow')
    assert a.locator('.sharerow').count() == 2
    a.locator(f'[data-act="stop-share"][data-id="{share_id}"]').click(); time.sleep(1.5)
    assert not (STORE / share_id).exists()
    b.goto('about:blank'); b.goto(link1); b.wait_for_selector('.adding h1')
    assert 'no longer shared' in b.inner_text('main'), b.inner_text('main')
    print('Test 3 PASS: Stop sharing ends the link for everyone; a link with its secret changed opens nothing')
    br.close()
srv.terminate()
assert not errors, errors

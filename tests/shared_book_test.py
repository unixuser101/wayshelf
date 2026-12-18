"""Books made together, end to end: three phones (three separate browsers) and the real book.php, run by PHP's own web
server on 127.0.0.1.

    set WAYSHELF_PHP=<path to php.exe>   (else php on the PATH; it skips itself without one)
    python tests/shared_book_test.py

Covers:
  1. the owner makes a wedding book shared and invites a contributor (no PIN) and a viewer (with a PIN); both join;
     the website holds only locked pieces (no title, words or photos can be found in them)
  2. the contributor adds a memory with a photo; it waits; the owner approves it; it appears in everyone's copy,
     credited "Added by Gran", and the viewer cannot change the book
  3. the owner changes the book and taps Update for everyone: the others receive it
  4. Reset all invitations: the old invitation no longer works, and old copies no longer receive updates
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
SITE = Path(tempfile.mkdtemp(prefix='ws_book_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
with socket.socket() as s:
    s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
srv = subprocess.Popen([php, '-S', f'127.0.0.1:{port}', '-t', str(SITE)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.5)
BASE = f'http://127.0.0.1:{port}/wayshelf/'
STORE = SITE / '_wayshelf_books'

PHOTO = """async ([id, colour]) => { const c = document.createElement('canvas'); c.width = 800; c.height = 500; const g = c.getContext('2d');
  g.fillStyle = colour; g.fillRect(0, 0, 800, 500); const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
  await DB.put('photos', { id, blob }); return id; }"""

errors = []
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='chrome', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    owner, gran, uncle = (br.new_context(**pw.devices['Pixel 7'], permissions=['microphone']).new_page() for _ in range(3))
    for pg in (owner, gran, uncle):
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('dialog', lambda d: d.accept())
        pg.goto(BASE); pg.wait_for_selector('main.home')

    def go(pg, hash_, wait='main'):
        pg.goto('about:blank'); pg.goto(BASE + hash_); pg.wait_for_selector(wait)

    # 1. a shared wedding book; two invitations; both join
    owner.evaluate(PHOTO, ['p-cover', '#7a3b8f'])
    owner.evaluate("""() => { const t = blankTrip('event:wedding'); t.id = 'bk-wed'; t.title = 'Emma and James wed'; t.person = 'Emma and James';
      t.start = '2001-06-16'; t.introduction = 'A sunny day in Whitby.'; t.cover = 'p-cover'; t.photos = ['p-cover']; return DB.put('trips', t); }""")
    go(owner, '#/trip/bk-wed', '.titleband')
    owner.click('.topbar [data-act="share"]'); owner.click('[data-act="make-shared"]')
    owner.wait_for_selector('[data-act="make-invite"]', timeout=60000)

    def invite(role, pin=None):
        go(owner, '#/invite/bk-wed', '[data-act="make-invite"]')
        owner.check(f'input[name="role"][value="{role}"]')
        if pin:
            owner.check('input[name="lock"][value="pin"]'); owner.fill('#sharepin', pin)
        owner.click('[data-act="make-invite"]'); owner.wait_for_selector('.linkbox', timeout=30000)
        return owner.input_value('.linkbox')

    gran_link, uncle_link = invite('add'), invite('view', pin='2468')

    def join(pg, link, pin=None):
        go(pg, link.split('/wayshelf/')[1], '.adding h1')
        if pin:
            pg.fill('#getpin', pin)
        pg.click('[data-act="join"]'); pg.wait_for_selector('.titleband, #getgo .bad', timeout=60000)
        return pg.inner_text('main')

    join(gran, gran_link)
    assert 'Emma and James wed' in gran.inner_text('.titleband') and 'you are contributor' in gran.inner_text('.sharedbar')
    text = join(uncle, uncle_link, pin='1111')
    assert 'That PIN is not right' in text, text
    join(uncle, uncle_link, pin='2468')
    assert 'you are viewer' in uncle.inner_text('.sharedbar') and uncle.locator('.sharedbar .btn').count() == 0
    stored = b''.join(p.read_bytes() for p in STORE.rglob('*') if p.is_file() and p.suffix in ('.bin', '.json'))
    assert stored and b'Emma and James' not in stored and b'Whitby' not in stored and b'JFIF' not in stored
    print('Test 1 PASS: a shared book, a contributor and a viewer (with a PIN) join; the website holds only locked pieces')

    # 2. a contribution, approved, credited, in everyone's copy; the viewer cannot change the book
    go(gran, '#/contribute/bk-wed', '#ctext')
    gran.evaluate(PHOTO, ['p-gran', '#c9a24a'])
    gran.evaluate("contributeView.photos = ['p-gran']; drawContribThumbs()")
    gran.fill('#cname', 'Gran'); gran.fill('#ctext', 'I made the cake. It took three days!')
    gran.click('[data-act="contrib-voice"]'); gran.wait_for_selector('#rstop'); time.sleep(2.2); gran.click('#rstop')   # a voice note (a fake microphone)
    gran.wait_for_selector('#cvoice audio')
    gran.click('[data-act="send-contrib"]'); gran.wait_for_selector('text=Sent.', timeout=30000)
    assert b'three days' not in b''.join(p.read_bytes() for p in STORE.rglob('*.bin'))
    go(owner, '#/trip/bk-wed', '.sharedbar'); owner.wait_for_function("document.querySelector('[data-waiting]').textContent === '(1)'", timeout=15000)
    go(owner, '#/review/bk-wed', '.review'); assert 'I made the cake' in owner.inner_text('.review') and 'Gran' in owner.inner_text('.review')
    owner.click('[data-act="approve"]'); owner.wait_for_selector('text=Added to the book', timeout=30000)
    for pg in (gran, uncle):
        go(pg, '#/shared', '.page-title'); pg.wait_for_function("1", timeout=1000); time.sleep(3)
        go(pg, '#/trip/bk-wed', '.titleband')
        assert 'I made the cake' in pg.inner_text('#diary') and 'Added by Gran' in pg.inner_text('#diary'), pg.inner_text('main')
        assert pg.evaluate("DB.get('trips','bk-wed').then(t => t.diary[0].photos.length)") == 1
        assert pg.evaluate("DB.get('trips','bk-wed').then(t => DB.get('photos', t.diary[0].voice[0])).then(v => v.blob.type.startsWith('audio/') && v.blob.size > 1000)"), 'the voice note arrives'
        assert pg.locator('#diary audio').count() == 1
    go(uncle, '#/edit/bk-wed', '.card.note'); assert 'shared book' in uncle.inner_text('.card.note') and uncle.locator('[data-f="title"]').count() == 0
    print("Test 2 PASS: Gran's memory, photo and voice note wait, are approved, and appear in everyone's copy credited to her; the viewer cannot change the book")

    # 3. the owner changes the book and updates everyone
    go(owner, '#/edit/bk-wed', '[data-f="title"]'); owner.fill('[data-f="title"]', 'Emma and James: our wedding'); time.sleep(0.8)
    go(owner, '#/trip/bk-wed', '.sharedbar'); owner.click('[data-act="publish-shared"]'); owner.wait_for_selector('text=Everyone now has your changes', timeout=30000)
    go(uncle, '#/shared', '.page-title'); time.sleep(3)
    assert uncle.evaluate("DB.get('trips','bk-wed').then(t => t.title)") == 'Emma and James: our wedding'
    print('Test 3 PASS: the owner changes the book, taps Update for everyone, and the others receive it')

    # 4. reset all invitations
    go(owner, '#/invite/bk-wed', '[data-act="reset-shared"]'); owner.click('[data-act="reset-shared"]'); owner.wait_for_selector('text=All invitations reset', timeout=30000)
    newp = owner.context.new_page(); newp.goto('about:blank')
    other = br.new_context(**pw.devices['Pixel 7']).new_page(); other.goto(BASE); other.wait_for_selector('main.home')
    go(other, gran_link.split('/wayshelf/')[1], '.adding h1'); assert 'withdrawn' in other.inner_text('main'), other.inner_text('main')
    owner.evaluate("DB.get('trips','bk-wed').then(t => { t.title = 'After the reset'; t.collab.dirty = true; return DB.put('trips', t); })")
    go(owner, '#/trip/bk-wed', '.sharedbar'); owner.click('[data-act="publish-shared"]'); owner.wait_for_selector('text=Everyone now has your changes', timeout=30000)
    go(uncle, '#/shared', '.page-title'); time.sleep(3)
    assert uncle.evaluate("DB.get('trips','bk-wed').then(t => t.title)") == 'Emma and James: our wedding', 'an old copy no longer receives updates'
    go(uncle, '#/trip/bk-wed', '.sharedbar'); assert 'Invitations reset' in uncle.inner_text('.sharedbar'), 'and it says why'
    print('Test 4 PASS: after Reset all invitations, old invitations do not work and old copies receive no more updates')
    br.close()
srv.terminate()
assert not errors, errors

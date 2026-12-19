"""Wayshelf (free) on a plain host such as GitHub Pages: no PHP, so no share.php to answer. What needs the website's
server (local news, live flight status, sharing by link, shared books) is not offered; a book still goes as a file or a
PDF; and the light word of Tailorway shows in More.

    python tests/pages_test.py

Needs Playwright and Google Chrome; no internet.
"""
import functools, http.server, sys, tempfile, shutil, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_pages_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
for php in (SITE / 'wayshelf').glob('*.php'): php.unlink()          # as the Pages workflow does
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/wayshelf/'
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)
TRIP = {'id': 'pan', 'title': 'Panama', 'start': '2026-12-17', 'end': '2026-12-30', 'placesV': 0,
        'days': [{'date': '2026-12-18', 'title': 'Panama City', 'location': 'Panama City, Panama',
                  'items': [{'type': 'flight', 'time': '10:00', 'title': 'Flight UX55 Madrid to Panama', 'flight': 'UX55'}]}]}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Panama')
    ctx.route('**/*', lambda r: r.abort() if not r.request.url.startswith(BASE) else r.continue_())
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_function('window.DB')
    pg.wait_for_function("JSON.parse(localStorage.getItem('ws-server') || '{}').has === false", timeout=15000)
    check(True, 'no share.php here: noted as a copy without its server')
    pg.evaluate("t => { t.placesV = PLACES_VERSION; return DB.put('trips', t); }", TRIP)
    pg.evaluate("() => localStorage.setItem('ws-key-flightaware', 'fake-key-1234')")
    pg.goto(BASE + '#/book/pan'); pg.wait_for_timeout(1500)
    check(pg.locator('[data-news]').count() == 0, 'no Local news button')
    check(pg.locator('.fl-box').count() == 0, 'no live flight box, even with a FlightAware key')
    pg.goto(BASE + '#/more'); pg.wait_for_selector('.conns')
    conns = pg.inner_text('.conns')
    check('FlightAware' not in conns and 'Gemini' in conns, 'Connections: no FlightAware (it needs the server); the AI ones stay')
    check('as a file or a PDF' in pg.inner_text('main'), 'Share books says file or PDF')
    pg.locator('.tw-credit').scroll_into_view_if_needed(); cr = pg.locator('.credits', has=pg.locator('.tw-credit')).inner_text(); cr = ' '.join(cr.split())
    check('Made by Tailorway' in cr and 'Source code' in cr, 'the light word of Tailorway, and the source code, in More')
    check(pg.get_attribute('.tw-credit', 'href').startswith('https://github.com/unixuser101/wayshelf'), 'the Tailorway credit links to its page')
    check(pg.evaluate("document.querySelector('.tw-credit img').naturalWidth > 0"), 'the Tailorway mark shows')
    pg.locator('.tw-credit').scroll_into_view_if_needed(); pg.screenshot(path=str(ROOT / 'tests' / 'pages_more.png'))
    pg.click('[data-act="share-books"]'); pg.wait_for_selector('#sheet:not([hidden])')
    sh = pg.inner_text('#sheet')
    check(pg.locator('#sheet [data-act="share-link"]').count() == 0 and pg.locator('#sheet [data-act="make-shared"]').count() == 0, 'the share sheet: no link and no shared book')
    check(pg.locator('#sheet [data-act="share-file"]').count() == 1 and 'own server' in sh, 'a book still goes as a file, and it says why there is no link')
    check(not errs, 'no page errors ' + ' '.join(errs))
    b.close()
print('ALL PASS' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)

"""Editions: the same Wayshelf with an adviser's own touches from edition.js (here a made-up "Example Travel"), and
the free one with none. Checks the credits, the help's contact and site, the app's own address, and that nothing
else changes.

    python tests/edition_test.py

Needs Playwright and Google Chrome; no internet.
"""
import functools, http.server, sys, tempfile, shutil, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[1]
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)
def serve(edition):
    site = Path(tempfile.mkdtemp(prefix='ws_ed_')); shutil.copytree(ROOT / 'app', site / 'wayshelf')
    if edition: (site / 'wayshelf' / 'edition.js').write_text(edition)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(site)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{srv.server_port}/wayshelf/'
EXAMPLE = '''window.WAYSHELF_EDITION = {
  credits: 'Made with care by <a href="https://example.travel/">Example Travel</a>',
  pdfFooter: 'From Example Travel',
  appUrl: 'https://example.travel/wayshelf/',
  help: { contact: 'help@example.travel', site: 'https://example.travel/wayshelf-site/' }
};'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name, ed in (('free', None), ('Example Travel', EXAMPLE)):
        base = serve(ed)
        ctx = b.new_context(viewport={'width': 360, 'height': 780}, is_mobile=True, has_touch=True)
        ctx.route('**/share.php?a=ping', lambda r: r.fulfill(status=400, content_type='application/json', body='{}'))
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(base + '#/more'); pg.wait_for_selector('.credits')
        cr = ' '.join(pg.locator('.credits').last.inner_text().split())
        app_url = pg.evaluate('APP_URL')
        pg.goto(base + '#/help'); pg.wait_for_selector('.help-foot')
        foot = pg.inner_text('.help-foot'); links = pg.eval_on_selector_all('.help-foot a', 'a => a.map(x => x.href)')
        if ed is None:
            check('Made by Tailorway' in cr and 'Source code' in cr, 'free: Made by Tailorway, the licence and the source')
            check(app_url == base, 'free: its address is wherever it is opened')
            check('Still stuck' not in foot, 'free: no contact in the help (none is set)')
        else:
            check('Made with care by Example Travel' in cr and 'Made by Tailorway' not in cr and 'Source code' in cr, "the edition's credits, with the licence and the source still there")
            check(app_url == 'https://example.travel/wayshelf/', "the edition's own address")
            check('help@example.travel' in foot and 'https://example.travel/wayshelf-site/help/index.html' in links and 'https://example.travel/wayshelf-site/privacy.html' in links,
                  "the edition's help contact, website and privacy policy")
            check(pg.evaluate("ED.pdfFooter") == 'From Example Travel', "the edition's PDF footer is read")
        check(not errs, f'{name}: no page errors ' + ' '.join(errs))
        ctx.close()
    b.close()
print('ALL PASS' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)

"""Passport: dates from a list. A made-up traveller's stamps without a date are dated from their own list (a table,
as from their notes or social media; or lines of text), after they see each date; stamps with a date stay as they are.
A memory with no dates stamps its country undated: the list dates that stamp too, in the passport, the memory unchanged.

    python tests/stamp_dates_test.py

Needs Playwright and Google Chrome; no internet.
"""
import functools, http.server, sys, tempfile, shutil, threading
from pathlib import Path
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print('SKIP: needs Playwright'); sys.exit(0)
ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_dates_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/wayshelf/'
LIST = SITE / 'my travels.md'
LIST.write_text('''# Where we have been

| Country | First evidence | Repeats |
|---|---|---|
| Spain | 19 May 2014 (home) | Home throughout |
| Italy | 13 Oct 2018 (Sorrento) | 12-15 Oct 2018; Lake Garda 17-18 Aug 2019 |
| Malta (#70) | 15 Aug 2025 | 15-19 Aug 2025 incl. Gozo (Menorca, Spain, just before, 11 Aug 2025) |
| Israel | 19 Apr 2019 | Planned Jordan day trip 21 Apr 2019 was missed |
| France | 28 Sep 2018 (Paris) | Provence Aug 2020 |
| United Kingdom | 14 Jun 2016 | London May 2023 |
| Czech Republic (#44) | 18 Aug 2022 (Prague) | 18-19 Aug 2022 |
| Peru | 23 May 2018 (flying to Lima) | Cusco 29 May 2018 |
| Hong Kong (territory) | 6 May 2025 | 6-7 May 2025 |
| Costa Rica (#81, planned) | From 21 Dec 2099 | Not yet |

## Notes
- Jordan 2019: the Petra day trip on 21 Apr 2019 was missed.
''')
ME = {'id': 'me', 'name': 'Sam Harper', 'home': 'ES', 'photo': '', 'hidden': [], 'sites': [], 'notSites': [], 'visits': [
    {'id': 'v-it', 'cc': 'IT', 'date': '', 'note': ''}, {'id': 'v-mt', 'cc': 'MT', 'date': '', 'note': ''},
    {'id': 'v-il', 'cc': 'IL', 'date': '', 'note': ''}, {'id': 'v-fr', 'cc': 'FR', 'date': '2019', 'note': 'kept'},
    {'id': 'v-gb1', 'cc': 'GB', 'date': '', 'note': ''}, {'id': 'v-gb2', 'cc': 'GB', 'date': '', 'note': ''},
    {'id': 'v-cz', 'cc': 'CZ', 'date': '', 'note': ''}, {'id': 'v-hk', 'cc': 'HK', 'date': '', 'note': ''},
    {'id': 'v-jo', 'cc': 'JO', 'date': '', 'note': ''}, {'id': 'v-cr', 'cc': 'CR', 'date': '', 'note': ''},
    {'id': 'v-nz', 'cc': 'NZ', 'date': '', 'note': ''}]}
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_function('window.DB')
    pg.evaluate("me => DB.put('passport', me)", ME)
    mem = {'id': 'peru', 'kind': 'memory', 'title': 'Our Peru trip', 'start': '', 'end': '', 'placesV': pg.evaluate('PLACES_VERSION'),
           'places': {'Cusco, Peru': {'lat': -13.53, 'lon': -71.97, 'cc': 'PE', 'tz': 'America/Lima', 'n': 'Cusco'}},
           'days': [{'date': '', 'title': 'Cusco', 'location': 'Cusco, Peru', 'items': []}]}
    pg.evaluate("t => DB.put('trips', t)", mem)
    pg.evaluate("() => localStorage.setItem('ws-pp-later','1')")
    pg.goto(BASE + '#/passport'); pg.wait_for_selector('#ppDates')
    check('11 without a date' in pg.inner_text('#ppDates'), 'the stamps page says how many have no date (home and dated ones apart)')
    pg.click('#ppDates'); pg.wait_for_selector('#pdFile', state='attached')
    pg.set_input_files('#pdFile', str(LIST)); pg.wait_for_selector('#pdSave')
    rows = pg.locator('.pd-list li').all_inner_texts()
    print('  offered:', rows)
    txt = ' | '.join(rows)
    check(len(rows) == 8, 'eight stamps offered a date: Italy, Malta, Israel, the UK twice, Czechia, Hong Kong, and the memory\'s Peru')
    check('23 MAY 2018' in txt, "a memory's stamp with no date of its own is offered one")
    check('13 OCT 2018' in txt and '15 AUG 2025' in txt and '19 APR 2019' in txt, "each row's own first date, not one from its notes")
    check('14 JUN 2016' in txt and 'MAY 2023' in txt, "a second stamp with no date gets the country's next date")
    check('18 AUG 2022' in txt and '06 MAY 2025' in txt, 'other names: Czech Republic, Hong Kong')
    check('France' not in txt and 'Jordan' not in txt and 'Costa Rica' not in txt, 'a dated stamp kept; a country named only in the notes, or a date to come, dates nothing')
    left = pg.inner_text('.pp-sheet')
    check('still without a date: Costa Rica, Jordan, New Zealand' in left, 'the stamps the list has no date for are named')
    pg.uncheck('[data-id="v-il"]'); pg.click('#pdSave'); pg.wait_for_selector('#sheet', state='hidden')
    me = pg.evaluate("DB.get('passport', 'me')"); v = {x['id']: x['date'] for x in me['visits']}
    print('  saved:', v)
    check(me.get('stampDates', {}).get('peru|PE') == '2018-05-23', "the memory's stamp dated in the passport")
    check(pg.evaluate("DB.get('trips','peru')")['start'] == '' , 'the memory itself unchanged')
    check(v['v-it'] == '2018-10-13' and v['v-mt'] == '2025-08-15' and v['v-cz'] == '2022-08-18' and v['v-hk'] == '2025-05-06', 'the dates saved')
    check(sorted([v['v-gb1'], v['v-gb2']]) == ['2016-06-14', '2023-05'], 'both UK stamps dated, a visit each')
    check(v['v-il'] == '' and v['v-fr'] == '2019' and v['v-nz'] == '' and v['v-jo'] == '', 'an unticked one, a dated one and those not in the list unchanged')
    first = pg.locator('.pp-stamps .stamp').first.inner_text()
    check('MALTA' in first, 'the stamps page redrawn, the newest first')
    check('4 without a date' in pg.inner_text('#ppDates'), 'four left without a date')
    # lines of text, pasted, from the Countries page
    pg.goto(BASE + '#/passport/countries'); pg.wait_for_selector('#ppDates'); pg.click('#ppDates')
    pg.fill('#pdText', 'New Zealand, 2 Feb 2012\nwent to Jordan in March 2015\nIsrael 2010\n'); pg.click('#pdFind'); pg.wait_for_selector('#pdSave')
    txt = ' | '.join(pg.locator('.pd-list li').all_inner_texts()); print('  offered:', txt)
    check('02 FEB 2012' in txt and 'MAR 2015' in txt and '2010' in txt, 'pasted lines: a date, a month and a year')
    pg.click('#pdSave'); pg.wait_for_selector('#sheet', state='hidden')
    me = pg.evaluate("DB.get('passport', 'me')"); v = {x['id']: x['date'] for x in me['visits']}
    check(v['v-nz'] == '2012-02-02' and v['v-jo'] == '2015-03' and v['v-il'] == '2010' and v['v-it'] == '2018-10-13', 'saved, and the earlier dates untouched')
    pg.click('#ppDates'); pg.fill('#pdText', 'nothing here'); pg.click('#pdFind')
    check('No countries with dates' in pg.inner_text('#pdMsg'), 'a list with nothing in it says so')
    W = pg.evaluate("() => { const W = innerWidth; return [...document.querySelectorAll('.sheet *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 1; }).length }")
    check(W == 0, 'nothing runs off the screen')
    check(not errs, 'no page errors ' + ' '.join(errs))
    b.close()
print('ALL PASS' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)

"""Wayshelf on the road: What's next and Local news, in Chrome set up as a phone in Panama.

    python tests/onroad_test.py

Needs Playwright and Google Chrome. The weather, GOV.UK, news.php and flight.php are stood in for, so it needs no internet.
Covers: More, Connections: a FlightAware key checked, linked and removed; flights with a Live status link, and with the
key their gate, delay and baggage belt; the next thing on today's itinerary by the local clock and tonight's hotel (with its address, phone, reference and
directions) on the shelf and the passport; and the Local news sheet: the weather to watch, the FCDO's warning and latest
update, and the travel news with what kind of news each is.
"""
import functools, http.server, json, sys, tempfile, shutil, threading, time
from datetime import date, timedelta
from pathlib import Path
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print('SKIP: needs Playwright'); sys.exit(0)
ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_road_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
APP = SITE / 'wayshelf'
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(APP.parent)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/{APP.name}/'
from datetime import datetime, timezone
PA = datetime.now(timezone(timedelta(hours=-5)))   # Panama's clock: no summer time
T = PA.date(); NEXT = (PA + timedelta(hours=1)).strftime('%H:%M') if PA.hour < 22 else '23:59'
d = lambda k: (T + timedelta(days=k)).isoformat()
g = {'lat': 8.98, 'lon': -79.52, 'cc': 'PA', 'tz': 'America/Panama', 'n': 'Panama City'}
trip = {'id': 'pa', 'kind': 'trip', 'title': 'Panama and Costa Rica', 'start': d(-2), 'end': d(4), 'placesV': None,
  'places': {'Panama City, Panama': g, 'Boquete, Panama': {'lat': 8.78, 'lon': -82.43, 'cc': 'PA', 'tz': 'America/Panama', 'n': 'Boquete'}},
  'days': [{'date': d(-2), 'title': 'Arrive', 'location': 'Panama City, Panama', 'items': [{'type': 'hotel', 'title': 'Old hotel', 'when': 'Check-in 15:00'}]},
           {'date': d(0), 'title': 'Canal day', 'location': 'Panama City, Panama', 'items': [
               {'type': 'excursion', 'title': 'Miraflores Locks visit', 'when': 'Pick-up ' + NEXT, 'facts': [['Meeting point', 'Hotel lobby'], ['Booking reference', 'MX7731']]},
               {'type': 'hotel', 'title': 'Sortis Hotel, Spa & Casino, Autograph Collection', 'when': 'Check-in from 15:00', 'link': 'https://example.com/b', 'link_text': 'Manage booking',
                'facts': [['Address', 'Calle 56 Este, Obarrio, Panama City'], ['Phone', '+507 298 3200'], ['Booking reference', 'K7Q2LM'], ['Room', 'Deluxe king']]}]},
           {'date': d(1), 'title': 'Fly to Boquete', 'location': 'Boquete, Panama', 'items': [{'type': 'flight', 'title': 'Air Panama to David', 'facts': [['Flight', '7P 315']], 'when': 'Departs 07:30'}]},
           {'date': d(4), 'title': 'Home', 'location': 'Boquete, Panama', 'items': []}]}
news = {'items': [{'t': 'Protesters block Pan-American Highway near Panama City as teachers strike enters second week', 's': 'Reuters', 'u': 'https://example.com/1', 'd': (T).isoformat() + 'T08:00:00Z'},
                  {'t': 'Tocumen airport flights delayed by thunderstorms', 's': 'La Prensa', 'u': 'https://example.com/2', 'd': d(-1) + 'T10:00:00Z'}], 'at': 0}
gov = {'public_updated_at': '2026-12-16T16:19:55+00:00', 'details': {'alert_status': ['avoid_all_but_essential_travel_to_parts'], 'change_description': 'Removal of information about an earthquake in Panama (\u2018Warnings and insurance\u2019 page).'}}
gix = {'links': {'children': [{'details': {'country': {'name': 'Panama', 'slug': 'panama', 'synonyms': []}}}]}}
wx = [{'daily': {'time': [d(0), d(1), d(2)], 'weather_code': [95, 3, 2], 'temperature_2m_max': [31, 30, 29], 'temperature_2m_min': [24, 24, 23], 'precipitation_sum': [42, 1, 0], 'wind_gusts_10m_max': [40, 70, 20]}},
      {'daily': {'time': [d(0), d(1), d(2)], 'weather_code': [3, 3, 2], 'temperature_2m_max': [24, 24, 23], 'temperature_2m_min': [15, 15, 14], 'precipitation_sum': [0, 1, 0], 'wind_gusts_10m_max': [20, 20, 20]}}]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Panama')
    ctx.route('**/share.php?a=ping', lambda r: r.fulfill(status=400, content_type='application/json', body='{"error": "no such thing"}'))   # hosted with its server
    ctx.route('**/news.php*', lambda r: r.fulfill(json=news))
    asked = []
    def flight_php(r):
        asked.append((r.request.url, r.request.headers.get('x-wayshelf-key')))
        if r.request.headers.get('x-wayshelf-key') != 'good-key-0123456789abcd': return r.fulfill(status=401, json={'error': 'key', 'why': 'FlightAware did not accept the key.'})
        if 'f=BA1&' in r.request.url: return r.fulfill(status=404, json={'error': 'none', 'why': 'none'})
        r.fulfill(json={'flight': {'ident': '7P315', 'status': 'Scheduled / Delayed', 'cancelled': False, 'diverted': False,
            'from': {'code': 'PAC', 'city': 'Panama City', 'tz': 'America/Panama'}, 'to': {'code': 'DAV', 'city': 'David', 'tz': 'America/Panama'},
            'out': {'sched': d(1) + 'T12:30:00Z', 'est': d(1) + 'T13:15:00Z', 'actual': None}, 'in': {'sched': d(1) + 'T13:40:00Z', 'est': d(1) + 'T14:20:00Z', 'actual': None},
            'delay_out': 2700, 'delay_in': 2400, 'gate_out': '4', 'gate_in': '', 'terminal_out': '', 'terminal_in': '', 'baggage': '2', 'progress': 0}})
    ctx.route('**/flight.php*', flight_php)
    ctx.route('https://www.gov.uk/api/content/foreign-travel-advice', lambda r: r.fulfill(json=gix, headers={'Access-Control-Allow-Origin': '*'}))
    ctx.route('https://www.gov.uk/api/content/foreign-travel-advice/panama', lambda r: r.fulfill(json=gov, headers={'Access-Control-Allow-Origin': '*'}))
    ctx.route('https://api.open-meteo.com/**', lambda r: (r.fulfill(json=(wx if ',' in r.request.url.split('latitude=')[1].split('&')[0] else wx[0]) if 'precipitation' in r.request.url else wx[0], headers={'Access-Control-Allow-Origin': '*'})))
    ctx.route('https://nominatim.openstreetmap.org/**', lambda r: r.abort())
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '#/'); pg.wait_for_function('typeof DB !== "undefined"'); time.sleep(1)
    trip['placesV'] = pg.evaluate('PLACES_VERSION')
    pg.evaluate("t => DB.put('trips', t)", trip)
    pg.evaluate("() => localStorage.setItem('ws-pp-later','1')")
    pg.goto('about:blank'); pg.goto(BASE + '#/'); pg.wait_for_selector('.nextup'); time.sleep(1)
    nx = pg.inner_text('.nextup')
    assert 'NEXT · ' + NEXT in nx and 'Miraflores Locks visit' in nx and 'MX7731' in nx, nx
    assert 'TONIGHT' in nx and 'Sortis Hotel' in nx and 'K7Q2LM' in nx and '+507 298 3200' in nx and 'Old hotel' not in nx, nx
    assert pg.get_attribute('.nu-step:nth-of-type(3) .nu-links a', 'href').endswith('query=Calle%2056%20Este%2C%20Obarrio%2C%20Panama%20City'), 'directions go to the address'
    assert pg.get_attribute('.nu-fact a[href^="tel:"]', 'href') == 'tel:+5072983200'
    pg.click('[data-news]'); pg.wait_for_selector('.nw-list'); time.sleep(1)
    sh = pg.inner_text('.news-sheet')
    assert 'Panama City, Panama today' in sh and 'Thunderstorms' in sh and 'gusts to 70 km/h' in sh, sh
    assert 'advises against all but essential travel to parts of the country' in sh and 'Removal of information about an earthquake' in sh, sh
    assert 'Protesters block Pan-American Highway' in sh and 'Reuters' in sh and pg.locator('.nw-k').first.inner_text() == '✊', sh
    W = pg.evaluate("() => { const W = innerWidth; return [...document.querySelectorAll('.sheet *, main *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 1; }).map(e => e.className).slice(0,10) }")
    assert not W and not errs, (W, errs)
    pg.click('#nwClose')
    pg.goto(BASE + '#/passport'); pg.wait_for_selector('.nextup')
    assert 'Sortis Hotel' in pg.inner_text('.passport .nextup')
    # every flight has its Live status link, with no key
    pg.evaluate("() => DB.get('trips','pa').then(t => { t.days[1].items = [t.days[1].items[1]]; return DB.put('trips', t); })")   # today: only the hotel, so tomorrow's flight is next
    pg.goto('about:blank'); pg.goto(BASE + '#/'); pg.wait_for_selector('.nextup')
    assert pg.locator('.nextup a[href="https://www.flightaware.com/live/flight/7P315"]').count() == 1, pg.inner_html('.nextup')
    assert not asked and pg.locator('[data-flight]').count() == 0, 'no key: nothing is looked up'
    # More, Connections: a wrong key is refused, a good one checked and linked
    pg.goto(BASE + '#/more'); pg.wait_for_selector('[data-conn="flightaware"]')
    pg.fill('[data-conn-key="flightaware"]', 'wrong-key-0123456789abcd'); pg.click('[data-conn-save="flightaware"]'); pg.wait_for_selector('.conn-note.bad')
    assert 'did not accept' in pg.inner_text('.conn-note.bad') and not pg.evaluate("localStorage.getItem('ws-key-flightaware')")
    pg.fill('[data-conn-key="flightaware"]', 'good-key-0123456789abcd'); pg.click('[data-conn-save="flightaware"]'); pg.wait_for_selector('text=Linked with your key ending')
    assert pg.evaluate("localStorage.getItem('ws-key-flightaware')") == 'good-key-0123456789abcd'
    # with the key: the flight's gate, delay and belt in What's next
    pg.goto(BASE + '#/'); pg.wait_for_selector('.fl-live')
    fl = pg.inner_text('.fl-live')
    assert 'Delayed' in fl and '45 min late' in fl and 'Now leaves 08:15' in fl and 'Gate 4' in fl and 'belt 2' in fl and 'Due 09:20' in fl, fl
    assert 'f=7P315&d=' + d(1) in asked[-1][0] and asked[-1][1] == 'good-key-0123456789abcd'
    pg.locator('.nextup').screenshot(path=str(SITE / 'flight.png'))
    # and the key can be taken off the phone
    pg.goto(BASE + '#/more'); pg.wait_for_selector('[data-conn-off]'); pg.locator('.conns').screenshot(path=str(SITE / 'conns.png')); pg.on('dialog', lambda dl: dl.accept()); pg.click('[data-conn-off]')
    pg.wait_for_selector('[data-conn-key="flightaware"]'); assert not pg.evaluate("localStorage.getItem('ws-key-flightaware')")
    print("PASS: Connections: a FlightAware key refused when wrong, linked when right and removed; every flight with its Live status link, and with the key its delay, gate and baggage belt. "
          "What's next (the next thing by Panama's clock, and tonight's hotel with its address, phone, reference and directions) on the shelf and the passport; "
          "Local news: the weather to watch, the FCDO's warning and latest update, and the travel news, each marked with its kind, nothing off the side of the screen")
    b.close()

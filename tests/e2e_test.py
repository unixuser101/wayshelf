"""Wayshelf, end to end: an adviser's trips (tests/adviser.py) opened
in the real Wayshelf (app/) in Chrome set up as a phone.

    python tests/e2e_test.py

Needs Playwright (pip install playwright) and Google Chrome; it skips itself without them. Pretend website on 127.0.0.1:
/wayshelf/ (the app) and /shelf-test/ (a client's shelf, behind a pretend PIN: the files need the cookie "pin=ok").
Covers:
  1. an adviser's itinerary and a memory pass the format check; without the PIN nothing is added; with it both arrive
  2. the itinerary reads as written (booking, its Confirmed label, the adviser); the memory has its painted cover, unlettered
  3. the client's own diary entry and photo are kept when the adviser changes the trip, and the change arrives
  4. a trip in a newer format is not shown half-understood: the shelf asks for the newest Wayshelf
  5. the traveller's own trip: made, shared as a file, deleted, opened again; the shelf opens with no signal
"""
import functools, http.server, json, shutil, sys, tempfile, threading, time
from datetime import date, timedelta
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
    from PIL import Image
except ImportError:
    print('SKIP: needs Playwright and Pillow'); sys.exit(0)

ROOT = Path(__file__).resolve().parents[1]
import adviser as W

SITE = Path(tempfile.mkdtemp(prefix='ws_e2e_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
SHELF = SITE / 'shelf-test'
T = date.today()


def picture(path, colour):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new('RGB', (1200, 800), colour).save(path)


# ---- an itinerary, as an adviser sends it, and a memory with its diary
itin = SHELF / 'trips' / 'st-2027-0001'
picture(itin / 'images' / 'hero.jpg', (30, 110, 90)); picture(itin / 'images' / 'day1.jpg', (180, 90, 40))


def publish_itinerary(hotel, stamp, version=None):
    data = {'title': 'Costa Rica', 'destination': 'Costa Rica', 'customer': 'Mr & Mrs Harper', 'hero': 'H', 'introduction': 'Rainforest and volcanoes.',
            'brand': {'name': 'Sample Travel', 'email': 'hello@example.test', 'telephone': '01234 567890'}, 'reference': 'ST-2027-0001',
            'days': [{'iso': (T + timedelta(days=20 + i)).isoformat(), 'title': f'Day {i + 1}', 'location': 'San José, Costa Rica', 'image': 'D' if i == 0 else '',
                      'items': [{'type': 'Hotel', 'title': hotel, 'facts': [('Reference', 'SAMPLE9', 'info')], 'status': ('booked', 'Confirmed')}] if i == 0 else []}
                     for i in range(3)]}
    t = W.write_trip(itin, data, lambda p, k: {'H': 'images/hero.jpg', 'D': 'images/day1.jpg'}.get(p, ''), 'tw-st-2027-0001', 'itinerary', stamp=stamp)
    if version:
        t['version'] = version
        (itin / 'trip.json').write_text(json.dumps(t), encoding='utf-8')
    return t


mem_dir = SHELF / 'trips' / 'memory-1'
picture(mem_dir / 'cover.jpg', (120, 60, 140)); picture(mem_dir / 'pictures' / 'a.webp', (60, 120, 160)); picture(mem_dir / 'diary' / 'd1.webp', (200, 160, 60))
memory = W.write_memory(mem_dir, {'title': 'Menorca and Malta', 'start': '2025-07-01', 'end': '2025-07-07', 'dates': 'Summer 2025',
                                  'data': {'pacing': '7 Days', 'body': '**Ancient** stones', 'photos': [{'file': 'a.webp', 'caption': 'Naveta'}], 'stops': []}},
                        [{'id': '1', 't': 1, 'day': '2025-08-11', 'place': 'Valletta', 'country': 'Malta', 'text': 'Fort St Elmo', 'photos': ['d1.webp']}], 'tw-memory-1', 'm1')


def publish_shelf(stamp_itin):
    W.write_shelf(SHELF, {'name': 'Sample Travel'}, 'Mr & Mrs Harper',
                  [{'id': 'tw-st-2027-0001', 'slug': 'st-2027-0001', 'title': 'Costa Rica', 'stamp': stamp_itin},
                   {'id': 'tw-memory-1', 'slug': 'memory-1', 'title': 'Menorca and Malta', 'stamp': 'm1'}])


t1 = publish_itinerary('Hotel Grano de Oro', 's1')
publish_shelf('s1')
assert W.check(t1, itin) == [] and W.check(memory, mem_dir) == [], (W.check(t1, itin), W.check(memory, mem_dir))


class Site(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webp': 'image/webp', '.json': 'application/json'}
    def log_message(self, *a): pass
    def do_GET(self):                          # the PIN gate: a shelf's files need the cookie
        if self.path.startswith('/shelf-test/') and 'pin=ok' not in (self.headers.get('Cookie') or ''):
            self.send_response(403); self.send_header('X-Tw-Gate', 'pin'); self.send_header('Content-Type', 'text/plain'); self.end_headers()
            self.wfile.write(b'PIN required'); return
        return super().do_GET()


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Site, directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}'
ADD = BASE + '/wayshelf/#/add?from=%2Fshelf-test%2Fwayshelf.json'
errors = []

with sync_playwright() as pw:
    try:
        br = pw.chromium.launch(channel='chrome')
    except Exception:
        print('SKIP: Google Chrome not found'); sys.exit(0)
    ctx = br.new_context(**pw.devices['Pixel 7'], accept_downloads=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('dialog', lambda d: d.accept())

    def fresh(hash_):
        pg.goto('about:blank'); pg.goto(BASE + '/wayshelf/' + hash_)

    def db(js):
        return pg.evaluate(js)

    # 1. the PIN
    pg.goto(ADD); pg.wait_for_selector('.adding h1')
    assert 'could not be added' in pg.inner_text('.adding h1') and 'PIN' in pg.inner_text('.adding')
    ctx.add_cookies([{'name': 'pin', 'value': 'ok', 'url': BASE + '/shelf-test/'}])
    pg.goto('about:blank'); pg.goto(ADD); pg.wait_for_selector('text=Your holidays are on your shelf', timeout=30000)
    assert '2 holidays from Sample Travel' in pg.inner_text('.adding')
    print('Test 1 PASS: both trips pass the format check; without the PIN nothing is added, with it both arrive')

    # 2. as written
    fresh('#/trip/tw-st-2027-0001'); pg.wait_for_selector('.item h4')
    assert pg.inner_text('.item h4') == 'Hotel Grano de Oro' and pg.inner_text('.item .chip') == 'Confirmed' and 'Reference: SAMPLE9' in pg.inner_text('.item')
    assert 'Sample Travel' in pg.inner_text('.bookfoot') and pg.locator('#contact').count() == 1
    fresh('#/memories'); pg.wait_for_selector('.book.memories')
    assert pg.locator('.book.memories .lt').count() == 0, 'a painted cover is not lettered again'
    m = db("DB.get('trips','tw-memory-1')")
    assert m['kind'] == 'memory' and [e['text'] for e in m['diary']] == ['Fort St Elmo'] and db(f"DB.get('photos','{m['cover']}').then(p => !!p)")
    print('Test 2 PASS: the itinerary reads as written (booking, Confirmed, the adviser); the memory has its painted cover, unlettered, and its diary')

    # 3. the client's own diary and photo survive the adviser's change
    fresh('#/edit/tw-st-2027-0001'); pg.wait_for_selector('.card.note')
    pg.click('[data-act="diary-add"]'); pg.wait_for_selector('[data-f="diary.0.text"]'); pg.fill('[data-f="diary.0.text"]', 'Cannot wait!'); time.sleep(0.8)
    db("DB.get('trips','tw-st-2027-0001').then(t => { t.myPhotos = ['mine1']; return DB.put('trips', t); })")
    publish_itinerary('Hotel Presidente', 's2'); publish_shelf('s2')
    fresh('#/'); pg.wait_for_selector('main.home'); db('checkFeeds(true)'); time.sleep(3)
    t = db("DB.get('trips','tw-st-2027-0001')")
    assert t['days'][0]['items'][0]['title'] == 'Hotel Presidente' and [e['text'] for e in t['diary'] if e.get('mine')] == ['Cannot wait!'] and t['myPhotos'] == ['mine1']
    print("Test 3 PASS: the adviser's change arrives; the client's own diary entry and photo are kept")

    # 4. a trip in a newer format (a format beyond what this Wayshelf understands)
    understood = int(__import__('re').search(r'FORMAT_VERSION = (\d+)', (ROOT / 'app' / 'app.js').read_text(encoding='utf-8')).group(1))
    assert understood >= W.VERSION, 'Wayshelf must understand what an adviser sends'
    publish_itinerary('Hotel Future', 's3', version=understood + 1); publish_shelf('s3')
    db('checkFeeds(true)'); time.sleep(3)
    t = db("DB.get('trips','tw-st-2027-0001')")
    assert t['days'][0]['items'][0]['title'] == 'Hotel Presidente', 'a newer trip is not taken half-understood'
    publish_itinerary('Hotel Presidente', 's2'); publish_shelf('s2')
    print('Test 4 PASS: a trip in a newer format waits for the newest Wayshelf; the copy on the phone stays as it was')

    # 5. the traveller's own trip
    fresh('#/'); pg.wait_for_selector('.fab'); pg.click('.fab'); pg.click('[data-kind="trip"]'); pg.wait_for_selector('[data-f="title"]')
    pg.fill('[data-f="title"]', 'Weekend in Porto'); pg.fill('[data-f="destination"]', 'Porto, Portugal')
    pg.fill('[data-f="start"]', (T + timedelta(days=30)).isoformat()); pg.fill('[data-f="end"]', (T + timedelta(days=32)).isoformat()); time.sleep(0.8)
    pg.click('[data-act="make-days"]'); pg.wait_for_selector('.dayrow')
    assert pg.locator('.dayrow').count() == 3
    pg.click('text=‹ Done'); pg.wait_for_selector('.titleband')
    pg.click('.topbar [data-act="share"]'); pg.wait_for_selector('[data-act="share-file"]')
    with pg.expect_download() as dl:
        pg.click('[data-act="share-file"]')
    f = SITE / 'porto.wayshelf'; dl.value.save_as(f)
    assert json.loads(f.read_text(encoding='utf-8'))['title'] == 'Weekend in Porto'
    pg.click('text=Edit'); pg.wait_for_selector('[data-act="trip-del"]'); pg.click('[data-act="trip-del"]'); pg.wait_for_selector('.page-title:text("Trips")')
    with pg.expect_file_chooser() as fc:
        pg.click('.fab'); pg.click('#sheet [data-act="import"]')
    fc.value.set_files(str(f)); pg.wait_for_selector('.titleband')
    assert pg.inner_text('.titleband h1') == 'Weekend in Porto'
    time.sleep(1)
    assert db('navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))')
    ctx.set_offline(True); fresh('#/trips'); pg.wait_for_selector('.page-title', timeout=15000)
    assert pg.locator('.tcard').count() + pg.locator('.book:not(.empty)').count() == 3 and 'No signal' in pg.inner_text('#band')
    fresh('#/'); pg.wait_for_selector('main.home', timeout=15000)              # Home opens with no signal too
    ctx.set_offline(False)
    print("Test 5 PASS: the traveller's own trip is made, shared, deleted and opened again; the shelf opens with no signal")

    # 6. life's moments
    def new_event(kind, title, person, start, end=''):
        fresh('#/'); pg.wait_for_selector('.fab'); pg.click('.fab'); pg.click(f'[data-kind="event:{kind}"]'); pg.wait_for_selector('[data-f="person"]')
        pg.fill('[data-f="title"]', title); pg.fill('[data-f="person"]', person); pg.fill('[data-f="start"]', start)
        if end: pg.fill('[data-f="end"]', end)
        time.sleep(0.8)
        return pg.evaluate("location.hash").split('/')[-1]
    soon = T + timedelta(days=10)
    wid = new_event('wedding', 'Our wedding', 'Emma and James', soon.replace(year=soon.year - 25).isoformat())
    assert pg.is_checked('[data-f="yearly"]') and 'Wedding day' in pg.inner_text('.editor')
    mid = new_event('memoriam', 'Grandad', 'Arthur Bell', '1931-05-02', (T + timedelta(days=3)).replace(year=T.year - 5).isoformat())
    assert not pg.is_checked('[data-f="yearly"]') and 'Died' in pg.inner_text('.editor')
    pg.check('[data-f="yearly"]'); time.sleep(0.8)
    new_event('birthday', "Mum's 80th", 'Mum', '2024-03-09')
    fresh('#/'); pg.wait_for_selector('.soon')
    soon_text = pg.inner_text('.soon')
    assert 'Emma and James: 25th wedding anniversary' in soon_text and 'In 10 days' in soon_text and 'Remembering Arthur Bell, 5 years' in soon_text, soon_text
    assert pg.locator('main.home .shelf').count() == 0, 'the books are on Trips and Occasions, not on Home'
    fresh('#/occasions'); pg.wait_for_selector('.shelf')
    assert pg.locator('.soon').count() == 0, 'the dates coming round are on Home'
    heads = [x.strip() for x in pg.locator('.shelf h2').all_inner_texts()]
    assert any('Weddings & relationships' in x for x in heads) and any('Celebrations & occasions' in x for x in heads) and 'Forever Remembered' in heads[-1], heads
    assert pg.locator('.shelf.memoriam .lb').inner_text() == f'1931–{T.year - 5}'
    fresh(f'#/trip/{mid}'); pg.wait_for_selector('.titleband')
    assert pg.inner_text('.titleband .kick').upper() == 'FOREVER REMEMBERED' and '2 May 1931' in pg.inner_text('.titleband .row2')
    fresh(f'#/trip/{wid}'); pg.wait_for_selector('.titleband')
    pg.click('.topbar [data-act="share"]'); pg.wait_for_selector('[data-act="share-file"]')
    with pg.expect_download() as dl:
        pg.click('[data-act="share-file"]')
    f2 = SITE / 'wedding.wayshelf'; dl.value.save_as(f2)
    shared = json.loads(f2.read_text(encoding='utf-8'))
    assert shared['kind'] == 'event' and shared['event'] == 'wedding' and shared['version'] == 2
    print("Test 6 PASS: life's moments sit on the shelves of their categories (Forever Remembered last), with the right words, and come round each year; shared as format 2")

    # 7a. flights on the map airport to airport (a flight's legs, from an adviser), the days' own places around them
    def ap(code, lat, lon): return {'name': code, 'code': code, 'lat': lat, 'lon': lon}
    SVQ, MAD, PTY, BZE, YYZ, LHR = ap('SVQ', 37.42, -5.89), ap('MAD', 40.49, -3.57), ap('PTY', 9.07, -79.38), ap('BZE', 17.54, -88.3), ap('YYZ', 43.68, -79.63), ap('LHR', 51.47, -0.46)
    flights = {'places': {'Seville': {'lat': 37.39, 'lon': -5.99, 'n': 'Seville'}, 'Madrid': {'lat': 40.42, 'lon': -3.7, 'n': 'Madrid'},
                          'Panama City': {'lat': 8.99, 'lon': -79.52, 'n': 'Panama City'}, 'Caye Caulker': {'lat': 17.74, 'lon': -88.03, 'n': 'Caye Caulker'},
                          'Belize City': {'lat': 17.5, 'lon': -88.2, 'n': 'Belize City'}, 'Toronto': {'lat': 43.71, 'lon': -79.4, 'n': 'Toronto'},
                          'London': {'lat': 51.51, 'lon': -0.13, 'n': 'London'}},
               'days': [{'date': '2028-12-16', 'title': 'Adventure Begins', 'location': 'Seville - Madrid', 'items': [{'type': 'flight', 'title': 'Seville to Panama',
                         'legs': [{'date': '2028-12-16', 'from': SVQ, 'to': MAD}, {'date': '2028-12-17', 'from': MAD, 'to': PTY}]}]},
                        {'date': '2028-12-17', 'title': 'Flight to Panama', 'location': 'Panama City'},
                        {'date': '2029-01-09', 'title': 'Caye Caulker -> Belize City', 'location': 'Belize City', 'items': [{'type': 'flight', 'title': 'Home',
                         'legs': [{'date': '2029-01-09', 'from': BZE, 'to': YYZ}, {'date': '2029-01-10', 'from': YYZ, 'to': LHR}, {'date': '2029-01-11', 'from': LHR, 'to': SVQ}]}]},
                        {'date': '2029-01-10', 'title': 'Depart Toronto to the UK', 'location': 'Toronto'},
                        {'date': '2029-01-11', 'title': 'Land LHR, flight home to Seville', 'location': 'Seville'}]}
    path = pg.evaluate('t => mapRoute(t)', flights)
    # (Panama to Caye Caulker here skips the days between: 1,600 km in a day is taken as a flight)
    assert [(p['n'], p['mode']) for p in path] == [('SVQ', 'land'), ('MAD', 'air'), ('PTY', 'air'), ('Caye Caulker', 'air'), ('BZE', 'land'),
                                                  ('YYZ', 'air'), ('LHR', 'air'), ('SVQ', 'air')], path
    assert pg.evaluate('t => mapRoute(t)', {'days': [{'location': 'Seville'}], 'places': {}}) == []
    ferry = {'title': 'San Ignacio -> Caracol -> Ferry to Caye Caulker', 'items': [{'type': 'ferry', 'title': 'Belize Port -> Caye Caulker'}]}
    assert pg.evaluate('([d, n]) => modeTo(d, n)', [ferry, 'Caye Caulker']) == 'ship' and pg.evaluate('([d, n]) => modeTo(d, n)', [ferry, 'Caracol']) == 'land'
    assert pg.evaluate('([d, n]) => modeTo(d, n)', [{'title': 'Ferry to Valletta'}, 'Valletta']) == 'ship'
    # a port and an island 33 km out are two places joined by a ferry, there and back
    island = {'places': {'Belize Port': {'lat': 17.4848, 'lon': -88.2061, 'n': 'Belize Port'}, 'Caye Caulker': {'lat': 17.7347, 'lon': -88.0325, 'n': 'Caye Caulker'},
                         'Belize City': {'lat': 17.5157, 'lon': -88.1949, 'n': 'Belize City'}},
              'days': [{'title': 'Ferry to Caye Caulker', 'location': 'Caye Caulker', 'items': [{'type': 'ferry', 'title': 'Belize Port -> Caye Caulker'}]},
                       {'title': 'Caye Caulker -> Belize City', 'location': 'Belize City'}]}
    assert [(p['n'], p['mode']) for p in pg.evaluate('t => mapRoute(t)', island)] == [('Belize Port', 'land'), ('Caye Caulker', 'ship'), ('Belize City', 'ship')]
    # without the flight's legs, a flight item takes you to where it goes, not from where it leaves
    fl = {'items': [{'type': 'flight', 'title': 'Belize City to Toronto'}]}
    assert pg.evaluate('([d, n]) => modeTo(d, n)', [fl, 'Toronto']) == 'air' and pg.evaluate('([d, n]) => modeTo(d, n)', [fl, 'Belize City']) == 'land'
    assert pg.evaluate('([d, n]) => modeTo(d, n)', [{'title': 'Land LHR, flight home to Seville'}, 'Seville']) == 'air'
    print('Test 7a PASS: flights go on the map airport to airport (Seville, Madrid, Panama; Belize, Toronto, London, Seville), the day\'s own places around them;'
          ' each part of the way is marked by air, by boat (a ferry to it) or by road')

    # 7. places worked out from the whole trip, never from a name alone (needs the internet: Open-Meteo's place search)
    ca = {'destination': 'Panama, Costa Rica, Guatemala & Belize', 'days': [{'date': '', 'title': tt, 'location': loc} for loc, tt in [
        ('Seville - Madrid', ''), ('Panama City', ''), ('San Blas, Panama', ''), ('San Jose', 'Panama City -> San Jose'), ('Arenal', ''),
        ('Monteverde, Costa Rica', ''), ('Antigua', ''), ('Antigua, Guatemala', ''), ('', 'Antigua -> Takalik Abaj -> San Pedro'),
        ('Flores', ''), ('San Ignacio', ''), ('Belize City', ''), ('Seville', '')]]}
    try:
        got = pg.evaluate('t => resolvePlaces(t)', ca)
    except Exception:
        got = None
    if not got or not any(got.values()):
        print('Test 7 SKIP: no internet for the place search')
    else:
        def where(n): g = got.get(n); return g and (round(g['lat']), round(g['lon']))
        assert all(5 <= got[n]['lat'] <= 19 and -93 <= got[n]['lon'] <= -76 for n in got if got[n] and n not in ('Madrid', 'Seville')), got
        assert where('San Jose') == (10, -84) and got['Antigua']['tz'] == 'America/Guatemala' and got['Flores']['tz'] == 'America/Guatemala', got
        assert where('Madrid') == (40, -4) and where('Seville') == (37, -6), 'home, first and last day, is Spain'
        assert got['San Pedro']['tz'] == 'America/Guatemala', 'a day with no place ends where its title route ends'
        # the route follows the itinerary out and home: flights, "A -> B" titles, airport codes, a name spelt two ways
        trip = {'destination': 'Panama, Costa Rica, Guatemala & Belize', 'days': [
            {'title': 'Adventure Begins', 'location': 'Seville - Madrid', 'items': [{'type': 'flight', 'title': 'Flight Seville to Madrid'}]},
            {'title': 'Flight to Panama', 'location': 'Panama City'},
            {'title': 'Panama City -> San Jose', 'location': 'San Jose', 'items': [{'type': 'flight', 'title': 'Panama to San Jose'}]},
            {'title': 'Manuel Antonio National Park', 'location': 'Manuel Antonio, Costa Rica'},
            {'title': 'Flores Guatemala -> San Ignacio Belize', 'location': 'San Ignacio'},
            {'title': 'Caye Caulker -> Belize ->Toronto', 'location': 'Belize City', 'items': [{'type': 'flight', 'title': 'Belize City to Toronto'}]},
            {'title': 'Depart Torronto to the UK', 'location': 'Torronto'},
            {'title': 'Land LHR , flight home to Seville', 'location': 'Seville'}]}
        stops = pg.evaluate('t => routeOf(t).stops', trip)
        assert stops == ['Seville', 'Madrid', 'Panama City', 'San Jose', 'Manuel Antonio, Costa Rica', 'Flores, Guatemala', 'San Ignacio, Belize',
                         'Caye Caulker', 'Belize City', 'Toronto', 'Torronto', 'London', 'Seville'], stops
        g2 = pg.evaluate('t => resolvePlaces(t)', trip)
        def at(n): g = g2.get(n); return g and (round(g['lat']), round(g['lon']))
        assert at('Madrid') == (40, -4) and at('Toronto') == (44, -79) and at('Torronto') == (44, -79) and at('London') == (52, 0), g2
        assert g2['Belize City']['tz'] == 'America/Belize' and g2['San Jose']['tz'] == 'America/Costa_Rica', g2
        print('Test 7 PASS: San Jose is in Costa Rica, Antigua and Flores in Guatemala, Seville in Spain: places come from the whole trip, not a name alone;'
              ' the route goes as the itinerary does, Seville, Madrid, Panama … Belize City, Toronto, London, Seville')
    # 8. the traveller's passport: each person's own, stamped by their trips, with region badges and collections
    pv = pg.evaluate('PLACES_VERSION')
    pg.evaluate("DB.all('trips').then(l => Promise.all(l.map(t => DB.del('trips', t.id))))")      # a traveller with this one trip only
    def gt(lat, lon, cc, tz): return {'lat': lat, 'lon': lon, 'cc': cc, 'tz': tz}
    pg.evaluate('''t => DB.put('trips', t)''', {'id': 'pp-trip', 'kind': 'trip', 'title': 'Maya trail: Belize and Guatemala', 'start': '2024-02-01', 'end': '2024-02-06',
        'placesV': pv, 'places': {'Belize City': gt(17.5, -88.2, 'BZ', 'America/Belize'), 'Antigua, Guatemala': gt(14.56, -90.73, 'GT', 'America/Guatemala'),
                                  'Flores': gt(16.92, -89.9, 'GT', 'America/Guatemala'), 'San Jose': gt(9.93, -84.08, '', 'America/Costa_Rica'),
                                  'Panama City': gt(8.99, -79.52, 'PA', 'America/Panama')},
        'days': [{'date': '2024-02-01', 'title': 'Arrive', 'location': 'Belize City'}, {'date': '2024-02-02', 'title': 'Tikal at sunrise', 'location': 'Flores'},
                 {'date': '2024-02-04', 'title': 'Antigua and Quirigua', 'location': 'Antigua, Guatemala'},
                 {'date': '2024-02-05', 'title': 'On to Costa Rica', 'location': 'San Jose'}, {'date': '2024-02-06', 'title': 'Panama', 'location': 'Panama City'}]})
    soon = (date.today() + timedelta(days=60)).isoformat()                       # a trip still to come: no stamps yet
    pg.evaluate('''t => DB.put('trips', t)''', {'id': 'pp-future', 'kind': 'trip', 'title': 'Japan in spring', 'start': soon, 'end': soon, 'placesV': pv,
        'places': {'Kyoto': gt(35.01, 135.77, 'JP', 'Asia/Tokyo')}, 'days': [{'date': soon, 'title': 'Kyoto', 'location': 'Kyoto'}]})
    pg.goto('about:blank'); pg.goto(f'{BASE}/wayshelf/#/'); pg.wait_for_selector('text=Set up your traveller')
    pg.click('text=Set it up'); pg.wait_for_selector('.pp-cover')
    pg.fill('#ppName', 'Alex'); pg.locator('#ppName').dispatch_event('change'); time.sleep(0.5)
    pg.select_option('#ppHome', 'ES'); time.sleep(0.5)
    stats = pg.inner_text('.pp-stats')
    assert stats.startswith('4') and 'countries visited' in stats, stats                    # Belize, Guatemala, Costa Rica (by its time zone), Panama
    stamps = pg.locator('.stamp').all_inner_texts()
    assert any('GUATEMALA' in s and '02 FEB 2024' in s and 'Maya trail' in s for s in stamps), stamps
    assert not any('JAPAN' in s for s in stamps) and 'still to come' in stats, 'a trip to come stamps nothing yet, but is counted as to come'
    # the world map: the countries visited coloured in, home in gold, the rest plain
    assert pg.get_attribute('#ppMap path[data-cc="GT"]', 'class') == 'on' and pg.get_attribute('#ppMap path[data-cc="ES"]', 'class') == 'home'
    assert pg.get_attribute('#ppMap path[data-cc="JP"]', 'class') == '' and pg.get_attribute('#ppMap path[data-cc="FR"]', 'class') == ''
    medals = pg.locator('.medal').all_inner_texts()
    assert any('Central America' in m and '4 of 7' in m and 'Bronze' in m for m in medals), medals                  # 57%: bronze
    assert any('World 100' in m and '5 of 100 places on the World List' in m and '95 more for World 100' in m for m in medals), medals   # home included
    miles = pg.inner_text('.pp-miles')
    assert 'Your first title comes at 10 places' in miles and 'Wanderer' in miles and '5 to go' in miles and 'Pathfinder' in miles and 'World Legend' in miles, miles      # the named milestones
    assert pg.locator('.pp-cover .pp-pin.bronze[title^="Central America"]').count() == 1, 'the badges earned are pinned to the cover'
    # sights are the traveller's call: the trip's World Heritage sites wait as suggestions until answered
    pg.wait_for_selector('.pp-ask')
    ask = pg.inner_text('.pp-ask')
    assert all(n in ask for n in ('Tikal National Park', 'Antigua Guatemala', 'Quiriguá')) and "Takalik" not in ask, ask
    assert not any(m.startswith(flag) for m in medals for flag in ('🇬🇹',)) and not any('Guatemala' in m and 'of 4 sites' in m and '3 of' in m for m in medals)
    for sid in ('whs-64', 'whs-65', 'whs-149'):                                                     # Tikal, Antigua, Quiriguá: seen
        pg.click(f'[data-yes="{sid}"]'); time.sleep(0.4)
    medals = pg.locator('.medal').all_inner_texts()
    assert any('Guatemala' in m and '3 of 4 sites' in m and 'Silver' in m for m in medals), medals                   # 75%: silver
    if pg.locator('[data-no]').count():                                                                # anything else: not this time
        nid = pg.locator('[data-no]').first.get_attribute('data-no'); pg.click(f'[data-no="{nid}"]'); time.sleep(0.4)
        assert pg.locator(f'[data-no="{nid}"]').count() == 0
    # a country, tapped on the map: its World Heritage sites and its places on the World List to tick
    pg.click('#ppMap path[data-cc="GT"]'); pg.wait_for_selector('.pp-land-sheet')
    assert 'Takalik Abaj' in pg.inner_text('.pp-land-sheet') and pg.is_checked('[data-site="whs-64"]')
    pg.check('[data-site="whs-1663"]'); pg.wait_for_function("document.querySelector('[data-site=whs-1663]') && document.querySelector('[data-site=whs-1663]').checked")
    pg.click('#ppcClose'); time.sleep(0.5)
    assert any('Guatemala' in m and '4 of 4 sites' in m and 'Gold' in m for m in pg.locator('.medal').all_inner_texts())
    # the World Heritage sites seen, by country: a tap on the number
    pg.click('.pp-stats [data-whs-list]'); pg.wait_for_selector('.whs-list')
    wl = pg.inner_text('.whs-list'); assert 'Guatemala' in wl and '4 of 4' in wl and 'Tikal National Park' in wl, wl
    pg.click('#whsClose'); time.sleep(0.5)
    # a badge tapped, to edit its places: a country's sites, the Seven Wonders, a region's countries
    pg.click('.medal[data-landbadge="GT"]'); pg.wait_for_selector('.pp-land-sheet [data-site="whs-64"]'); pg.click('#ppcClose'); time.sleep(0.5)
    w7 = lambda: next(m for m in pg.locator('.medal').all_inner_texts() if 'Seven Wonders' in m)
    pg.click('.medal[data-wonders]'); pg.wait_for_selector('#ppwClose')
    was = pg.is_checked('[data-site="w7-petra"]'); pg.click('[data-site="w7-petra"]'); time.sleep(0.4)
    assert pg.is_checked('[data-site="w7-petra"]') != was
    pg.click('[data-site="w7-petra"]'); time.sleep(0.4); pg.click('#ppwClose'); time.sleep(0.5)
    pg.click('.medal[data-region="central-america"]'); pg.wait_for_selector('#pprClose')
    assert pg.is_checked('#sheet input[data-cc="GT"]') and pg.is_disabled('#sheet input[data-cc="GT"]'), 'Guatemala is from a trip'
    assert not pg.is_checked('#sheet input[data-cc="HN"]'); pg.click('#sheet input[data-cc="HN"]'); pg.wait_for_function("document.querySelector('#sheet input[data-cc=HN]') && document.querySelector('#sheet input[data-cc=HN]').checked")
    pg.click('#pprClose'); time.sleep(0.5)
    ca = next(m for m in pg.locator('.medal').all_inner_texts() if 'Central America' in m)
    pg.click('.medal[data-region="central-america"]'); pg.wait_for_selector('#pprClose'); pg.click('#sheet input[data-cc="HN"]')
    pg.wait_for_function("document.querySelector('#sheet input[data-cc=HN]') && !document.querySelector('#sheet input[data-cc=HN]').checked"); pg.click('#pprClose'); time.sleep(0.5)
    ca2 = next(m for m in pg.locator('.medal').all_inner_texts() if 'Central America' in m)
    assert int(ca.split(' of ')[0].split()[-1]) == int(ca2.split(' of ')[0].split()[-1]) + 1, (ca, ca2)
    # a tick far down a long list keeps the place (the sheet is drawn again, not sent back to the top)
    pg.locator('[data-region="europe"]').first.click(); pg.wait_for_selector('#pprClose')
    pg.evaluate("document.querySelector('#sheet .sheet-in').scrollTop = 99999"); y0 = pg.evaluate("document.querySelector('#sheet .sheet-in').scrollTop")
    assert y0 > 150, y0
    for _ in range(2):                                                   # Portugal ticked, then unticked
        pg.click('#sheet input[data-cc="PT"]'); time.sleep(0.5)
        assert abs(pg.evaluate("document.querySelector('#sheet .sheet-in').scrollTop") - y0) < 5
    pg.click('#pprClose'); time.sleep(0.4)
    # the World List: a country been to counts, a place of its own is ticked by hand
    pg.goto(f'{BASE}/wayshelf/#/passport/places'); pg.wait_for_selector('#ppFind')
    assert pg.is_checked('.pp-c[data-id="p-gt"] input') and pg.is_disabled('.pp-c[data-id="p-gt"] input')
    n0 = int(pg.inner_text('.pp-count b')); pg.fill('#ppFind', 'canary'); pg.check('.pp-c[data-id="p-canary-islands"] input'); time.sleep(0.5)
    assert int(pg.inner_text('.pp-count b')) == n0 + 1
    # the list itself: every country and territory once, no id twice
    lst = pg.evaluate('worldList()'); ids = [p['id'] for p in lst]
    assert len(ids) == len(set(ids)) and sum(p['main'] for p in lst) == 250 and len(ids) > 340, len(ids)
    # ticks from an earlier Wayshelf: moved to the same places, one the list does not have kept but not counted
    moved = pg.evaluate("""() => worldList().then(l => { const me = { places: ['p-sicily'], tcc: ['tcc-sicily', 'tcc-balearic-islands-ibiza-mallorca-minorca', 'tcc-guinea-bissau',
      'tcc-samoa-american', 'tcc-ireland-northern', 'tcc-nevis', 'tcc-morocco-spanish-ceuta-melilla'] }; placeTicks(me, l); placeTicks(me, l); return me; })""")
    assert moved['places'] == ['p-sicily', 'p-balearic-islands', 'p-gw', 'p-as', 'p-northern-ireland'], moved
    assert moved['tcc'] == ['tcc-nevis', 'tcc-morocco-spanish-ceuta-melilla'], moved
    # the checklist: the Seven Wonders and every country's sites, found by name
    pg.goto(f'{BASE}/wayshelf/#/passport/sites'); pg.wait_for_selector('#ppFind')
    assert '4 of' in pg.inner_text('.pp-count')          # Tikal, Antigua, Quiriguá and, from Guatemala's page, Takalik Abaj
    pg.fill('#ppFind', 'machu'); pg.locator('.pp-c[data-id="w7-machu"] input').check(); time.sleep(0.5)
    pg.fill('#ppFind', 'kinderdijk'); assert pg.locator('details.pp-land[data-cc="NL"]').get_attribute('open') is not None
    pg.goto(f'{BASE}/wayshelf/#/passport'); pg.wait_for_selector('.medal')
    assert any('Seven Wonders' in m and '1 of 7' in m for m in pg.locator('.medal').all_inner_texts())
    pg.goto(f'{BASE}/wayshelf/#/passport'); pg.wait_for_selector('.pp-stats')
    pg.goto(f'{BASE}/wayshelf/#/'); pg.wait_for_selector('main.home')
    assert pg.locator('text=Set up your traveller').count() == 0, 'Home stops offering the passport once it is set up'
    assert pg.inner_text('main.home .page-title').endswith(', Alex'), 'Home greets the traveller by name'
    pg.goto(f'{BASE}/wayshelf/#/trips'); pg.wait_for_selector('.docs[href="#/passport"]')        # the passport's home: Trips
    # the traveller in the corner: their initials (or photo), a tap from their passport, on every page
    pg.wait_for_function("document.querySelector('#avatar') && document.querySelector('#avatar').textContent === 'A'")
    pg.click('#avatar'); pg.wait_for_selector('.pp-cover'); pg.goto(f'{BASE}/wayshelf/#/'); pg.wait_for_selector('main.home')
    # opened from its icon (no page asked for) it opens on the passport; Home is a tap away
    pg.goto('about:blank'); pg.goto(f'{BASE}/wayshelf/'); pg.wait_for_selector('.pp-cover')
    pg.click('.tabbar a[href="#/"]'); pg.wait_for_selector('main.home')
    me = pg.evaluate("DB.get('passport', 'me')")
    assert me['name'] == 'Alex' and me['home'] == 'ES', me
    # adding by hand: tick Peru and Gibraltar (a territory), a second visit to Guatemala with its year
    pg.goto(f'{BASE}/wayshelf/#/passport/countries'); pg.wait_for_selector('#ppFind')
    assert pg.locator('.pp-c[data-cc="GT"] input').is_checked() and pg.locator('.pp-c[data-cc="GT"] input').is_disabled(), 'from a trip: ticked already'
    pg.fill('#ppFind', 'peru'); assert pg.locator('.pp-c:visible').count() == 1
    pg.locator('.pp-c[data-cc="PE"] input').check(); time.sleep(0.5)
    assert pg.locator('.pp-c:visible').count() == 1, 'the search stays as it was after ticking'
    pg.fill('#ppFind', ''); pg.locator('.pp-c[data-cc="GI"] input').check(); time.sleep(0.5)
    pg.locator('.pp-c[data-cc="GT"] .pp-more').click(); pg.fill('#ppvNew', '2015'); pg.click('#ppvAdd'); time.sleep(0.5)
    assert '5 countries' in pg.inner_text('.pp-count').replace('\n', ' ') and '1 territory' in pg.inner_text('.pp-count').replace('\n', ' '), pg.inner_text('.pp-count')
    pg.goto(f'{BASE}/wayshelf/#/passport'); pg.wait_for_selector('.stamp')
    gts = [s for s in pg.locator('.stamp').all_inner_texts() if 'GUATEMALA' in s]
    assert len(gts) == 2 and any('2015' in s for s in gts), gts                 # a stamp for each visit...
    assert pg.inner_text('.pp-stats').startswith('5'), pg.inner_text('.pp-stats')  # ...the country counted once
    # a trip's stamp put in the wrong country can be taken out; the trip is not changed
    pg.locator('.stamp', has_text='PANAMA').click(); pg.click('#ppvHide'); time.sleep(0.5)
    assert not any('PANAMA' in s for s in pg.locator('.stamp').all_inner_texts()) and pg.inner_text('.pp-stats').startswith('4')
    # photos on a country (from its stamp) and on a site, kept with the passport
    pic = SITE / 'pp-photo.jpg'; Image.new('RGB', (900, 600), (30, 120, 90)).save(pic, 'JPEG')
    pg.locator('.stamp', has_text='GUATEMALA').first.click(); pg.click('#ppvPics')
    with pg.expect_file_chooser() as fc:
        pg.click('#ppAddPics')
    fc.value.set_files(str(pic)); pg.wait_for_selector('.pp-pic img'); pg.click('#ppPicsClose'); pg.wait_for_selector('.stamp .st-cam')
    me = pg.evaluate("DB.get('passport', 'me')")
    assert len(me['pics']['cc-GT']) == 1 and pg.evaluate("id => DB.get('photos', id).then(p => !!p && p.blob.size > 0)", me['pics']['cc-GT'][0])
    # photos on a badge, and its card to share: the badge's own photos first, then its places' (Guatemala's)
    pg.click('.medal[data-region="central-america"]'); pg.wait_for_selector('#sheet [data-bshare]')
    pg.click('#sheet [data-bshare]'); pg.wait_for_selector('.pp-cardimg')
    pg.wait_for_function("document.querySelector('.pp-cardimg').naturalWidth === 1080")
    assert 'With 1 of your photos from its places' in pg.inner_text('.pp-card'), pg.inner_text('.pp-card')
    pg.click('#ppcBack'); pg.click('#sheet [data-bpics]')
    with pg.expect_file_chooser() as fc:
        pg.click('#ppAddPics')
    fc.value.set_files(str(pic)); pg.wait_for_selector('.pp-pic img'); pg.click('#ppPicsClose')
    pg.wait_for_selector('#sheet [data-bpics]:has-text("(1)")'); pg.click('#sheet [data-bshare]'); pg.wait_for_selector('.pp-cardimg')
    assert 'With 2 of your photos.' in pg.inner_text('.pp-card'), pg.inner_text('.pp-card')
    pg.click('#ppcBack'); pg.click('#pprClose'); time.sleep(0.4)
    assert len(pg.evaluate("DB.get('passport', 'me')")['pics']['badge-region-central-america']) == 1
    pg.click('.medal[data-badge="globe"]'); pg.wait_for_selector('#ppbGo'); pg.click('#sheet [data-bshare]'); pg.wait_for_selector('.pp-cardimg')
    pg.click('#ppcBack'); pg.click('#ppbClose')
    # on holiday: a trip under way offers today's country and the sights beside today's places
    pg.evaluate('''t => DB.put('trips', t)''', {'id': 'pp-now', 'kind': 'trip', 'title': 'Peru now', 'start': date.today().isoformat(), 'end': soon, 'placesV': pv,
        'places': {'Aguas Calientes': gt(-13.155, -72.525, 'PE', 'America/Lima')}, 'days': [{'date': date.today().isoformat(), 'title': 'Machu Picchu', 'location': 'Aguas Calientes'}]})
    pg.goto('about:blank'); pg.goto(f'{BASE}/wayshelf/#/passport'); pg.wait_for_selector('.pp-today')
    today_card = pg.inner_text('.pp-today')
    assert 'Peru' in today_card and 'Machu Picchu' in today_card, today_card
    pg.evaluate("DB.del('trips', 'pp-now')")
    # invite family and friends: from More, by WhatsApp, email, a copied link or a QR code, with the traveller's name
    pg.goto(f'{BASE}/wayshelf/#/more'); pg.click('[data-act="invite-app"]'); pg.wait_for_selector('.invite-qr svg')
    wa = pg.get_attribute('.invite-btns a[href^="https://wa.me"]', 'href')
    assert 'Alex%20has%20invited%20you' in wa and '127.0.0.1' in wa and '%2Fwayshelf' in wa, wa
    pg.click('.invite-sheet [data-act="sheet-close"]')
    # here and now under the header: offered, and gone for good when not wanted (the phone's location only once asked for)
    pg.goto(f'{BASE}/wayshelf/#/'); pg.wait_for_selector('#hereAsk')
    pg.click('#hereNo'); pg.goto(f'{BASE}/wayshelf/#/trips'); pg.wait_for_selector('main')
    assert pg.locator('#hereAsk').count() == 0 and pg.locator('#herebar').is_hidden()
    # the passport goes into a backup, and comes back on a new phone; on a phone with someone else's, only when asked
    backup = json.loads(pg.evaluate("DB.all('trips').then(a => packTrips(a, true)).then(b => b.text())"))
    bp = backup['passport']
    assert bp['pics']['cc-GT'][0] in backup['files'], 'the passport photo is in the backup'
    assert bp['name'] == 'Alex' and bp['home'] == 'ES' and {v['cc'] for v in bp['visits']} == {'PE', 'GI', 'GT'} and bp['hidden'] == ['pp-trip|PA'], bp
    p2 = br.new_context().new_page(); p2.goto(f'{BASE}/wayshelf/#/'); p2.wait_for_selector('main')
    assert p2.evaluate('p => restorePassport(p)', bp) is True
    back = p2.evaluate("DB.get('passport', 'me')")
    assert (back['name'], back['home'], back['visits'], back['hidden']) == (bp['name'], bp['home'], bp['visits'], bp['hidden']), back
    p2.evaluate("myPassport().then(p => savePassport(Object.assign(p, {name: 'James', visits: [{id: 'x1', cc: 'FR', date: '1990', note: ''}], hidden: []})))")
    p2.once('dialog', lambda d: d.dismiss())
    assert p2.evaluate('p => restorePassport(p)', bp) is False and [v['cc'] for v in p2.evaluate("DB.get('passport', 'me')")['visits']] == ['FR']
    p2.on('dialog', lambda d: d.accept())
    p2.evaluate('p => restorePassport(p)', bp); p2.evaluate('p => restorePassport(p)', bp)          # twice: nothing doubled
    merged = p2.evaluate("DB.get('passport', 'me')")
    assert merged['name'] == 'James' and sorted(v['cc'] for v in merged['visits']) == ['FR', 'GI', 'GT', 'PE'] and merged['hidden'] == ['pp-trip|PA'], merged
    p2.context.close()
    # collections: the seven continents from the countries, lists to tick, the traveller's own additions, trips' hints
    pg.evaluate('''t => DB.put('trips', t)''', {'id': 'pp-falls', 'kind': 'trip', 'title': 'Zambia 2023', 'start': '2023-05-01', 'end': '2023-05-03', 'placesV': pv,
        'places': {'Livingstone': gt(-17.86, 25.86, 'ZM', 'Africa/Lusaka')}, 'days': [{'date': '2023-05-01', 'title': 'The falls', 'location': 'Livingstone'}]})
    pg.goto('about:blank'); pg.goto(f'{BASE}/wayshelf/#/passport'); pg.wait_for_selector('.medal[data-col="falls"]')
    assert 'Victoria Falls' in pg.inner_text('.pp-ask'), pg.inner_text('.pp-ask')      # beside a trip's place: asked, not counted
    cont = pg.inner_text('.medal[data-badge="continents"]'); assert ' of 7 continents' in cont, cont
    pg.click('.medal[data-badge="continents"]'); pg.wait_for_selector('#ppbClose'); assert 'Africa' in pg.inner_text('#sheet') and 'not yet' in pg.inner_text('#sheet')
    pg.click('#ppbClose'); time.sleep(0.4)
    pg.click('.medal[data-col="falls"]'); pg.wait_for_selector('.pp-col')
    assert 'on Zambia 2023' in pg.inner_text('.pp-col') and pg.locator('.pp-col .col-cc').count() > 5
    pg.fill('#colFind', 'niagara'); assert pg.locator('.pp-col .col-it:visible').count() == 1
    pg.click('#sheet input[data-site="c-falls-niagara"]'); pg.wait_for_function("document.querySelector('#sheet input[data-site=c-falls-niagara]').checked")
    assert pg.input_value('#colFind') == 'niagara'                                             # the search kept across the tick
    pg.click('#colClose'); time.sleep(0.5)
    assert '1 of 28 waterfalls' in pg.inner_text('.medal[data-col="falls"]')
    pg.click('.medal[data-col="3star"]'); pg.wait_for_selector('#colNew'); pg.fill('#colNew', 'A sample kitchen, Cape Town'); pg.click('#colAdd')
    pg.wait_for_selector('[data-xdel]'); assert '1 of' in pg.inner_text('.pp-col p.small')
    pg.click('#sheet [data-bshare]'); pg.wait_for_selector('.pp-cardimg'); pg.click('#ppcBack'); pg.wait_for_selector('[data-xdel]')
    pg.click('[data-xdel]'); time.sleep(0.4); assert not pg.locator('[data-xdel]').count(); pg.click('#colClose'); time.sleep(0.4)
    me = pg.evaluate("DB.get('passport', 'me')"); assert any(x['id'] == 'c-falls-niagara' for x in me['sites']) and not me.get('extra'), me.get('extra')
    pg.evaluate("DB.del('trips', 'pp-falls')")
    # the traveller's own list: made, filled (ticked as added, or not), a badge of its own, edited, kept in backups, deleted
    pg.goto('about:blank'); pg.goto(f'{BASE}/wayshelf/#/passport'); pg.wait_for_selector('#ppNewList'); pg.click('#ppNewList'); pg.wait_for_selector('#leName')
    pg.click('#leSave'); assert pg.is_visible('#leName')                                        # a name is needed
    pg.fill('#leName', 'Cornish pubs'); pg.click('.le-ic[data-ic="🍺"]'); pg.fill('#leLine', 'Pubs on the coast path'); pg.click('#leSave')
    pg.wait_for_selector('.pp-col #colNew'); assert 'Nothing on it yet' in pg.inner_text('.pp-col')
    for name in ('The Old Inn', 'The Ship', 'The Pilchard'):
        pg.fill('#colNew', name); pg.click('#colAdd'); pg.wait_for_selector(f'.pp-col .col-it:has-text("{name}")')
    pg.uncheck('#colDone'); pg.fill('#colNew', 'The Gurnard\'s Head'); pg.press('#colNew', 'Enter'); pg.wait_for_selector('.pp-col .col-it:has-text("Gurnard")')
    assert pg.locator('.pp-col .col-it input:checked').count() == 3 and '3 of 4' in pg.inner_text('.pp-col p.small')
    pg.click('#colEdit'); pg.wait_for_selector('#leName'); pg.locator('.pp-listedit li', has_text='The Ship').locator('[data-irm]').click()
    pg.wait_for_function("!document.querySelector('.pp-listedit').innerText.includes('The Ship')"); pg.fill('#leName', 'Pubs of Cornwall'); pg.click('#leSave')
    pg.wait_for_selector('.pp-col h3:has-text("Pubs of Cornwall")'); assert '2 of 3' in pg.inner_text('.pp-col p.small')
    pg.click('#colClose'); time.sleep(0.5)
    mine = pg.locator('.medal[data-col^="u-"]'); assert mine.count() == 1 and 'Pubs of Cornwall' in mine.inner_text() and '2 of 3 ticked off' in mine.inner_text(), mine.inner_text()
    me = pg.evaluate("DB.get('passport', 'me')"); lst = me['lists'][0]
    assert len(lst['items']) == 3 and lst['icon'] == '🍺' and sum(1 for x in me['sites'] if x['id'].startswith('u-')) == 2
    assert pg.evaluate("() => packTrips([], true).then(b => b.text()).then(t => JSON.parse(t).passport.lists[0].name)") == 'Pubs of Cornwall'
    # sent to family and friends: the list in the link itself; on their phone, a copy of their own to tick; sent again, the new places
    mine.click(); pg.wait_for_selector('#colSend'); pg.click('#colSend'); pg.wait_for_selector('#lsCopy')
    assert 'Your ticks and photos stay on your phone' in pg.inner_text('#sheet')
    to_test = lambda u: u
    link = to_test(pg.evaluate("listLink(PP.lists[0])")); assert '#/list/z' in link, link
    p3 = br.new_context().new_page(); p3.goto(link); p3.wait_for_selector('#lgAdd')
    got = p3.inner_text('main'); assert 'Pubs of Cornwall' in got and 'The Old Inn' in got and "The Gurnard's Head" in got, got
    p3.click('#lgAdd'); p3.wait_for_selector('.pp-col h3:has-text("Pubs of Cornwall")'); assert '0 of 3' in p3.inner_text('.pp-col p.small')
    theirs = p3.evaluate("DB.get('passport', 'me')"); assert theirs['lists'][0]['id'] == me['lists'][0]['id'] and len(theirs['lists'][0]['items']) == 3
    pg.click('#lsBack'); pg.wait_for_selector('#colNew'); pg.fill('#colNew', 'The Tinners Arms'); pg.click('#colAdd'); pg.wait_for_selector('.pp-col .col-it:has-text("Tinners")')
    link2 = to_test(pg.evaluate("listLink(PP.lists[0])"))
    p3.goto('about:blank'); p3.goto(link2); p3.wait_for_selector('#lgAdd'); assert 'brings in the 1 place' in p3.inner_text('main')
    p3.click('#lgAdd'); p3.wait_for_selector('.pp-col .col-it:has-text("Tinners")')
    p3.goto('about:blank'); p3.goto(link2); p3.wait_for_selector('#lgAdd'); assert p3.is_disabled('#lgAdd') and 'nothing new' in p3.inner_text('main')
    p3.goto('about:blank'); p3.goto(f'{BASE}/wayshelf/#/list/zNOTALIST'); p3.wait_for_selector('text=could not be read')
    p3.context.close(); pg.click('#colClose'); time.sleep(0.4)
    mine.click(); pg.wait_for_selector('#colEdit'); pg.click('#colEdit'); pg.wait_for_selector('#leDel')
    pg.click('#leDel'); time.sleep(0.6)
    assert not pg.locator('.medal[data-col^="u-"]').count()
    me = pg.evaluate("DB.get('passport', 'me')"); assert not me['lists'] and not any(x['id'].startswith('u-') for x in me['sites'])
    # help and questions, from More: the website's guides and questions, with a search
    pg.goto('about:blank'); pg.goto(f'{BASE}/wayshelf/#/more'); pg.click('text=Help and questions'); pg.wait_for_selector('#helpFind')
    assert 'Your traveller' in pg.inner_text('#helpHome') and 'Questions' in pg.inner_text('#helpHome')
    pg.click('.help-faq'); pg.wait_for_selector('details.q')
    assert pg.locator('details.q').count() >= 15 and not pg.locator('.help-prose img').count()
    pg.locator('details.q summary', has_text='share it').click(); assert 'Share this badge' in pg.inner_text('details.q[open]')
    pg.click('text=‹ Help'); pg.wait_for_selector('#helpFind'); pg.fill('#helpFind', 'backup google drive'); pg.wait_for_selector('.help-hit')
    assert 'backup' in pg.inner_text('#helpHits').lower()
    pg.fill('#helpFind', ''); assert pg.is_visible('#helpHome')
    pg.click('#helpHome a[href="#/help/passport"]'); pg.wait_for_selector('.help-prose h2'); assert 'Share this badge' in pg.inner_text('.help-prose')
    print("Test 8 PASS: each person's own passport: offered on the shelf, set up once, stamped by their trips (a country by its code or time zone), "
          "with region badges (Central America bronze); World Heritage sites the trip passed suggested, and counted only once answered (Guatemala silver), "
          "the Seven Wonders and every country's sites ticked from a checklist; countries and territories ticked off by hand, "
          "a stamp for every visit (a second to Guatemala, dated 2015) with the country counted once, and a trip's wrong stamp taken out; "
          "photos on a country from its stamp, and on holiday today's country and the sights beside it a tap away; "
          "kept in a backup with its photos, back whole on a new phone, and added to someone else's passport only when they say so, nothing doubled")
    br.close()
srv.shutdown()
assert not errors, errors

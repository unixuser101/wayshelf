"""Wayshelf's guide: tours of the World Heritage sites on a trip, ready with no signal, in Chrome set up as a phone.

    python tests/guide_test.py

Needs Playwright, Pillow and Google Chrome. Wikidata, Wikipedia, its pictures and Claude are stood in for, so it needs no
internet. Covers: a trip in Panama City finds Panamá Viejo; Download tours now, on the trip and in More; its free tour is made from Wikipedia (the article by its
UNESCO number, the places within it as stops in walking order, the street and the hotel left out) with the pictures,
and kept; with a Claude key the tour is written again in the guide's voice; the guide shows with the phone offline;
questions are answered with a signal and politely refused without; the trip's book lists its guides; the guide's
settings (Celeste, a name of one's own); and arriving at the site offers the guide.
"""
import functools, http.server, io, json, shutil, sys, tempfile, threading, time
from datetime import date, timedelta
from pathlib import Path
try:
    from playwright.sync_api import sync_playwright
    from PIL import Image
except ImportError:
    print('SKIP: needs Playwright and Pillow'); sys.exit(0)

ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_guide_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/wayshelf/'
T = date.today(); d = lambda k: (T + timedelta(days=k)).isoformat()
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}

buf = io.BytesIO(); Image.new('RGB', (64, 48), (180, 140, 90)).save(buf, 'JPEG'); JPG = buf.getvalue()
INTRO = {'query': {'pages': [{'pageid': 1, 'title': 'Panamá Viejo', 'extract': 'Panamá Viejo is the remaining part of the original Panama City, founded in 1519 by Pedro Arias Dávila and destroyed in 1671 by the privateer Henry Morgan.',
                              'coordinates': [{'lat': 9.0063, 'lon': -79.4856}], 'thumbnail': {'source': 'https://upload.wikimedia.org/hero.jpg'}}]}}
GEO = {'query': {'geosearch': [
    {'pageid': 1, 'title': 'Panamá Viejo', 'lat': 9.0063, 'lon': -79.4856},
    {'pageid': 11, 'title': 'Cathedral of Panamá Viejo', 'lat': 9.0060, 'lon': -79.4850},
    {'pageid': 12, 'title': 'Avenida Cincuentenario', 'lat': 9.0070, 'lon': -79.4870},
    {'pageid': 13, 'title': 'Casas Reales, Panamá Viejo', 'lat': 9.0040, 'lon': -79.4880},
    {'pageid': 14, 'title': 'Hotel Viejo Plaza', 'lat': 9.0062, 'lon': -79.4852},
    {'pageid': 15, 'title': 'Convent of the Conception', 'lat': 9.0066, 'lon': -79.4860}]}}
LONG = ' It is one of the best kept ruins of the old city and a favourite of visitors, who climb its tower for the view.'
DETAIL = {'query': {'pages': [
    {'pageid': 11, 'title': 'Cathedral of Panamá Viejo', 'extract': 'The cathedral of Panamá Viejo was built between 1619 and 1626.' + LONG, 'description': 'Ruined cathedral', 'thumbnail': {'source': 'https://upload.wikimedia.org/c.jpg'}},
    {'pageid': 12, 'title': 'Avenida Cincuentenario', 'extract': 'Avenida Cincuentenario is a road in Panama City.' + LONG, 'description': 'Road in Panama'},
    {'pageid': 13, 'title': 'Casas Reales, Panamá Viejo', 'extract': 'The Casas Reales were the seat of royal power in the colonial city.' + LONG, 'description': 'Ruins'},
    {'pageid': 14, 'title': 'Hotel Viejo Plaza', 'extract': 'Hotel Viejo Plaza is a hotel near the ruins with forty rooms and a pool.' + LONG, 'description': 'Hotel in Panama City'},
    {'pageid': 15, 'title': 'Convent of the Conception', 'extract': 'The Convent of the Conception was the largest convent of the city.' + LONG, 'description': 'Ruined convent'}]}}
TOUR = {'intro': 'Good afternoon. Welcome to Panamá Viejo, where the Pacific first met the Spanish crown.', 'closing': 'And that, I am afraid, concludes our little tour.',
        'stops': [{'title': 'Convent of the Conception', 'text': 'Mind the step.'}, {'title': 'Cathedral of Panamá Viejo', 'text': 'Do look up at the tower.'}, {'title': 'Casas Reales, Panamá Viejo', 'text': 'Power, once.'}]}

trip = {'id': 'pa', 'kind': 'trip', 'title': 'Panama and Costa Rica', 'start': d(-1), 'end': d(5),
        'places': {'Panama City, Panama': {'lat': 8.98, 'lon': -79.52, 'cc': 'PA', 'tz': 'America/Panama', 'n': 'Panama City'}},
        'days': [{'date': d(-1), 'title': 'Arrive', 'location': 'Panama City, Panama'},
                 {'date': d(0), 'title': 'Panamá Viejo and the Casco Viejo', 'location': 'Panama City, Panama', 'description': 'The ruins of Panamá Viejo, then the old quarter.'},
                 {'date': d(5), 'title': 'Home', 'location': 'Panama City, Panama'}]}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Panama')
    ctx.route('**/share.php?a=ping', lambda r: r.fulfill(status=400, content_type='application/json', body='{"error": "no such thing"}'))   # hosted with its server
    seen = {'wiki': [], 'claude': []}
    def wiki(r):
        u = r.request.url; seen['wiki'].append(u)
        r.fulfill(json=GEO if 'list=geosearch' in u else DETAIL if 'pageids=' in u else INTRO if 'prop=extracts%7Cpageimages%7Ccoordinates' in u or 'prop=extracts|pageimages|coordinates' in u else {'query': {'search': []}}, headers=CORS)
    ctx.route('https://en.wikipedia.org/**', wiki)
    ctx.route('https://query.wikidata.org/**', lambda r: r.fulfill(json={'results': {'bindings': [{'a': {'value': 'https://en.wikipedia.org/wiki/Panam%C3%A1_Viejo'}}]}} if '%22790%22' in r.request.url or '"790"' in r.request.url else {'results': {'bindings': []}}, headers=CORS))
    ctx.route('https://upload.wikimedia.org/**', lambda r: r.fulfill(body=JPG, content_type='image/jpeg', headers=CORS))
    def claude(r):
        if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=CORS)
        if r.request.headers.get('x-api-key') != 'sk-ant-good-0123456789': return r.fulfill(status=401, json={'error': {'message': 'invalid x-api-key'}}, headers=CORS)
        if '/v1/models' in r.request.url: return r.fulfill(json={'data': [{'id': 'claude-sonnet-9-9'}, {'id': 'claude-haiku-9-9'}]}, headers=CORS)
        body = json.loads(r.request.post_data); seen['claude'].append(body)
        text = json.dumps(TOUR) if body['max_tokens'] > 2000 else 'Henry Morgan sacked it in 1671, and the city moved west.'
        r.fulfill(json={'content': [{'type': 'text', 'text': text}]}, headers=CORS)
    ctx.route('https://api.anthropic.com/**', claude)
    for host in ('https://api.open-meteo.com/**', 'https://geocoding-api.open-meteo.com/**', 'https://photon.komoot.io/**', 'https://nominatim.openstreetmap.org/**'):
        ctx.route(host, lambda r: r.abort())
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '#/'); pg.wait_for_function('typeof DB !== "undefined"'); time.sleep(0.5)
    trip['placesV'] = pg.evaluate('PLACES_VERSION')
    pg.evaluate("t => DB.put('trips', t)", trip)
    pg.evaluate("() => localStorage.setItem('ws-pp-later','1')")

    # 1. the trip's sites, and the free tour made from Wikipedia, with its pictures
    ids = pg.evaluate("() => DB.get('trips','pa').then(tripSites).then(l => l.map(s => s.id))")
    assert 'whs-790' in ids, ids
    pg.goto(BASE + '#/trip/pa'); pg.wait_for_selector('#guides')
    assert 'Not downloaded yet' in pg.inner_text('#guides') and '0 of 2 ready' in pg.inner_text('#guides'), pg.inner_text('#guides')
    pg.click('#guides [data-act="guides-now"]'); pg.wait_for_selector('#guides:has-text("1 of 2 ready")')
    assert pg.locator('#guides [data-act="guides-now"]').count() == 1, 'a site Wikipedia does not know stays to download'
    g = pg.evaluate("() => DB.get('guides','whs-790').then(g => ({title: g.free.title, stops: g.free.stops.map(s => s.title), pic: g.free.pic instanceof Blob, spic: g.free.stops[1].pic instanceof Blob, ai: !!g.ai}))")
    assert g['title'] == 'Panamá Viejo' and g['pic'] and g['spic'] and not g['ai'], g
    assert g['stops'] == ['Convent of the Conception', 'Cathedral of Panamá Viejo', 'Casas Reales, Panamá Viejo'], g['stops']   # walking order; no road, no hotel
    pg.goto(BASE + '#/guide/whs-790'); pg.wait_for_selector('.gd-stop')
    txt = pg.inner_text('main')
    assert 'founded in 1519' in txt and 'reading from Wikipedia' in txt and 'CC BY-SA 4.0' in txt and 'Link Claude, Gemini or ChatGPT' in txt, txt[:600]
    pg.click('#gdPlay'); time.sleep(0.3); pg.click('#gdPlay')       # read aloud and stopped, with or without a voice on the machine

    # 2. Connections: a Claude key, and the tour written again in Jasper's voice
    pg.goto(BASE + '#/more'); pg.wait_for_selector('[data-conn="claude"]')
    pg.fill('[data-conn-key="claude"]', 'sk-ant-bad-key-123456'); pg.click('[data-conn-save="claude"]'); pg.wait_for_selector('[data-conn="claude"] .conn-note.bad')
    pg.fill('[data-conn-key="claude"]', 'sk-ant-good-0123456789'); pg.click('[data-conn-save="claude"]'); pg.wait_for_selector('[data-conn="claude"] .chip')
    for _ in range(60):          # linking a key rewrites the trip's tours by itself
        if pg.evaluate("() => DB.get('guides','whs-790').then(g => !!(g && g.ai))"): break
        time.sleep(0.25)
    else: raise AssertionError(pg.evaluate("() => DB.get('guides','whs-790').then(g => g.aiError || 'no AI tour')"))
    body = seen['claude'][0]
    assert body['model'] == 'claude-sonnet-9-9' and 'Jasper' in body['system'] and 'Panamá Viejo' in body['system'] and 'founded in 1519' in body['system'], body['system'][:300]
    pg.goto(BASE + '#/guide/whs-790'); pg.wait_for_selector('.gd-stop')
    txt = pg.inner_text('main')
    assert 'where the Pacific first met the Spanish crown' in txt and 'Tour written by Claude' in txt and 'Ask Jasper' in txt and 'AI can make mistakes' in txt, txt[:600]
    pg.fill('#gdQ', 'Who destroyed it?'); pg.click('#gdGo'); pg.wait_for_selector('.gd-a:not(#gdWait)')
    pg.screenshot(path=str(SITE / 'guide.png'), full_page=True)
    assert 'Henry Morgan' in pg.inner_text('#gdChat')

    # 3. no signal: the guide is all there; a question waits for one
    ctx.set_offline(True)
    pg.goto(BASE + '#/'); pg.evaluate("location.hash = '#/guide/whs-790'"); pg.wait_for_selector('.gd-stop')
    assert 'Offline: all here' in pg.inner_text('.gd-who') and pg.locator('.gd-hero img').count() == 1
    pg.fill('#gdQ', 'And the tower?'); pg.click('#gdGo'); pg.wait_for_selector('text=Questions need a signal')
    ctx.set_offline(False)

    # 4. the trip's book lists its guides, ready offline
    pg.goto(BASE + '#/trip/pa'); pg.wait_for_selector('#guides')
    assert 'Archaeological Site of Panamá Viejo' in pg.inner_text('#guides') and 'Ready offline · by Claude' in pg.inner_text('#guides')

    # 5. the guide's settings: Celeste, with a name of one's own; her tours are written again in her voice
    pg.goto(BASE + '#/more'); pg.wait_for_selector('.gd-set')
    pg.click('.gd-opt:has(input[value="celeste"])'); pg.wait_for_selector('.gd-opt.on:has(input[value="celeste"])')
    pg.fill('#gdName', 'Rae'); pg.locator('#gdName').dispatch_event('change'); pg.wait_for_selector('#gdHear:has-text("Rae")')
    assert pg.evaluate('guideName()') == 'Rae'
    pg.locator('.gd-set').screenshot(path=str(SITE / 'gset.png'))
    assert 'tour on this phone' in pg.inner_text('#gdCount').lower() or 'one tour on this phone' in pg.inner_text('#gdCount').lower()
    pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
    pg.click('.gd-set [data-act="guides-now"]')
    for _ in range(60):              # her tour, written again in her voice (by the button, or the download already under way)
        if pg.evaluate("() => DB.get('guides','whs-790').then(g => g.ai && g.ai.persona)") == 'celeste': break
        pg.wait_for_timeout(250)
    last = [x for x in seen['claude'] if x['max_tokens'] > 2000][-1]
    assert 'Rae' in last['system'] and 'Englishwoman' in last['system'], last['system'][:200]

    # 6. arriving at the site offers the guide
    pg.goto(BASE + '#/'); pg.wait_for_selector('.nextup, .today')
    pg.evaluate("() => guideArrival({lat: 9.0061, lon: -79.4853, at: Date.now()})"); pg.wait_for_selector('#band:has-text("can show you round")')
    pg.click('#band'); pg.wait_for_selector('.gd-stop')
    # 7. Gemini and ChatGPT: each asked in its own way, with its newest model of the right kind
    asks = {}
    def gem(r):
        u = r.request.url
        if 'key=AIza-good-0123456789' not in u: return r.fulfill(status=400, json={'error': {'message': 'API key not valid. Please pass a valid API key.'}}, headers=CORS)
        if u.split('?')[0].endswith('/models'):
            return r.fulfill(json={'models': [{'name': 'models/gemini-2.5-flash', 'supportedGenerationMethods': ['generateContent']}, {'name': 'models/gemini-3.0-flash', 'supportedGenerationMethods': ['generateContent']},
                                              {'name': 'models/gemini-3.0-flash-live', 'supportedGenerationMethods': ['bidiGenerateContent']}, {'name': 'models/gemini-3.0-pro', 'supportedGenerationMethods': ['generateContent']}]}, headers=CORS)
        asks['gemini'] = (u, json.loads(r.request.post_data))
        r.fulfill(json={'candidates': [{'content': {'parts': [{'text': 'From Gemini.'}]}}]}, headers=CORS)
    def oai(r):
        if r.request.headers.get('authorization') != 'Bearer sk-good-0123456789': return r.fulfill(status=401, json={'error': {'message': 'Incorrect API key provided'}}, headers=CORS)
        if r.request.url.endswith('/v1/models'): return r.fulfill(json={'data': [{'id': 'gpt-5'}, {'id': 'gpt-5-mini'}, {'id': 'gpt-6-mini'}, {'id': 'gpt-6-realtime'}, {'id': 'gpt-6-mini-2026-10-01'}]}, headers=CORS)
        asks['openai'] = json.loads(r.request.post_data)
        r.fulfill(json={'choices': [{'message': {'content': 'From ChatGPT.'}}]}, headers=CORS)
    ctx.route('https://generativelanguage.googleapis.com/**', gem); ctx.route('https://api.openai.com/**', oai)
    pg.evaluate("() => { localStorage.setItem('ws-key-gemini', 'AIza-good-0123456789'); localStorage.setItem('ws-key-openai', 'sk-good-0123456789'); }")
    assert pg.evaluate("() => aiAsk('gemini', 'You are a guide.', [{role: 'user', content: 'Hello'}]).then(r => r.text + '|' + r.model)") == 'From Gemini.|gemini-3.0-flash'
    assert '/models/gemini-3.0-flash:generateContent' in asks['gemini'][0] and asks['gemini'][1]['systemInstruction']['parts'][0]['text'] == 'You are a guide.'
    assert pg.evaluate("() => aiAsk('openai', 'You are a guide.', [{role: 'user', content: 'Hello'}]).then(r => r.text + '|' + r.model)") == 'From ChatGPT.|gpt-6-mini'
    assert asks['openai']['messages'][0] == {'role': 'system', 'content': 'You are a guide.'}
    assert pg.evaluate("() => AI.gemini.models('bad').then(() => 'ok', e => e.message)").startswith('The service did not accept that key')
    assert not errs, errs
    print('PASS: the guide: Panamá Viejo found on the trip; its free tour from Wikipedia (by its UNESCO number, stops in walking order, '
          'no road or hotel) with its pictures, kept; with a Claude key (a wrong one refused) written again in Jasper\'s voice and questions answered; '
          'all there with no signal, questions waiting for one; listed in the trip\'s book; Celeste renamed Rae, her tour rewritten; and offered on arrival; Gemini and ChatGPT each asked in their own way with their newest model')
    b.close()

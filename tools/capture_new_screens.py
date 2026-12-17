"""Phone screenshots of Wayshelf's travel companion features for the README, the guide and the website: What's next, Local
news, a flight's live status, the guide (its tour, talking to it, What am I looking at?) and Connections.

    python tools/capture_new_screens.py <folder with the pictures> <folder for the screenshots>

Made-up people, trips, news, flights and answers only, never anyone's real ones: the Harper family on a trip to Japan,
in Kyoto today. Every outside service (the weather, GOV.UK, the news, FlightAware, Wikipedia, Gemini) is stood in for,
so it needs no internet, and what each says is written here. The pictures are a travel adviser's own cover pictures
(kept outside this repository, like the screenshots' other pictures: see README, Licence). Needs Playwright, Pillow
and Google Chrome.
"""
import base64, functools, http.server, json, shutil, struct, sys, tempfile, threading, time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PICS, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
SITE = Path(tempfile.mkdtemp(prefix='ws_new_shots_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
shutil.copytree(PICS, SITE / 'pics')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/wayshelf/'
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}

JST = timezone(timedelta(hours=9))
NOW = datetime.now(JST).replace(hour=10, minute=20, second=0, microsecond=0)     # a morning in Kyoto, whenever they are taken
T = NOW.date()
d = lambda k: (T + timedelta(days=k)).isoformat()
at = lambda h: (NOW + timedelta(hours=h)).strftime('%H:%M')
KYOTO = {'lat': 35.0116, 'lon': 135.7681, 'cc': 'JP', 'tz': 'Asia/Tokyo', 'n': 'Kyoto'}
TOKYO = {'lat': 35.6812, 'lon': 139.7671, 'cc': 'JP', 'tz': 'Asia/Tokyo', 'n': 'Tokyo'}
HIRO = {'lat': 34.3853, 'lon': 132.4553, 'cc': 'JP', 'tz': 'Asia/Tokyo', 'n': 'Hiroshima'}
HOTEL = {'type': 'hotel', 'title': 'The Kamo River Garden Hotel', 'when': 'Check-in from 15:00',
         'facts': [['Address', '120 Sanjo-dori, Nakagyo-ku, Kyoto'], ['Phone', '+81 75 000 0000'], ['Booking reference', 'HRP4821'], ['Room', 'Garden view twin']],
         'link': 'https://example.com/booking', 'link_text': 'Manage booking'}
def trip(today_items):
    return {'format': 'wayshelf-trip', 'version': 1, 'id': 's-japan', 'kind': 'trip', 'title': 'Japan by Bullet Train', 'destination': 'Japan', 'start': d(-3), 'end': d(4),
            'travellers': 'The Harpers', 'introduction': 'Mount Fuji, golden temples and the bullet train.', 'cover': 'cover-japan', 'photos': [], 'diary': [], 'back': {'text': '', 'photo': ''},
            'places': {'Tokyo, Japan': TOKYO, 'Kyoto, Japan': KYOTO, 'Hiroshima, Japan': HIRO}, 'source': {'by': 'me'},
            'days': [{'date': d(-3), 'title': 'Arrival in Tokyo', 'location': 'Tokyo, Japan', 'items': []},
                     {'date': d(-1), 'title': 'By bullet train to Kyoto', 'location': 'Kyoto, Japan', 'items': [HOTEL]},
                     {'date': d(0), 'title': 'Golden temples of Kyoto', 'location': 'Kyoto, Japan', 'description': 'Kinkaku-ji, Nijo Castle and the old temples of Kyoto.', 'items': today_items},
                     {'date': d(1), 'title': 'Hiroshima and Miyajima', 'location': 'Hiroshima, Japan', 'items': [{'type': 'rail', 'title': 'Shinkansen to Hiroshima', 'when': 'Departs 09:12'}]},
                     {'date': d(4), 'title': 'Home', 'location': 'Tokyo, Japan', 'items': [{'type': 'flight', 'title': 'Japan Airlines JL 7 to London', 'when': 'Departs 11:25'}]}]}
DAY_TEA = [{'type': 'excursion', 'title': 'Tea ceremony in Gion', 'when': 'Starts ' + at(1.2), 'facts': [['Meeting point', 'Hanamikoji corner, Gion'], ['Booking reference', 'GION-208']]}, HOTEL]
DAY_FLY = [{'type': 'flight', 'title': 'Japan Airlines JL 125 to Tokyo Haneda', 'when': 'Departs ' + at(2.5), 'facts': [['Flight', 'JL 125'], ['Booking reference', 'JX7QPL']]}, HOTEL]

def wxj(lat, lon):
    days = [d(i) for i in range(16)]
    return {'latitude': lat, 'longitude': lon, 'timezone': 'Asia/Tokyo', 'current': {'temperature_2m': 9, 'weather_code': 1},
            'daily': {'time': days, 'weather_code': [1, 61, 3] + [2] * 13, 'temperature_2m_max': [12, 11, 13] + [12] * 13, 'temperature_2m_min': [4, 5, 6] + [5] * 13,
                      'precipitation_sum': [0, 6, 1] + [0] * 13, 'wind_gusts_10m_max': [22, 64, 30] + [20] * 13}}
def weather(r):
    u = r.request.url
    lats = u.split('latitude=')[1].split('&')[0].split(',')
    lons = u.split('longitude=')[1].split('&')[0].split(',')
    body = [wxj(float(a), float(b)) for a, b in zip(lats, lons)]
    r.fulfill(json=body if len(body) > 1 else body[0], headers=CORS)
NEWS = {'items': [{'t': 'Autumn crowds: Kyoto adds extra buses to Kinkaku-ji and Arashiyama at weekends', 's': 'Sample news', 'u': 'https://example.com/1', 'd': (NOW - timedelta(hours=3)).isoformat()},
                  {'t': 'Rain and strong winds expected across Kansai tomorrow; some ferry crossings may be cancelled', 's': 'Sample news', 'u': 'https://example.com/2', 'd': (NOW - timedelta(hours=7)).isoformat()},
                  {'t': 'Shinkansen running normally after signal checks near Nagoya', 's': 'Sample news', 'u': 'https://example.com/3', 'd': (NOW - timedelta(hours=20)).isoformat()}], 'at': 0}
GOV = {'public_updated_at': (NOW - timedelta(days=5)).isoformat(), 'details': {'alert_status': [], 'change_description': 'Information on typhoon season and what to do in an earthquake (\u2018Safety and security\u2019 page).'}}
FLIGHT = {'flight': {'ident': 'JL125', 'status': 'Scheduled / Delayed', 'cancelled': False, 'diverted': False,
    'from': {'code': 'ITM', 'city': 'Osaka', 'tz': 'Asia/Tokyo'}, 'to': {'code': 'HND', 'city': 'Tokyo', 'tz': 'Asia/Tokyo'},
    'out': {'sched': (NOW + timedelta(hours=2.5)).isoformat(), 'est': (NOW + timedelta(hours=2.5, minutes=25)).isoformat(), 'actual': None},
    'in': {'sched': (NOW + timedelta(hours=3.6)).isoformat(), 'est': (NOW + timedelta(hours=3.9)).isoformat(), 'actual': None},
    'delay_out': 1500, 'delay_in': 1200, 'gate_out': '14', 'gate_in': '', 'terminal_out': '', 'terminal_in': '1', 'baggage': '22', 'progress': 0}}

# the guide: what Wikipedia knows of Kyoto, written here, and Jasper's tour
STOPS = [('Kinkaku-ji', 35.0394, 135.7292, 'Kinkaku-ji, the Temple of the Golden Pavilion, is a Zen temple whose top two floors are covered in gold leaf. It began as a retirement villa for the shogun Ashikaga Yoshimitsu in 1397.', 'look.jpg'),
         ('Nijō Castle', 35.0142, 135.7481, 'Nijō Castle was built in 1603 as the Kyoto residence of the first Tokugawa shogun. Its corridors have "nightingale floors" that chirp underfoot, so that no one could creep up unheard.', 'stop-castle.jpg'),
         ('Kiyomizu-dera', 34.9949, 135.7850, 'Kiyomizu-dera is a Buddhist temple on the slopes of eastern Kyoto, famous for its wooden stage built out over the hillside without a single nail.', 'stop-pagoda.jpg'),
         ('Tō-ji', 34.9806, 135.7477, 'Tō-ji is a temple founded in 796, whose five-storey pagoda is the tallest wooden tower in Japan.', 'stop-torii.jpg')]
INTRO = {'query': {'pages': [{'pageid': 1, 'title': 'Historic Monuments of Ancient Kyoto', 'extract': 'The Historic Monuments of Ancient Kyoto are seventeen temples, shrines and a castle in Kyoto, Uji and Ōtsu, built from the 10th to the 19th centuries, when Kyoto was the imperial capital of Japan.',
                              'coordinates': [{'lat': 35.0116, 'lon': 135.7681}], 'thumbnail': {'source': 'https://upload.wikimedia.org/hero.jpg'}}]}}
GEO = {'query': {'geosearch': [{'pageid': 10 + i, 'title': s[0], 'lat': s[1], 'lon': s[2]} for i, s in enumerate(STOPS)]}}
DETAIL = {'query': {'pages': [{'pageid': 10 + i, 'title': s[0], 'extract': s[3], 'description': 'Temple in Kyoto', 'thumbnail': {'source': 'https://upload.wikimedia.org/' + s[4]}} for i, s in enumerate(STOPS)]}}
TOUR = {'intro': 'Good afternoon, and welcome to Kyoto. For more than a thousand years this was the emperor\u2019s city, and it shows: seventeen temples, shrines and one rather splendid castle, each a chapter of Japan\u2019s story. We shan\u2019t manage all seventeen before tea, so I have chosen four. Do wear comfortable shoes; the temples are generous with their steps.',
        'stops': [{'title': 'Kinkaku-ji, the Golden Pavilion', 'text': 'There it is, reflected in the Mirror Pond: three storeys, the upper two wrapped in gold leaf. Notice that each floor is built in a different style, palace, samurai house and Zen temple, stacked like a quiet argument about taste. What most visitors miss is the phoenix on the roof, facing the pond. The pavilion you see was rebuilt in 1955, after a young monk set fire to the original. From here, a short taxi ride takes us south to Nijō Castle.'},
                  {'title': 'Nijō Castle', 'text': 'Step inside and listen. The floors chirp like birds: nightingale floors, laid so that no assassin could approach the shogun unheard. The painted screens grow fiercer as you go deeper; tigers for the guards, gentler scenes for the private rooms. Then walk east to Kiyomizu-dera, about twenty-five minutes on foot, or a quick bus.'},
                  {'title': 'Kiyomizu-dera', 'text': 'The great wooden stage beneath you holds up a temple without a single nail. Below, the Otowa waterfall splits into three streams: long life, success and love. Choose one; drinking from all three is considered greedy. I shall pretend not to watch.'},
                  {'title': 'Tō-ji', 'text': 'We end at the five-storey pagoda of Tō-ji, the tallest wooden tower in Japan. It has burned four times and been rebuilt four times, which I find rather encouraging.'}],
        'closing': 'And that, I am afraid, concludes our little tour. Kyoto rewards those who wander, so do get a little lost on the way back. It has been a pleasure.'}
LOOK = 'That, unless I am very much mistaken, is Kinkaku-ji, the Golden Pavilion, seen across the Mirror Pond. I am quite sure of it: the gold leaf on the upper two floors and the bronze phoenix on the roof give it away. It began in 1397 as the retirement villa of the shogun Ashikaga Yoshimitsu, and became a Zen temple after his death. The building you are looking at is a faithful copy from 1955; the original was burned by a novice monk. Stand a little to your left for the reflection at its best.'
PCM = base64.b64encode(struct.pack('<4800h', *([600, -600] * 2400))).decode()

def gemini(r):
    u = r.request.url
    if u.split('?')[0].endswith('/models'):
        return r.fulfill(json={'models': [{'name': 'models/gemini-3.0-flash', 'supportedGenerationMethods': ['generateContent']}, {'name': 'models/gemini-3.8-flash-tts', 'supportedGenerationMethods': ['generateContent']},
                                          {'name': 'models/gemini-3.8-live', 'supportedGenerationMethods': ['bidiGenerateContent']}]}, headers=CORS)
    b = json.loads(r.request.post_data)
    if 'tts' in u: return r.fulfill(json={'candidates': [{'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;rate=24000', 'data': PCM}}]}}]}, headers=CORS)
    if any('inlineData' in p for c in b['contents'] for p in c['parts']): return r.fulfill(json={'candidates': [{'content': {'parts': [{'text': LOOK}]}}]}, headers=CORS)
    if b.get('generationConfig', {}).get('responseMimeType') == 'application/json': return r.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps(TOUR)}]}}]}, headers=CORS)
    r.fulfill(json={'candidates': [{'content': {'parts': [{'text': 'Yoshimitsu, the third Ashikaga shogun.'}]}}]}, headers=CORS)

def on_ws(ws):
    def got(m):
        j = json.loads(m)
        if 'setup' in j: ws.send(json.dumps({'setupComplete': {}}))
        elif 'realtimeInput' in j and 'text' in j['realtimeInput']:
            ws.send(json.dumps({'serverContent': {'outputTranscription': {'text': 'Good afternoon. You are standing at the Golden Pavilion, which is rather a good place to start. What would you like to know?'}, 'turnComplete': True}}))
            ws.send(json.dumps({'serverContent': {'inputTranscription': {'text': 'Is the gold real?'}}}))
            ws.send(json.dumps({'serverContent': {'outputTranscription': {'text': 'Entirely. About twenty kilograms of gold leaf, on lacquer, renewed in 1987. The shogun did not believe in doing things by halves.'}, 'turnComplete': True}}))
    ws.on_message(got)

FLAGS = ''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(**p.devices['Pixel 7'], timezone_id='Asia/Tokyo', permissions=['microphone'])
    ctx.route('https://api.open-meteo.com/**', weather)
    ctx.route('**/news.php*', lambda r: r.fulfill(json=NEWS))
    ctx.route('**/flight.php*', lambda r: r.fulfill(json=FLIGHT))
    ctx.route('https://www.gov.uk/api/content/foreign-travel-advice', lambda r: r.fulfill(json={'links': {'children': [{'details': {'country': {'name': 'Japan', 'slug': 'japan', 'synonyms': []}}}]}}, headers=CORS))
    ctx.route('https://www.gov.uk/api/content/foreign-travel-advice/japan', lambda r: r.fulfill(json=GOV, headers=CORS))
    ctx.route('https://en.wikipedia.org/**', lambda r: r.fulfill(json=GEO if 'geosearch' in r.request.url else DETAIL if 'pageids=' in r.request.url else INTRO, headers=CORS))
    ctx.route('https://query.wikidata.org/**', lambda r: r.fulfill(json={'results': {'bindings': [{'a': {'value': 'https://en.wikipedia.org/wiki/Historic_Monuments_of_Ancient_Kyoto'}}]}}, headers=CORS))
    ctx.route('https://upload.wikimedia.org/**', lambda r: r.fulfill(path=str(PICS / ('hero.jpg' if r.request.url.endswith('/hero.jpg') else r.request.url.rsplit('/', 1)[1])), headers=CORS))
    ctx.route('https://generativelanguage.googleapis.com/**', gemini)
    ctx.route_web_socket('wss://generativelanguage.googleapis.com/**', on_ws)
    ctx.route('https://open.er-api.com/**', lambda r: r.fulfill(json={'result': 'success', 'rates': {'JPY': 1, 'GBP': 0.0052}}, headers=CORS))
    for host in ('https://geocoding-api.open-meteo.com/**', 'https://photon.komoot.io/**', 'https://nominatim.openstreetmap.org/**', 'https://*.tile.openstreetmap.org/**', 'https://cdn.jsdelivr.net/**'):
        ctx.route(host, lambda r: r.abort())
    pg = ctx.new_page()
    pg.clock.set_fixed_time(NOW)
    pg.goto(BASE + '#/'); pg.wait_for_function('typeof DB !== "undefined"'); time.sleep(0.5)
    pv = pg.evaluate('PLACES_VERSION')
    pg.evaluate("() => fetch('/pics/japan.jpg').then(r => r.blob()).then(b => DB.put('photos', { id: 'cover-japan', blob: b }))")
    pg.evaluate("""() => { localStorage.setItem('ws-noinstall', '1'); localStorage.setItem('ws-owner', 'The Harpers'); localStorage.setItem('ws-pp-later', '1');
      localStorage.setItem('ws-here-on', '1'); localStorage.setItem('ws-here', JSON.stringify({ at: Date.now() + 864e5, lat: 35.0392, lon: 135.7290, place: 'Kyoto', cc: 'JP', tz: 'Asia/Tokyo', temp: 9, code: 1 }));
      localStorage.setItem('ws-key-gemini', 'AIza-sample-key-0000'); localStorage.setItem('ws-key-flightaware', 'sample-flightaware-key-0000');
      localStorage.setItem('ws-guide', JSON.stringify({ persona: 'jasper', rec: 'gemini' })); }""")
    def put(items):
        t = trip(items); t['placesV'] = pv; pg.evaluate("t => DB.put('trips', t)", t)
    def shot(name, hash_, wait, scroll=None, settle=1.5, sheet=False):
        pg.goto('about:blank'); pg.goto(BASE + hash_); pg.wait_for_selector(wait, timeout=60000)
        pg.add_style_tag(content='.band,#band{display:none!important}')
        if scroll:
            pg.locator(scroll).first.scroll_into_view_if_needed(); pg.evaluate('window.scrollBy(0, -12)')
        time.sleep(settle); save(name)
    def save(name):
        pg.screenshot(path=str(OUT / f'screen-{name}.png'))
        im = Image.open(OUT / f'screen-{name}.png').convert('RGB'); im.resize((540, round(im.height * 540 / im.width)), Image.LANCZOS).save(OUT / f'screen-{name}.jpg', quality=84)
        print('screen', name)

    # 1. What's next, under "You are away now", with Local news and the camera beside it
    put(DAY_TEA)
    shot('next', '#/', '.nextup', scroll='.today')
    # 2. Local news
    pg.click('[data-news]'); pg.wait_for_selector('.nw-list'); time.sleep(1); save('news')
    # 3. a flight on the day: its live status in What's next
    put(DAY_FLY)
    shot('flight', '#/', '.fl-live', scroll='.nextup')
    # 4. the guide: its tour of Kyoto, written in Jasper's voice
    put(DAY_TEA)
    pg.evaluate('() => syncGuides(true)')
    shot('guide', '#/guide/whs-688', '.gd-stop', settle=1.5)
    pg.evaluate('window.scrollTo(0, document.querySelector(".gd-h").offsetTop - 120)'); time.sleep(0.8); save('tour')
    # 5. talking to Jasper
    pg.click('#gdTalk'); pg.wait_for_selector('.lv-guide:has-text("shogun")'); time.sleep(1)
    pg.evaluate("document.getElementById('lvState').textContent = 'Listening…'"); save('talk')
    pg.click('#lvEnd')
    # 6. What am I looking at?
    with pg.expect_file_chooser() as fc:
        pg.click('#gdLook')
    fc.value.set_files(str(PICS / 'look.jpg'))
    pg.wait_for_selector('#lkSay p'); time.sleep(1); pg.evaluate('() => hush()'); save('look')
    pg.click('#lkClose')
    # 7. More: your guide, and Connections
    shot('connections', '#/more', '.gd-set', scroll='.gd-set', settle=1.5)
    b.close()
srv.shutdown()

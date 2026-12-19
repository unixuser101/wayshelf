"""Wayshelf's guide out loud and through the camera, in Chrome set up as a phone with a stand-in microphone.

    python tests/voice_test.py

Needs Playwright, Pillow and Google Chrome. Wikipedia, Gemini (its speech, its live conversation over a WebSocket) and
ChatGPT are stood in for, so it needs no internet. Covers: a tour recorded in Gemini's natural voice when it downloads,
kept at 16 kHz, a part recorded again only when its words change, and played from the recording with no signal; the
same with ChatGPT; a sample of the guide's voice; Talk to the guide: the setup Gemini is sent (its live model, the
guide's voice, the site, captions both ways), the microphone sent at 16 kHz, the guide's voice played, captions
written, an interruption heard; and What am I looking at?: the camera's picture sent with the site, the answer shown and
kept with the trip.
"""
import base64, functools, http.server, io, json, shutil, struct, sys, tempfile, threading, time
from datetime import date, timedelta
from pathlib import Path
try:
    from playwright.sync_api import sync_playwright
    from PIL import Image
except ImportError:
    print('SKIP: needs Playwright and Pillow'); sys.exit(0)

ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_voice_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(type('H', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *a: None}), directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/wayshelf/'
T = date.today(); d = lambda k: (T + timedelta(days=k)).isoformat()
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
PCM = base64.b64encode(struct.pack('<2400h', *([1000, -1000] * 1200))).decode()     # a tenth of a second at 24 kHz
buf = io.BytesIO(); Image.new('RGB', (640, 480), (120, 90, 60)).save(buf, 'JPEG'); PHOTO = SITE / 'photo.jpg'; PHOTO.write_bytes(buf.getvalue())

GEO = {'query': {'geosearch': [{'pageid': 11, 'title': 'Cathedral of Panamá Viejo', 'lat': 9.0060, 'lon': -79.4850}]}}
DETAIL = {'query': {'pages': [{'pageid': 11, 'title': 'Cathedral of Panamá Viejo', 'extract': 'The cathedral was built between 1619 and 1626, and its tower still stands over the ruins of the old city.', 'description': 'Ruined cathedral'}]}}
INTRO = {'query': {'pages': [{'pageid': 1, 'title': 'Panamá Viejo', 'extract': 'Panamá Viejo is the remaining part of the original Panama City, founded in 1519.', 'coordinates': [{'lat': 9.0063, 'lon': -79.4856}]}]}}
trip = {'id': 'pa', 'kind': 'trip', 'title': 'Panama', 'start': d(-1), 'end': d(5),
        'places': {'Panama City, Panama': {'lat': 8.98, 'lon': -79.52, 'cc': 'PA', 'tz': 'America/Panama', 'n': 'Panama City'}},
        'days': [{'date': d(-1), 'title': 'Arrive', 'location': 'Panama City, Panama'}, {'date': d(0), 'title': 'Panamá Viejo', 'location': 'Panama City, Panama'}, {'date': d(5), 'title': 'Home', 'location': 'Panama City, Panama'}]}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='America/Panama', permissions=['microphone'])
    ctx.route('**/share.php?a=ping', lambda r: r.fulfill(status=400, content_type='application/json', body='{"error": "no such thing"}'))   # hosted with its server
    ctx.route('https://en.wikipedia.org/**', lambda r: r.fulfill(json=GEO if 'geosearch' in r.request.url else DETAIL if 'pageids=' in r.request.url else INTRO, headers=CORS))
    ctx.route('https://query.wikidata.org/**', lambda r: r.fulfill(json={'results': {'bindings': [{'a': {'value': 'https://en.wikipedia.org/wiki/Panam%C3%A1_Viejo'}}]}} if '790' in r.request.url else {'results': {'bindings': []}}, headers=CORS))
    for host in ('https://upload.wikimedia.org/**', 'https://api.open-meteo.com/**', 'https://geocoding-api.open-meteo.com/**', 'https://photon.komoot.io/**', 'https://nominatim.openstreetmap.org/**'):
        ctx.route(host, lambda r: r.abort())
    said = {'tts': [], 'ttsurl': [], 'text': [], 'look': [], 'oai': []}
    def gemini(r):
        u = r.request.url
        if u.split('?')[0].endswith('/models'):
            return r.fulfill(json={'models': [
                {'name': 'models/gemini-3.0-flash', 'supportedGenerationMethods': ['generateContent']},
                {'name': 'models/gemini-3.8-flash-tts', 'supportedGenerationMethods': ['generateContent']},
                {'name': 'models/gemini-3.8-flash-lite-tts', 'supportedGenerationMethods': ['generateContent']},
                {'name': 'models/gemini-3.8-live', 'supportedGenerationMethods': ['bidiGenerateContent']},
                {'name': 'models/gemini-3.8-live-extended-thinking', 'supportedGenerationMethods': ['bidiGenerateContent']}]}, headers=CORS)
        body = json.loads(r.request.post_data)
        if ':generateContent' in u and 'tts' in u:
            said['tts'].append(body); said['ttsurl'].append(u)
            return r.fulfill(json={'candidates': [{'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': PCM}}]}}]}, headers=CORS)
        if any('inlineData' in pt for c in body['contents'] for pt in c['parts']):
            said['look'].append(body)
            return r.fulfill(json={'candidates': [{'content': {'parts': [{'text': 'That, I believe, is the tower of the old cathedral, finished in 1626.'}]}}]}, headers=CORS)
        if body.get('generationConfig', {}).get('responseMimeType') == 'application/json':
            said['text'].append(body)
            return r.fulfill(json={'candidates': [{'content': {'parts': [{'text': json.dumps({'intro': 'Good afternoon, and welcome to Panamá Viejo.', 'closing': 'Do mind the step on your way out.',
                'stops': [{'title': 'Cathedral of Panamá Viejo', 'text': 'Look up at the tower.'}]})}]}}]}, headers=CORS)
        said['text'].append(body)
        return r.fulfill(json={'candidates': [{'content': {'parts': [{'text': 'Henry Morgan, in 1671.'}]}}]}, headers=CORS)
    ctx.route('https://generativelanguage.googleapis.com/**', gemini)
    def openai(r):
        if r.request.url.endswith('/v1/models'): return r.fulfill(json={'data': [{'id': 'gpt-6-mini'}, {'id': 'gpt-4o-mini-tts'}, {'id': 'tts-1'}]}, headers=CORS)
        if r.request.url.endswith('/v1/audio/speech'):
            said['oai'].append(json.loads(r.request.post_data))
            return r.fulfill(body=b'ID3\x03\x00\x00\x00\x00\x00\x00' + b'\x00' * 400, content_type='audio/mpeg', headers=CORS)
        r.fulfill(json={'choices': [{'message': {'content': 'Hello.'}}]}, headers=CORS)
    ctx.route('https://api.openai.com/**', openai)

    # the stand-in Gemini Live: a setup, then the guide's greeting; what the microphone sends; an interruption
    live = {'setup': None, 'audio': 0, 'text': []}
    def on_ws(ws):
        def got(m):
          try:
            j = json.loads(m)
            if 'setup' in j:
                live['setup'] = j['setup']; ws.send(json.dumps({'setupComplete': {}}))
            elif 'realtimeInput' in j and 'text' in j['realtimeInput']:
                live['text'].append(j['realtimeInput']['text'])
                ws.send(json.dumps({'serverContent': {'modelTurn': {'parts': [{'inlineData': {'mimeType': 'audio/pcm;rate=24000', 'data': PCM}}]}}}))
                ws.send(json.dumps({'serverContent': {'outputTranscription': {'text': 'Good afternoon. '}}}))
                ws.send(json.dumps({'serverContent': {'outputTranscription': {'text': 'Shall we begin at the cathedral?'}, 'turnComplete': True}}))
            elif 'realtimeInput' in j and 'audio' in j['realtimeInput']:
                a = j['realtimeInput']['audio']; assert a['mimeType'] == 'audio/pcm;rate=16000', a['mimeType']
                live['audio'] += 1
                if live['audio'] == 3:
                    ws.send(json.dumps({'serverContent': {'inputTranscription': {'text': 'Who built it?'}}}))
                    ws.send(json.dumps({'serverContent': {'interrupted': True}}))
          except Exception as e:
            print('WSERR', repr(e), str(m)[:200])
        ws.on_message(got)
    ctx.route_web_socket('wss://generativelanguage.googleapis.com/**', on_ws)

    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '#/'); pg.wait_for_function('typeof DB !== "undefined"'); time.sleep(0.5)
    trip['placesV'] = pg.evaluate('PLACES_VERSION'); pg.evaluate("t => DB.put('trips', t)", trip)
    pg.evaluate("() => { localStorage.setItem('ws-pp-later','1'); localStorage.setItem('ws-key-gemini', 'AIza-good-0123456789'); }")

    # 1. the tour recorded in Gemini's voice as it downloads, kept at 16 kHz
    pg.evaluate('() => syncGuides(true)')
    r = pg.evaluate("""() => DB.get('guides','whs-790').then(g => Promise.all(Object.keys(g.audio.parts).map(k => g.audio.parts[k].blob.arrayBuffer().then(a => [k, g.audio.parts[k].blob.type, new DataView(a).getUint32(24, true), a.byteLength])))
                        .then(l => ({who: g.audio.who, parts: l, ai: g.ai && g.ai.by})))""")
    assert r['ai'] == 'gemini' and r['who'] == 'gemini|jasper|Charon', r
    assert sorted(x[0] for x in r['parts']) == ['0', 'closing', 'intro'] and all(x[1] == 'audio/wav' and x[2] == 16000 and x[3] == 44 + 1600 * 2 for x in r['parts']), r['parts']
    t0 = said['tts'][0]
    assert '/models/gemini-3.8-flash-tts:generateContent' in said['ttsurl'][0] and t0['generationConfig']['responseModalities'] == ['AUDIO']
    assert t0['generationConfig']['speechConfig'] == {'languageCode': 'en-GB', 'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': 'Charon'}}}
    assert 'Received Pronunciation' in t0['contents'][0]['parts'][0]['text'] and 'welcome to Panamá Viejo' in t0['contents'][0]['parts'][0]['text']
    n = len(said['tts']); pg.evaluate('() => syncGuides(true)'); assert len(said['tts']) == n, 'nothing recorded twice'
    # 2. played from the recording, with no signal
    ctx.set_offline(True)
    pg.goto(BASE + '#/'); pg.evaluate("location.hash = '#/guide/whs-790'"); pg.wait_for_selector('.gd-stop')
    assert 'Recorded voice' in pg.inner_text('.gd-who')
    pg.evaluate("() => { window.__played = []; const o = window.playBlob; window.playBlob = function (b, d) { window.__played.push(b.type); return o(b, d); }; }")
    pg.click('#gdPlay'); time.sleep(0.5)
    pl = pg.evaluate('window.__played'); assert pl and set(pl) == {'audio/wav'}, pl      # the welcome, then on to the first stop
    pg.click('#gdPlay')
    ctx.set_offline(False)
    # 3. Celeste: a new voice, so the tour is recorded again in hers
    pg.goto(BASE + '#/more'); pg.wait_for_selector('.gd-set')
    pg.click('.gd-opt:has(input[value="celeste"])'); pg.wait_for_selector('.gd-opt.on:has(input[value="celeste"])'); pg.wait_for_selector('#gdGem')
    assert pg.input_value('#gdGem') == 'Vindemiatrix' and pg.input_value('#gdRec') == 'gemini'
    n = len(said['tts']); pg.evaluate('() => syncGuides(true)')
    assert len(said['tts']) > n and said['tts'][-1]['generationConfig']['speechConfig']['voiceConfig']['prebuiltVoiceConfig']['voiceName'] == 'Vindemiatrix'
    # 4. a sample of her voice, and ChatGPT's voice instead
    n = len(said['tts']); pg.click('#gdHear'); pg.wait_for_selector('#gdHear:has-text("Hear")'); assert len(said['tts']) == n + 1
    pg.evaluate("() => localStorage.setItem('ws-key-openai', 'sk-good-0123456789')"); pg.goto(BASE + '#/'); pg.goto(BASE + '#/more'); pg.wait_for_selector('#gdRec')
    pg.select_option('#gdRec', 'openai'); pg.click('#gdHear'); pg.wait_for_function('() => !document.querySelector("#gdHear").disabled')
    o = said['oai'][-1]; assert o['model'] == 'gpt-4o-mini-tts' and o['voice'] == 'sage' and o['response_format'] == 'mp3' and 'Received Pronunciation' in o['instructions'], o
    pg.select_option('#gdRec', 'gemini')

    # 5. Talk to the guide
    pg.goto(BASE + '#/guide/whs-790'); pg.wait_for_selector('#gdTalk')
    pg.click('#gdTalk'); pg.wait_for_selector('.lv-guide')
    st = live['setup']
    assert st['model'] == 'models/gemini-3.8-live', st['model']
    assert st['generationConfig']['responseModalities'] == ['AUDIO'] and st['generationConfig']['speechConfig']['voiceConfig']['prebuiltVoiceConfig']['voiceName'] == 'Vindemiatrix'
    assert st['inputAudioTranscription'] == {} and st['outputAudioTranscription'] == {}
    sysmsg = st['systemInstruction']['parts'][0]['text']
    assert 'Panamá Viejo' in sysmsg and 'Cathedral of Panamá Viejo' in sysmsg and 'Received Pronunciation' in sysmsg and 'spoken conversation' in sysmsg
    assert 'Shall we begin at the cathedral?' in pg.inner_text('#lvCap') and 'Good afternoon. Shall we begin' in pg.inner_text('#lvCap')
    for _ in range(40):
        if live['audio'] >= 3: break
        pg.wait_for_timeout(250)          # (the stand-in hears the page only while Playwright is waiting)
    assert live['audio'] >= 3, ('the microphone is sent', live['audio'], pg.evaluate('LIVE && [LIVE.ctx && LIVE.ctx.state, LIVE.ctx && LIVE.ctx.sampleRate, LIVE.mic && LIVE.mic.getTracks().map(t => t.readyState + t.label), LIVE.ws && LIVE.ws.readyState, LIVE.muted]'), errs)
    pg.wait_for_selector('.lv-you'); assert 'Who built it?' in pg.inner_text('.lv-you')
    pg.click('#lvMute'); assert 'Unmute' in pg.inner_text('#lvMute')
    pg.click('#lvEnd'); pg.wait_for_selector('#sheet', state='hidden')
    assert pg.evaluate('LIVE') is None

    # 6. What am I looking at?
    pg.goto(BASE + '#/guide/whs-790'); pg.wait_for_selector('#gdLook')
    with pg.expect_file_chooser() as fc:
        pg.click('#gdLook')
    fc.value.set_files(str(PHOTO))
    pg.wait_for_selector('#lkSay p')
    assert 'tower of the old cathedral' in pg.inner_text('#lkSay')
    lb = said['look'][-1]
    parts = lb['contents'][0]['parts']
    assert parts[0]['inlineData']['mimeType'] == 'image/jpeg' and len(parts[0]['inlineData']['data']) > 1000 and 'Panamá Viejo' in lb['systemInstruction']['parts'][0]['text']
    pg.click('#lkSave'); pg.wait_for_selector('#lkSave:has-text("Kept")')
    assert len(pg.evaluate("DB.get('trips','pa').then(t => t.myPhotos || [])")) == 1
    pg.click('#lkClose')
    assert not errs, errs
    print('PASS: the guide out loud: the tour recorded in Gemini\'s voice at 16 kHz as it downloads, nothing recorded twice, played from the recording with no signal; '
          'Celeste in her own voice; a sample, and ChatGPT\'s voice; Talk to the guide (its live model, voice, site and captions; the microphone at 16 kHz; '
          'the guide\'s voice and captions; an interruption); and What am I looking at? (the picture sent with the site, the answer, kept with the trip)')
    b.close()

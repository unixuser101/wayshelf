"""A book as a PDF, for someone without Wayshelf: made on the phone from the Share sheet, in Chrome set up as a phone.

    python tests/pdf_test.py [folder to keep the PDF in]

Needs Playwright (pip install playwright) and Google Chrome; it skips itself without them. Covers:
  1. Share › Send as a PDF makes a PDF of the book: a cover, the story, every day, the diary and the photos, one A4 page
     each picture; it is a well-formed PDF (checked with qpdf when there is one)
  2. without the photo pages it is shorter and smaller
"""
import functools, http.server, re, shutil, subprocess, sys, tempfile, threading
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print('SKIP: needs Playwright'); sys.exit(0)

ROOT = Path(__file__).resolve().parents[1]
SITE = Path(tempfile.mkdtemp(prefix='ws_pdf_'))
shutil.copytree(ROOT / 'app', SITE / 'wayshelf')
KEEP = Path(sys.argv[1]) if len(sys.argv) > 1 else None

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}'

# made-up photos, drawn in the page: a colour, a size and a word
SEED = r'''
async () => {
  const pic = async (id, w, h, colour, word) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, colour); gr.addColorStop(1, '#0B2D4A'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold ' + Math.round(h / 6) + 'px sans-serif'; g.fillText(word, w * 0.08, h * 0.6);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85)); await DB.put('photos', { id, blob });
  };
  await pic('p-cover', 1600, 1067, '#2a9d8f', 'Arenal'); await pic('p-d1', 1600, 1200, '#e76f51', 'Antigua');
  await pic('p-d2', 1200, 1600, '#8ab17d', 'Tikal'); await pic('p-hl', 1600, 1067, '#e9c46a', 'Volcán');
  for (let i = 0; i < 7; i++) await pic('p-g' + i, i % 3 ? 1600 : 1067, i % 3 ? 1067 : 1600, ['#264653', '#2a9d8f', '#f4a261', '#e76f51'][i % 4], 'Photo ' + (i + 1));
  const long = 'We woke to howler monkeys and a sky the colour of pearl. '.repeat(14);
  await DB.put('trips', { id: 'pdf-trip', kind: 'trip', title: 'Guatemala & Costa Rica: volcanoes, cloud forests and the Caribbean coast',
    destination: 'Guatemala, Costa Rica', start: '2025-12-28', end: '2026-01-16', travellers: 'David & Kathryn',
    cover: 'p-cover', introduction: 'Three weeks from the Mayan highlands to the Pacific.\n\nCafé, ruins, volcanoes: ¡qué viaje! ' + long,
    highlights: [{ photo: 'p-hl', caption: 'Volcán Arenal at dawn' }, { photo: 'p-d1', caption: 'Antigua' }],
    days: Array.from({ length: 6 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 28 + i)).toISOString().slice(0, 10),title: ['Arrive in Guatemala City', 'Antigua', 'Lake Atitlán', 'Tikal', 'Fly to San José', 'Arenal'][i],
      location: i < 4 ? 'Guatemala' : 'Costa Rica', photo: i === 0 ? 'p-d1' : i === 3 ? 'p-d2' : '', description: i % 2 ? long : 'A gentle day.',
      items: i === 0 ? [{ type: 'flight', title: 'London to Guatemala City', when: '10:00', status: ['booked', 'Confirmed'], facts: [['Booking reference', 'SECRET99'], ['Baggage', '23 kg']],
        legs: [{ from: { name: 'London Heathrow' }, to: { name: 'Madrid' }, flight: 'IB3163', times: '10:00–13:30' }, { connection: 'Change in Madrid, 2 h', from: { name: 'Madrid' }, to: { name: 'Guatemala City' }, flight: 'IB6341' }] },
        { type: 'hotel', title: 'Hotel Casa Santo Domingo', facts: [['Address', '3a Calle Oriente 28, Antigua'], ['Confirmation', 'ABC123']], description: 'Two nights, breakfast included.' }] : [] })),
    diary: [{ date: '2025-12-29', place: 'Antigua', text: 'Walked the cobbles at sunrise.', photos: ['p-g0', 'p-g1'] }, { date: '2026-01-02', place: 'Tikal', by: 'Kathryn', text: long, photos: ['p-g2'] }],
    photos: ['p-g0', 'p-g1', 'p-g2', 'p-g3', 'p-g4', 'p-g5', 'p-g6'], back: { photo: 'p-cover', text: 'Pura vida.' } });
}
'''


def make(pg, photos):
    pg.goto('about:blank'); pg.goto(BASE + '/wayshelf/#/trip/pdf-trip'); pg.wait_for_selector('.bookhead h1')
    pg.click('.topbar [data-act="share"]'); pg.click('[data-act="pdf"]'); pg.wait_for_selector('#pdfMake')
    if not photos:
        pg.uncheck('#pdfPics')
    pg.click('#pdfMake'); pg.wait_for_selector('text=Your PDF is ready', timeout=60000)
    note = pg.inner_text('.sharedone')
    with pg.expect_download() as dl:
        pg.click('#pdfSave')
    path = Path(dl.value.path())
    return path.read_bytes(), int(re.search(r'(\d+) pages', note).group(1))


errors = []
with sync_playwright() as pw:
    try:
        br = pw.chromium.launch(channel='chrome')
    except Exception:
        print('SKIP: Google Chrome not found'); sys.exit(0)
    ctx = br.new_context(**pw.devices['Pixel 7'], accept_downloads=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(BASE + '/wayshelf/'); pg.wait_for_function("typeof DB !== 'undefined'")
    pg.evaluate(SEED)

    pdf, pages = make(pg, True)
    assert pdf.startswith(b'%PDF-1.4') and pdf.rstrip().endswith(b'%%EOF')
    assert pdf.count(b'/Type /Page ') == pages and pages >= 8, pages
    assert b'/Title <FEFF' in pdf
    if shutil.which('qpdf'):
        made = SITE / 'book.pdf'; made.write_bytes(pdf)
        r = subprocess.run(['qpdf', '--check', str(made)], capture_output=True)
        assert r.returncode == 0, r.stdout.decode() + r.stderr.decode()
    if KEEP:
        KEEP.mkdir(parents=True, exist_ok=True); (KEEP / 'book.pdf').write_bytes(pdf)
    print(f'Test 1 PASS: Send as a PDF makes a well-formed {pages}-page PDF of the book ({len(pdf) // 1024} KB)')

    small, fewer = make(pg, False)
    assert fewer < pages and len(small) < len(pdf), (fewer, pages)
    print(f'Test 2 PASS: without the photo pages it has {fewer} pages ({len(small) // 1024} KB)')
    br.close()

assert not errors, errors
print('All PDF tests pass')

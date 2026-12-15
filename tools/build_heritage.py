"""Builds app/heritage.json, the UNESCO World Heritage List for the traveller's passport, from Wikidata
(public domain, CC0): every site with its UNESCO number (only the site itself, not its parts), its name in English, its
countries (ISO 3166 codes), a position and the year it was inscribed.

    python tools/build_heritage.py

Each entry: [UNESCO number, name, "CC CC", latitude, longitude, year]. Run it again after each year's World Heritage
Committee to add the new sites; numbers never change, so the sites travellers have ticked stay ticked.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'app' / 'heritage.json'
QUERY = """
SELECT ?item ?id ?label ?cc ?cc2 ?country ?coord ?year ?end WHERE {
  ?item wdt:P757 ?id .
  FILTER(REGEX(?id, "^[0-9]+(bis|ter|quater|rev)?$"))
  OPTIONAL { ?item wdt:P17 ?country . OPTIONAL { ?country wdt:P297 ?cc . } }
  OPTIONAL { ?item wdt:P131/wdt:P17 ?country2 . ?country2 wdt:P297 ?cc2 . }
  OPTIONAL { ?item p:P1435 ?gone . ?gone ps:P1435 wd:Q9259 . ?gone pq:P582 ?end . }
  OPTIONAL { ?item wdt:P625 ?coord . }
  OPTIONAL { ?item p:P1435 ?st . ?st ps:P1435 wd:Q9259 . ?st pq:P580 ?start . BIND(YEAR(?start) AS ?year) }
  ?item rdfs:label ?label . FILTER(LANG(?label) = "en")
}"""


def main():
    url = 'https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(QUERY)
    req = urllib.request.Request(url, headers={'User-Agent': 'Wayshelf-heritage-builder/1.0 (offline list for a travel app)'})
    rows = json.load(urllib.request.urlopen(req, timeout=120))['results']['bindings']
    # kingdoms whose own item has no ISO code: the country the site is in
    kingdom = {'http://www.wikidata.org/entity/Q29999': 'NL', 'http://www.wikidata.org/entity/Q55': 'NL', 'http://www.wikidata.org/entity/Q756617': 'DK'}
    # a number taken off the list (Dresden, Liverpool): every record of it ended, and no extension carries it on;
    # a record ended only because it was merged into a bigger site (Altamira, Gelati) does not take the number off
    ended, alive = set(), set()
    for r in rows:
        sid = int(re.match(r'\d+', r['id']['value']).group(0))
        (ended if 'end' in r else alive).add((sid, r['item']['value']))
    alive_ids = {sid for sid, _ in alive - ended}
    sites, gone = {}, {sid for sid, _ in ended} - alive_ids
    for r in sorted(rows, key=lambda r: not re.fullmatch(r'\d+', r['id']['value'])):     # the site's own number before "bis"
        sid = int(re.match(r'\d+', r['id']['value']).group(0))                            # 208bis: an extension of site 208
        s = sites.setdefault(sid, {'n': r['label']['value'], 'cc': set(), 'cc2': set(), 'pos': None, 'year': None, 'item': r['item']['value']})
        if 'cc' in r:
            s['cc'].add(r['cc']['value'].upper())
        elif r.get('country', {}).get('value') in kingdom:
            s['cc'].add(kingdom[r['country']['value']])
        if 'cc2' in r:
            s['cc2'].add(r['cc2']['value'].upper())
        if 'coord' in r and not s['pos']:
            m = re.match(r'Point\(([-\d.]+) ([-\d.]+)\)', r['coord']['value'])
            if m:
                s['pos'] = (round(float(m.group(2)), 4), round(float(m.group(1)), 4))
        if 'year' in r and r['year']['value']:
            y = int(float(r['year']['value']))
            s['year'] = min(s['year'] or y, y)
    gone -= {1743}            # Kapova (Shulgan-Tash) Cave, inscribed 2025: an end date in Wikidata by mistake
    print('taken off the list:', sorted((sid, sites[sid]['n']) for sid in gone))
    # a site with no country recorded (the Dutch ones): the country of the nearest site that has one
    placed = [(s['pos'], s['cc'] or s['cc2']) for s in sites.values() if s['pos'] and (s['cc'] or s['cc2'])]
    for s in sites.values():
        if not (s['cc'] or s['cc2']) and s['pos']:
            near = min(placed, key=lambda p: (p[0][0] - s['pos'][0]) ** 2 + (p[0][1] - s['pos'][1]) ** 2)
            if abs(near[0][0] - s['pos'][0]) + abs(near[0][1] - s['pos'][1]) < 0.3:
                s['cc2'] = set(sorted(near[1])[:1])
    out = [[sid, s['n'], ' '.join(sorted(s['cc'] or s['cc2'])), *(s['pos'] or (None, None)), s['year']] for sid, s in sorted(sites.items()) if sid not in gone]
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(out)} sites, {OUT.stat().st_size // 1024} KB -> {OUT}')
    print('no country:', [x[:2] for x in out if not x[2]][:10])
    print('no position:', [x[:2] for x in out if x[3] is None][:10])
    print('Guatemala:', [x[1] for x in out if 'GT' in x[2].split()])


if __name__ == '__main__':
    sys.exit(main())

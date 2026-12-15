"""Builds app/places.json: the places on the Wayshelf World List that are counted on their own, apart from the
country they belong to. The list is Wayshelf's own. The countries and territories themselves are the international
standard's (ISO 3166-1, and Kosovo), which the app already has in app.js (REGIONS and TERRITORIES).

    python tools/build_places.py

A place is on the list of its own when one of these rules, and nothing else, puts it there:

  nation    one of the nations or emirates that together make up a country (the United Kingdom, the United Arab Emirates)
  island    an island in the sea, or a group normally named together, that about 100,000 people or more live on, that no
            road joins to the rest of its country, and that is not the country's own main island
  far       an island or group where people live, about 300 km or more from the rest of its country
  apart     a whole state, province or region cut off from the rest of its country by another country or by the sea
  self-run  a place that governs itself and keeps its own border, though few countries recognise it

Being on the list, or not, says nothing about who a place belongs to: it is a traveller's list, not a political one.

Each place: (rule, country code, slug, name, [other names to find on a trip, plain, lower case]). Its id in the passport is
p-<slug>: never change a slug once published (a ticked place would be lost). A name is only looked for on trips to that
country.
"""
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / 'app'
OUT = APP / 'places.json'
RULES = ('nation', 'island', 'far', 'apart', 'self-run')

PLACES = [
    # nations and emirates that make up a country
    ('nation', 'GB', 'england', 'England', ['london', 'oxford', 'cambridge', 'bath', 'york', 'manchester', 'liverpool', 'cornwall', 'lake district', 'cotswolds', 'brighton', 'windermere']),
    ('nation', 'GB', 'scotland', 'Scotland', ['edinburgh', 'glasgow', 'inverness', 'aberdeen', 'isle of skye', 'skye', 'fort william', 'st andrews', 'orkney', 'shetland', 'loch ness', 'loch lomond']),
    ('nation', 'GB', 'wales', 'Wales', ['cardiff', 'swansea', 'snowdonia', 'conwy', 'llandudno', 'tenby', 'st davids', 'anglesey', 'pembrokeshire']),
    ('nation', 'GB', 'northern-ireland', 'Northern Ireland', ['belfast', 'derry', 'londonderry', "giant's causeway", 'bushmills']),
    ('nation', 'AE', 'abu-dhabi', 'Abu Dhabi', ['al ain', 'yas island', 'saadiyat island']),
    ('nation', 'AE', 'ajman', 'Ajman', []),
    ('nation', 'AE', 'dubai', 'Dubai', []),
    ('nation', 'AE', 'fujairah', 'Fujairah', []),
    ('nation', 'AE', 'ras-al-khaimah', 'Ras Al Khaimah', ['ras al-khaimah']),
    ('nation', 'AE', 'sharjah', 'Sharjah', []),
    ('nation', 'AE', 'umm-al-quwain', 'Umm Al Quwain', ['umm al-quwain']),

    # Europe
    ('island', 'GB', 'isle-of-wight', 'Isle of Wight', ['cowes', 'ventnor']),
    ('island', 'ES', 'balearic-islands', 'Balearic Islands', ['balearics', 'mallorca', 'majorca', 'menorca', 'minorca', 'ibiza', 'formentera', 'palma', 'palma de mallorca']),
    ('island', 'ES', 'canary-islands', 'Canary Islands', ['canaries', 'tenerife', 'gran canaria', 'lanzarote', 'fuerteventura', 'la gomera', 'la palma', 'el hierro', 'las palmas']),
    ('apart', 'ES', 'ceuta', 'Ceuta', []),
    ('apart', 'ES', 'melilla', 'Melilla', []),
    ('island', 'PT', 'azores', 'Azores', ['ponta delgada', 'sao miguel', 'terceira', 'faial', 'pico island']),
    ('island', 'PT', 'madeira', 'Madeira', ['funchal', 'porto santo']),
    ('island', 'FR', 'corsica', 'Corsica', ['ajaccio', 'bastia', 'bonifacio', 'calvi', 'porto-vecchio']),
    ('island', 'IT', 'sicily', 'Sicily', ['palermo', 'catania', 'taormina', 'syracuse', 'siracusa', 'agrigento', 'cefalu', 'noto', 'ragusa']),
    ('island', 'IT', 'sardinia', 'Sardinia', ['cagliari', 'alghero', 'olbia', 'costa smeralda']),
    ('island', 'GR', 'crete', 'Crete', ['heraklion', 'chania', 'rethymno', 'agios nikolaos', 'elounda']),
    ('island', 'GR', 'cyclades', 'The Cyclades', ['santorini', 'mykonos', 'naxos', 'paros', 'milos', 'syros', 'ios', 'oia', 'fira', 'tinos', 'sifnos', 'delos']),
    ('island', 'GR', 'dodecanese', 'The Dodecanese', ['rhodes', 'kos', 'patmos', 'symi', 'karpathos', 'lindos', 'kalymnos', 'leros']),
    ('island', 'GR', 'ionian-islands', 'Ionian Islands', ['corfu', 'kefalonia', 'cephalonia', 'zakynthos', 'zante', 'ithaca', 'lefkada', 'paxos']),
    ('island', 'GR', 'north-aegean-islands', 'North Aegean Islands', ['lesbos', 'lesvos', 'samos', 'chios', 'lemnos', 'limnos', 'ikaria', 'mytilene']),
    ('self-run', 'CY', 'northern-cyprus', 'Northern Cyprus', ['north cyprus', 'kyrenia', 'famagusta', 'girne']),
    ('self-run', 'MD', 'transnistria', 'Transnistria', ['tiraspol', 'bender']),
    ('apart', 'RU', 'kaliningrad', 'Kaliningrad', ['svetlogorsk', 'curonian spit']),
    ('island', 'RU', 'sakhalin', 'Sakhalin', ['yuzhno-sakhalinsk']),

    # the Americas
    ('apart', 'US', 'alaska', 'Alaska', ['anchorage', 'fairbanks', 'juneau', 'denali', 'ketchikan', 'skagway', 'sitka', 'seward', 'glacier bay']),
    ('island', 'US', 'hawaii', 'Hawaii', ['hawaiian islands', 'honolulu', 'oahu', 'maui', 'kauai', 'waikiki', 'kona', 'hilo', 'big island']),
    ('island', 'CA', 'newfoundland', 'Newfoundland', ["st john's", 'gros morne', 'gander', 'corner brook']),
    ('island', 'CA', 'vancouver-island', 'Vancouver Island', ['victoria', 'tofino', 'nanaimo', 'ucluelet', 'campbell river']),
    ('island', 'VE', 'margarita-island', 'Margarita Island', ['isla margarita', 'isla de margarita', 'porlamar']),
    ('far', 'CO', 'san-andres-and-providencia', 'San Andrés and Providencia', ['san andres', 'providencia']),
    ('far', 'EC', 'galapagos-islands', 'Galápagos Islands', ['galapagos', 'puerto ayora', 'puerto baquerizo moreno', 'baltra', 'isabela island']),
    ('far', 'BR', 'fernando-de-noronha', 'Fernando de Noronha', []),
    ('island', 'AR', 'tierra-del-fuego', 'Tierra del Fuego (Argentina)', ['tierra del fuego', 'ushuaia']),
    ('island', 'CL', 'chiloe', 'Chiloé', ['castro', 'ancud', 'chiloe island']),
    ('far', 'CL', 'easter-island', 'Easter Island', ['rapa nui', 'hanga roa']),
    ('far', 'CL', 'juan-fernandez-islands', 'Juan Fernández Islands', ['robinson crusoe island']),
    ('far', 'BQ', 'saba', 'Saba', []),
    ('far', 'BQ', 'sint-eustatius', 'Sint Eustatius', ['statia', 'st eustatius']),

    # Africa, and the Atlantic and Indian Oceans
    ('far', 'SH', 'ascension-island', 'Ascension Island', ['ascension']),
    ('far', 'SH', 'tristan-da-cunha', 'Tristan da Cunha', []),
    ('apart', 'AO', 'cabinda', 'Cabinda', []),
    ('island', 'GQ', 'bioko', 'Bioko', ['malabo']),
    ('far', 'GQ', 'annobon', 'Annobón', []),
    ('self-run', 'SO', 'somaliland', 'Somaliland', ['hargeisa', 'berbera', 'laas geel']),
    ('island', 'TZ', 'zanzibar', 'Zanzibar', ['stone town', 'nungwi', 'kendwa', 'paje', 'pemba', 'pemba island']),
    ('island', 'MG', 'nosy-be', 'Nosy Be', ['hell-ville']),
    ('island', 'KM', 'anjouan', 'Anjouan', ['mutsamudu']),
    ('far', 'MU', 'rodrigues', 'Rodrigues', ['rodrigues island', 'port mathurin']),
    ('far', 'SC', 'outer-islands-of-seychelles', 'The Outer Islands of Seychelles', ['aldabra', 'alphonse island', 'desroches', 'farquhar']),

    # the Middle East and Asia
    ('apart', 'PS', 'gaza', 'Gaza', ['gaza city', 'gaza strip']),
    ('apart', 'OM', 'musandam', 'Musandam', ['khasab']),
    ('far', 'YE', 'socotra', 'Socotra', ['hadibo']),
    ('island', 'IR', 'qeshm', 'Qeshm', ['qeshm island']),
    ('self-run', 'GE', 'abkhazia', 'Abkhazia', ['sukhumi']),
    ('self-run', 'GE', 'south-ossetia', 'South Ossetia', ['tskhinvali']),
    ('apart', 'AZ', 'nakhchivan', 'Nakhchivan', ['naxcivan']),
    ('far', 'IN', 'andaman-and-nicobar-islands', 'Andaman and Nicobar Islands', ['andaman islands', 'andamans', 'port blair', 'sri vijaya puram', 'havelock island', 'swaraj dweep']),
    ('far', 'IN', 'lakshadweep', 'Lakshadweep', ['agatti', 'bangaram', 'kavaratti']),
    ('island', 'CN', 'hainan', 'Hainan', ['sanya', 'haikou']),
    ('island', 'TW', 'kinmen', 'Kinmen', []),
    ('island', 'TW', 'penghu', 'Penghu', ['magong', 'pescadores']),
    ('island', 'KR', 'jeju', 'Jeju', ['jeju island', 'jeju city', 'seogwipo']),
    ('island', 'JP', 'hokkaido', 'Hokkaido', ['sapporo', 'niseko', 'hakodate', 'otaru', 'furano', 'asahikawa']),
    ('far', 'JP', 'okinawa-and-the-ryukyu-islands', 'Okinawa and the Ryukyu Islands', ['okinawa', 'naha', 'ishigaki', 'miyakojima', 'iriomote', 'ryukyu islands']),
    ('far', 'JP', 'ogasawara-islands', 'Ogasawara Islands', ['ogasawara', 'bonin islands', 'chichijima']),
    ('island', 'VN', 'phu-quoc', 'Phú Quốc', ['phu quoc island', 'duong dong']),
    ('island', 'MY', 'langkawi', 'Langkawi', ['pantai cenang']),
    ('apart', 'MY', 'sabah', 'Sabah', ['kota kinabalu', 'sandakan', 'sepilok', 'semporna', 'sipadan', 'mount kinabalu']),
    ('apart', 'MY', 'sarawak', 'Sarawak', ['kuching', 'miri', 'mulu', 'gunung mulu', 'bako']),
    ('island', 'ID', 'sumatra', 'Sumatra', ['medan', 'lake toba', 'bukit lawang', 'padang', 'banda aceh', 'palembang']),
    ('island', 'ID', 'riau-islands', 'Riau Islands', ['bintan', 'batam']),
    ('island', 'ID', 'bangka-belitung', 'Bangka Belitung', ['belitung', 'bangka']),
    ('island', 'ID', 'kalimantan', 'Kalimantan', ['tanjung puting', 'pangkalan bun', 'balikpapan', 'banjarmasin', 'pontianak']),
    ('island', 'ID', 'sulawesi', 'Sulawesi', ['makassar', 'tana toraja', 'toraja', 'rantepao', 'manado', 'bunaken', 'wakatobi']),
    ('island', 'ID', 'bali', 'Bali', ['ubud', 'seminyak', 'denpasar', 'sanur', 'canggu', 'kuta', 'nusa dua', 'uluwatu', 'jimbaran', 'amed', 'lovina', 'nusa penida', 'nusa lembongan']),
    ('island', 'ID', 'nusa-tenggara', 'Nusa Tenggara (Lombok to Flores)', ['lombok', 'gili trawangan', 'gili islands', 'gili air', 'flores', 'labuan bajo', 'komodo', 'sumba', 'sumbawa', 'kupang', 'senggigi']),
    ('island', 'ID', 'maluku', 'Maluku', ['ambon', 'banda islands', 'banda neira', 'ternate', 'halmahera']),
    ('island', 'ID', 'western-new-guinea', 'Western New Guinea', ['raja ampat', 'sorong', 'jayapura', 'wamena', 'west papua', 'baliem valley']),
    ('apart', 'TL', 'oecusse', 'Oecusse', ['pante macassar']),
    ('island', 'PH', 'visayas', 'The Visayas', ['cebu', 'cebu city', 'bohol', 'panglao', 'boracay', 'iloilo', 'negros', 'dumaguete', 'siquijor', 'malapascua', 'moalboal', 'bacolod', 'tacloban']),
    ('island', 'PH', 'mindanao', 'Mindanao', ['davao', 'siargao', 'cagayan de oro', 'zamboanga', 'camiguin']),
    ('island', 'PH', 'mindoro', 'Mindoro', ['puerto galera']),
    ('island', 'PH', 'palawan', 'Palawan', ['el nido', 'coron', 'puerto princesa']),

    # Oceania
    ('island', 'AU', 'tasmania', 'Tasmania', ['hobart', 'launceston', 'cradle mountain', 'freycinet', 'strahan', 'port arthur']),
    ('far', 'AU', 'lord-howe-island', 'Lord Howe Island', []),
    ('island', 'NZ', 'south-island', "New Zealand's South Island", ['south island', 'christchurch', 'queenstown', 'dunedin', 'milford sound', 'wanaka', 'te anau', 'kaikoura', 'picton', 'nelson', 'franz josef', 'fox glacier', 'mount cook', 'lake tekapo']),
    ('far', 'NZ', 'chatham-islands', 'Chatham Islands', []),
    ('island', 'FJ', 'vanua-levu', 'Vanua Levu', ['savusavu', 'labasa']),
    ('far', 'FJ', 'rotuma', 'Rotuma', []),
    ('island', 'PG', 'new-britain', 'New Britain', ['rabaul', 'kokopo', 'kimbe']),
    ('island', 'PG', 'new-ireland', 'New Ireland', ['kavieng']),
    ('island', 'PG', 'bougainville', 'Bougainville', ['arawa', 'buka']),
    ('island', 'SB', 'malaita', 'Malaita', ['auki']),
    ('far', 'SB', 'santa-cruz-islands', 'Santa Cruz Islands', ['lata']),
    ('far', 'FM', 'chuuk', 'Chuuk', ['weno', 'chuuk lagoon', 'truk lagoon']),
    ('far', 'FM', 'kosrae', 'Kosrae', []),
    ('far', 'FM', 'yap', 'Yap', ['colonia']),
    ('far', 'KI', 'line-islands', 'Line Islands', ['kiritimati', 'christmas island', 'fanning island', 'tabuaeran']),
    ('far', 'KI', 'phoenix-islands', 'Phoenix Islands', ['kanton']),
    ('far', 'CK', 'northern-cook-islands', 'Northern Cook Islands', ['penrhyn', 'manihiki', 'pukapuka']),
    ('far', 'PF', 'tuamotu-islands', 'Tuamotu Islands', ['rangiroa', 'fakarava', 'tikehau', 'manihi']),
    ('far', 'PF', 'marquesas-islands', 'Marquesas Islands', ['marquesas', 'nuku hiva', 'hiva oa', 'fatu hiva', 'ua pou']),
    ('far', 'PF', 'gambier-islands', 'Gambier Islands', ['mangareva', 'rikitea']),
    ('far', 'PF', 'austral-islands', 'Austral Islands', ['tubuai', 'rurutu', 'raivavae']),
]


def codes():
    """The app's own countries and territories, from app.js, so the two can never disagree."""
    js = (APP / 'app.js').read_text(encoding='utf-8')
    reg = re.search(r'var REGIONS = \[(.*?)\n\]', js, re.S).group(1)
    ter = re.search(r'var TERRITORIES = \{(.*?)\};', js, re.S).group(1)
    return set(re.findall(r'\b[A-Z]{2}\b', ' '.join(re.findall(r"'([A-Z]{2}(?: [A-Z]{2})*)'", reg + ter))))


def build():
    cc, slugs, names = codes(), set(), {}
    for rule, c, slug, name, aka in PLACES:
        assert rule in RULES, (slug, rule)
        assert c in cc, f'{slug}: {c} is not one of the app\'s countries'
        assert re.fullmatch(r'[a-z]+(-[a-z]+)*', slug) and len(slug) > 2 and slug not in slugs, slug
        slugs.add(slug)
        for a in aka:
            assert a.isascii() and a == a.lower(), (slug, a)
            assert names.setdefault((c, a), slug) == slug, f'{a} is in both {names[(c, a)]} and {slug}'
    out = [[c, slug, name, aka] for _, c, slug, name, aka in PLACES]
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8', newline='\n')
    return len(cc), len(out)


if __name__ == '__main__':
    n, m = build()
    print(f'{n} countries and territories + {m} places of their own = {n + m} on the list -> {OUT}')
    sys.exit(0)

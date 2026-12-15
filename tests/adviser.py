"""A stand-in for an adviser's software: writes a client's holidays the way FORMAT.md describes them ("From a travel
adviser"), for the tests."""
import hashlib
import json
from pathlib import Path

VERSION = 1


def _save(folder, trip):
    Path(folder).mkdir(parents=True, exist_ok=True)
    (Path(folder) / 'trip.json').write_text(json.dumps(trip, ensure_ascii=False), encoding='utf-8')
    return trip


def _trip(id_, kind, title, destination, start, end, stamp, source):
    return {'format': 'wayshelf-trip', 'version': VERSION, 'id': id_, 'kind': kind, 'planning': False, 'title': title, 'destination': destination, 'start': start,
            'end': end, 'when': '', 'travellers': '', 'introduction': '', 'cover': '', 'highlights': [], 'photos': [], 'days': [], 'whole_trip': [], 'diary': [],
            'back': {'text': '', 'photo': ''}, 'source': {'by': 'tailorway', 'kind': kind, 'stamp': stamp, **source}, 'files': {}}


def _picture(trip, address):
    """A picture's id, the same each time for the same picture."""
    if not address:
        return ''
    pid = 'tw' + hashlib.sha1(address.encode()).hexdigest()[:14]
    trip['files'][pid] = address
    return pid


def write_trip(folder, data, asset, id_, kind, stamp=''):
    days = data['days']
    t = _trip(id_, 'trip', data['title'], data['destination'], days[0]['iso'], days[-1]['iso'], stamp, {'reference': data['reference'], 'brand': data['brand']})
    t.update(travellers=data['customer'], introduction=data['introduction'], cover=_picture(t, asset(data['hero'], 'hero')))
    for d in days:
        items = [{'type': i['type'].lower(), 'title': i['title'], 'when': '', 'facts': [[f[0], f[1]] for f in i['facts']], 'description': '', 'status': list(i['status'])} for i in d['items']]
        t['days'].append({'date': d['iso'], 'title': d['title'], 'location': d['location'], 'description': '', 'photo': _picture(t, asset(d['image'], 'day')), 'items': items})
    return _save(folder, t)


def write_memory(folder, memory, diary, id_, stamp):
    data = memory['data']
    t = _trip(id_, 'memory', memory['title'], diary[-1]['country'], diary[0]['day'], diary[-1]['day'], stamp, {'reference': '', 'brand': {}})
    t.update(cover_lettered=True, when=f"{memory['dates']} · {data['pacing']}", introduction=data['body'].replace('**', ''), cover=_picture(t, 'cover.jpg'))
    for p in data['photos']:
        pid = _picture(t, f"pictures/{p['file']}")
        t['photos'].append(pid); t['highlights'].append({'photo': pid, 'caption': p['caption']})
    for e in diary:
        t['diary'].append({'date': e['day'], 'place': f"{e['place']}, {e['country']}", 'text': e['text'], 'photos': [_picture(t, f'diary/{p}') for p in e['photos']]})
    return _save(folder, t)


def write_shelf(folder, brand, customer, entries):
    trips = [{'id': e['id'], 'url': f"trips/{e['slug']}/trip.json", 'title': e['title'], 'stamp': e['stamp']} for e in entries]
    (Path(folder) / 'wayshelf.json').write_text(json.dumps({'format': 'wayshelf-shelf', 'version': 1, 'brand': brand, 'customer': customer, 'built': '', 'trips': trips},
                                                          ensure_ascii=False), encoding='utf-8')


def check(trip, folder):
    """What is wrong with a trip: [] when every picture it names is there."""
    used = [trip['cover'], *trip['photos'], *(d['photo'] for d in trip['days']), *(p for e in trip['diary'] for p in e['photos'])]
    return [f'no picture {p}' for p in used if p and p not in trip['files']] + [f'no file {a}' for a in trip['files'].values() if not (Path(folder) / a).is_file()]

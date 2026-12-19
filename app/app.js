/* Wayshelf: your trips on a bookshelf, on your phone.
   Everything is kept on the phone (IndexedDB): trips, photos and documents. Nothing is sent anywhere except the place
   names looked up for the weather (Open-Meteo, no key). A trip file (.wayshelf) carries a trip from one phone to another,
   or from a travel adviser; the format is described in FORMAT.md. */
'use strict';

var BUILD = '__BUILD__';
var FORMAT = 'wayshelf-trip';
var FORMAT_VERSION = 2;          // the newest format this Wayshelf understands; 2 added life's events (kind "event").
/* Life's moments: each kind of book belongs to a category of the vision, and each category is a shelf (Forever Remembered last) */
/* the categories: each is a shelf; travel has its own shelves (Away now...) */
var CATEGORIES = [['growing', 'Births & growing up', '👶'], ['love', 'Weddings & relationships', '💍'], ['celebrate', 'Celebrations & occasions', '🎉'],
  ['heritage', 'Family stories & heritage', '🌳'], ['remembrance', 'Forever Remembered', '🕊️']];
/* each kind of life book: [key, plural, one book, icon, words for its form, category] */
var EVENTS = [
  ['birth', 'Births', 'A birth', '👶', { person: "Baby's name", date: 'Born on', yearly: true, kick: 'A new arrival', ph: 'e.g. Welcome, Rosie' }, 'growing'],
  ['milestone', 'Milestones', 'A first or a milestone', '🌱', { person: 'Whose milestone', date: 'The day', kick: 'Milestone', ph: "e.g. Rosie's first day at school" }, 'growing'],
  ['graduation', 'Graduations', 'A graduation', '🎓', { person: 'Who graduated', date: 'The day', kick: 'Graduation', ph: "e.g. Tom's graduation, Leeds" }, 'growing'],
  ['engagement', 'Engagements', 'An engagement', '💌', { person: 'The couple', date: 'The day', yearly: true, kick: 'Engagement', ph: 'e.g. She said yes!' }, 'love'],
  ['wedding', 'Weddings', 'A wedding', '💍', { person: 'The couple', date: 'Wedding day', end: 'Until (a wedding weekend)', yearly: true, kick: 'Wedding', ph: 'e.g. Emma and James, 16 June 2001' }, 'love'],
  ['anniversary', 'Anniversaries', 'An anniversary', '🥂', { person: 'Whose anniversary', date: 'The day', yearly: true, kick: 'Anniversary', ph: 'e.g. Our ruby wedding' }, 'love'],
  ['birthday', 'Birthdays', 'A birthday', '🎂', { person: 'Whose birthday', date: 'The day', yearly: true, kick: 'Birthday', ph: "e.g. Mum's 80th" }, 'celebrate'],
  ['special', 'Special occasions', 'A celebration or occasion', '✨', { person: 'Who it was for', date: 'The day', end: 'Until', kick: 'Celebration', ph: 'e.g. Retirement party, family reunion' }, 'celebrate'],
  ['other', 'Other moments', 'Something else', '📔', { person: 'Who it is about', date: 'The day', end: 'Until', kick: '', ph: 'e.g. Our first home' }, 'celebrate'],
  ['heritage', 'Family stories', 'A family story', '🌳', { person: 'Whose story', date: 'From', end: 'To', kick: 'Family story', ph: 'e.g. The Bells of Whitby' }, 'heritage'],
  ['legacy', 'Living legacy', 'My life story (living legacy)', '🖋️', { person: 'Whose life story', date: 'Born', kick: 'A living legacy', ph: 'e.g. My life, for my grandchildren' }, 'heritage'],
  ['memoriam', 'Forever Remembered', 'Forever Remembered (a memorial book)', '🕊️', { person: 'Who we remember', date: 'Born', end: 'Died', kick: 'Forever remembered', ph: 'e.g. Grandad, Arthur Bell' }, 'remembrance']
];
var EVENT = {}; EVENTS.forEach(function (e) { EVENT[e[0]] = e; });
function categoryOf(t) { return eventOf(t)[5]; }
function isEvent(t) { return !!t && t.kind === 'event'; }
function eventOf(t) { return EVENT[t.event] || EVENT.other; }
function tooNew(x) { return !!x && +x.version > FORMAT_VERSION; }
/* a trip in a newer format: fetch the newest Wayshelf (the band then offers it) rather than show it half-understood */
function needUpdate() {
  try { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }); } catch (e) {}
}

var STAGES = [['away', 'Away now'], ['coming', 'Coming up'], ['planning', 'Being planned'], ['memories', 'Memories']];
var EMPTY = { away: 'When you are travelling, your trip is here', coming: 'Your next holiday will be here',
  planning: 'Trips you are still deciding on are kept here', memories: 'Trips you have been on. Add one with ＋' };

var TYPES = [['flight', 'Flight', 'plane'], ['hotel', 'Hotel', 'bed'], ['excursion', 'Excursion', 'compass'],
  ['transfer', 'Transfer', 'car'], ['car hire', 'Car hire', 'car'], ['rail', 'Train', 'train'], ['coach', 'Coach', 'bus'],
  ['cruise', 'Cruise', 'ship'], ['ferry', 'Ferry', 'ship'], ['restaurant', 'Restaurant', 'meal'], ['other', 'Other', 'star']];
var TYPE_ICON = {};
TYPES.forEach(function (t) { TYPE_ICON[t[0]] = t[2]; });
TYPE_ICON.accommodation = 'bed'; TYPE_ICON['tour / experience'] = 'compass'; TYPE_ICON['private driver'] = 'car'; TYPE_ICON['dmc package'] = 'package';

var DOC_KINDS = [['passport', 'Passports', '🛂'], ['visa', 'Visas and ESTAs', '📄'], ['insurance', 'Travel insurance', '☂️'], ['certificate', 'Certificates', '📜'],
  ['ticket', 'Tickets and bookings', '🎫'], ['other', 'Other documents', '📁']];

/* ---------- small helpers ---------- */
function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function uid(p) { var a = new Uint8Array(8); crypto.getRandomValues(a); return (p || '') + Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function today() { return iso(new Date()); }
function addDays(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function niceDate(s, withDay) {
  if (!validDate(s)) return '';
  var d = new Date(s + 'T12:00:00');
  return (withDay ? d.toLocaleDateString('en-GB', { weekday: 'long' }) + ' ' : '') + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}
function dateRange(t) {
  if (t.approx && t.when) return t.when;               // a memory known only roughly ("Summer 2019")
  if (!validDate(t.start)) return t.when || '';
  var a = new Date(t.start + 'T12:00:00'), b = validDate(t.end) ? new Date(t.end + 'T12:00:00') : a;
  if (+a === +b) return niceDate(t.start);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) return a.getDate() + '–' + b.getDate() + ' ' + MONTHS[a.getMonth()] + ' ' + a.getFullYear();
  if (a.getFullYear() === b.getFullYear()) return a.getDate() + ' ' + MONTHS[a.getMonth()] + ' – ' + b.getDate() + ' ' + MONTHS[b.getMonth()] + ' ' + a.getFullYear();
  return niceDate(t.start) + ' – ' + niceDate(t.end);
}
function nights(t) {
  if (t.kind === 'event' || t.approx || !validDate(t.start) || !validDate(t.end)) return '';
  var n = Math.round((new Date(t.end + 'T12:00:00') - new Date(t.start + 'T12:00:00')) / 864e5);
  return n > 0 ? n + (n === 1 ? ' night' : ' nights') : '';
}
function paras(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(function (b) {
    var lines = b.split('\n').map(function (x) { return x.replace(/[ \t]+/g, ' ').trim(); }).filter(Boolean);
    return lines.length ? '<p>' + lines.map(h).join('<br>') + '</p>' : '';
  }).join('');
}
function safeUrl(u) { u = String(u || '').trim(); return /^(https?:|mailto:|tel:)/i.test(u) ? u : ''; }
function toast(msg) {
  var t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 2600);
}

var ICONS = {
  plane: '<path d="M21 15.5l-8-4.5V5a1.5 1.5 0 0 0-3 0v6l-8 4.5V17l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-4.5l8 2.5z"/>',
  bed: '<path d="M3 18V7"/><path d="M3 14h18v4"/><path d="M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  car: '<path d="M5 16V12l2-5h10l2 5v4"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="19" r="1.5"/><circle cx="16.5" cy="19" r="1.5"/>',
  train: '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 10h12"/><path d="M8 21l2-4M16 21l-2-4"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16"/><circle cx="8" cy="15" r="1"/><circle cx="16" cy="15" r="1"/><path d="M7 18v2M17 18v2"/>',
  ship: '<path d="M3 17l1.5 3h15L21 17"/><path d="M5 17l1-6h12l1 6"/><path d="M12 4v7M9 7h6"/>',
  meal: '<path d="M7 3v8a2 2 0 0 0 2 2v8"/><path d="M5 3v6M9 3v6"/><path d="M17 3c-2 2-2 6 0 8v10"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  package: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 0-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/><path d="M9 7h6"/>'
};
function icon(name, cls) {
  var b = ICONS[name]; if (!b) return '';
  return '<svg class="' + (cls || 'ic') + '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + b + '</svg>';
}

/* ---------- storage: IndexedDB ---------- */
var DB = {
  db: null,
  open: function () {
    if (DB.db) return Promise.resolve(DB.db);
    return new Promise(function (ok, fail) {
      var r = indexedDB.open('wayshelf', 3);           // 2: the traveller's passport; 3: the guides
      r.onupgradeneeded = function () {
        var db = r.result;
        ['trips', 'photos', 'docs', 'passport', 'guides'].forEach(function (s) { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' }); });
      };
      r.onsuccess = function () {
        DB.db = r.result;
        // a newer Wayshelf in another tab needs the database: this one steps aside and reloads as the newer one
        DB.db.onversionchange = function () { DB.db.close(); DB.db = null; location.reload(); };
        ok(DB.db);
      };
      r.onerror = function () { fail(r.error); };
    });
  },
  run: function (store, mode, fn) {
    return DB.open().then(function (db) {
      return new Promise(function (ok, fail) {
        var tx = db.transaction(store, mode), st = tx.objectStore(store), out = fn(st);
        tx.oncomplete = function () { ok(out && 'result' in out ? out.result : out); };
        tx.onerror = function () { fail(tx.error); };
      });
    });
  },
  all: function (s) { return DB.run(s, 'readonly', function (st) { return st.getAll(); }); },
  get: function (s, id) { return DB.run(s, 'readonly', function (st) { return st.get(id); }); },
  put: function (s, v) { return DB.run(s, 'readwrite', function (st) { st.put(v); }); },
  del: function (s, id) { return DB.run(s, 'readwrite', function (st) { st.delete(id); }); }
};

var urls = {};
function photoUrl(id) {
  if (!id) return Promise.resolve('');
  if (urls[id]) return Promise.resolve(urls[id]);
  return DB.get('photos', id).then(function (p) { if (!p) return ''; urls[id] = URL.createObjectURL(p.blob); return urls[id]; });
}
/* pictures are drawn as data-photo / data-bg placeholders, then filled in from the phone's storage */
function fillPhotos(root) {
  $$('[data-photo]', root).forEach(function (el) {
    photoUrl(el.getAttribute('data-photo')).then(function (u) { if (u) el.src = u; else el.classList.add('missing'); });
  });
  $$('[data-bg]', root).forEach(function (el) {
    photoUrl(el.getAttribute('data-bg')).then(function (u) { if (u) el.style.backgroundImage = 'url(' + u + ')'; });
  });
  $$('audio[data-audio]', root).forEach(function (el) { photoUrl(el.getAttribute('data-audio')).then(function (u) { if (u) el.src = u; }); });
}

/* ---------- voice notes: recorded on the phone, kept with the book like its photos ---------- */
function voiceList(ids, delAct, attrs) {
  return (ids || []).map(function (v, k) {
    return '<div class="voice"><span>🎙</span><audio controls preload="metadata" data-audio="' + h(v) + '"></audio>' + (delAct ? '<button class="link danger" data-act="' + delAct + '" data-k="' + k + '"' + (attrs || '') + '>Remove</button>' : '') + '</div>';
  }).join('');
}
function recordVoice() {
  return new Promise(function (ok, fail) {
    if (!navigator.mediaDevices || !window.MediaRecorder) { fail(new Error('This phone cannot record here. Try Chrome or Safari.')); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var rec = new MediaRecorder(stream), parts = [], began = Date.now(), cancelled = false, s = $('#sheet');
      s.innerHTML = '<div class="sheet-in recording"><h3>🎙 Recording</h3><p class="rtime" id="rtime">0:00</p><p class="small">Up to 5 minutes. Speak close to the phone.</p>'
        + '<button class="btn" id="rstop" style="width:100%">Stop and keep it</button><button class="link" id="rcancel">Cancel</button></div>';
      s.hidden = false;
      var tick = setInterval(function () { var sec = Math.round((Date.now() - began) / 1000), el = $('#rtime'); if (el) el.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); if (sec >= 300) rec.stop(); }, 500);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) parts.push(e.data); };
      rec.onstop = function () {
        clearInterval(tick); stream.getTracks().forEach(function (tr) { tr.stop(); }); s.hidden = true;
        ok(cancelled || !parts.length ? null : new Blob(parts, { type: rec.mimeType || 'audio/webm' }));
      };
      $('#rstop').onclick = function () { rec.stop(); };
      $('#rcancel').onclick = function () { cancelled = true; rec.stop(); };
      rec.start(500);
    }, function () { fail(new Error("The microphone could not be used. Allow it for this website in your phone's settings.")); });
  }).then(function (blob) {
    if (!blob) return null;
    var id = uid('v'); return DB.put('photos', { id: id, blob: blob }).then(function () { return id; });
  });
}

/* a photo from the phone, made smaller (1600 px on the longer side) so hundreds fit */
function shrink(file, max) {
  max = max || 1600;
  function draw(img, w, hgt) {
    var k = Math.min(1, max / Math.max(w, hgt)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(hgt * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.82); });
  }
  if (window.createImageBitmap) {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (b) { return draw(b, b.width, b.height); }, function () { return viaImg(); });
  }
  return viaImg();
  function viaImg() {
    return new Promise(function (ok, fail) {
      var i = new Image(); i.onload = function () { ok(draw(i, i.naturalWidth, i.naturalHeight)); }; i.onerror = fail; i.src = URL.createObjectURL(file);
    });
  }
}
function savePhoto(file) {
  return shrink(file).then(function (blob) {
    var id = uid('p'); return DB.put('photos', { id: id, blob: blob }).then(function () { return id; });
  });
}
function pickFiles(accept, multiple) {
  return new Promise(function (ok) {
    var i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple;
    i.onchange = function () { ok(Array.prototype.slice.call(i.files || [])); };
    i.click();
  });
}
function pickPhotos(multiple) {
  return pickFiles('image/*', multiple).then(function (files) {
    if (!files.length) return [];
    toast(files.length > 1 ? 'Adding ' + files.length + ' photos…' : 'Adding the photo…');
    return files.reduce(function (p, f) { return p.then(function (ids) { return savePhoto(f).then(function (id) { return ids.concat(id); }, function () { return ids; }); }); }, Promise.resolve([]));
  });
}

/* ---------- trips ---------- */
function blankTrip(kind) {
  var t = { format: FORMAT, version: 1, id: uid('t'), kind: kind === 'memory' ? 'memory' : 'trip', planning: kind === 'planning',
    title: '', destination: '', start: '', end: '', when: '', travellers: '', introduction: '', cover: '', photos: [],
    days: [], diary: [], back: { text: '', photo: '' }, places: {}, source: { by: 'me' }, created: new Date().toISOString(), updated: new Date().toISOString() };
  if (/^event:/.test(kind)) makeEvent(t, kind.slice(6));
  return t;
}
/* a book becomes a life event: format 2, so an older Wayshelf asks to be updated rather than show it as a trip */
function makeEvent(t, type) {
  t.kind = 'event'; t.event = EVENT[type] ? type : 'other'; t.planning = false; t.version = 2;
  if (t.yearly == null) t.yearly = !!eventOf(t)[4].yearly;
  t.person = t.person || '';
  return t;
}
function stage(t) {
  if (isEvent(t)) return 'life';
  var now = today(), s = t.start || '', f = t.end || t.start || '';
  if (t.kind === 'memory') return 'memories';
  if (f && f < now) return 'memories';
  if (t.planning) return 'planning';
  if (s && s <= now) return 'away';
  if (!s) return 'planning';
  return 'coming';
}
function tripPhotos(t) {
  var ids = [t.cover, t.back && t.back.photo].concat(t.photos || [], t.myPhotos || []);
  (t.highlights || []).forEach(function (x) { ids.push(x.photo); });
  (t.days || []).forEach(function (d) { ids.push(d.photo); (d.items || []).forEach(function (it) { ids.push(it.photo); }); });
  (t.diary || []).forEach(function (en) { ids = ids.concat(en.photos || [], en.voice || []); });     // voice notes are kept beside the photos
  return ids.filter(function (x, i, a) { return x && a.indexOf(x) === i; });
}
function coverOf(t) {
  if (t.cover) return t.cover;
  var all = tripPhotos(t); return all[0] || '';
}
function saveTrip(t) {
  t.updated = new Date().toISOString();
  return DB.put('trips', t).then(function () { askToKeep(); });
}
function sortBooks(list, key) {
  return list.sort(function (a, b) {
    var x = a.start || '', y = b.start || '';
    if (key === 'memories' || key === 'life') return (y || '0').localeCompare(x || '0');        // newest first
    return (x || '9').localeCompare(y || '9');
  });
}
/* the phone may tidy away a website's storage when space runs low; once asked, it keeps it */
function askToKeep() {
  if (askToKeep.done || !navigator.storage || !navigator.storage.persist) return;
  askToKeep.done = true; navigator.storage.persist().catch(function () {});
}

/* ---------- weather and local time (Open-Meteo, no key) ---------- */
var WX_CODES = { 0: ['☀️', 'Clear'], 1: ['🌤️', 'Mainly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Cloudy'], 45: ['🌫️', 'Fog'], 48: ['🌫️', 'Fog'],
  51: ['🌦️', 'Drizzle'], 53: ['🌦️', 'Drizzle'], 55: ['🌧️', 'Drizzle'], 61: ['🌦️', 'Light rain'], 63: ['🌧️', 'Rain'], 65: ['🌧️', 'Heavy rain'],
  71: ['🌨️', 'Light snow'], 73: ['🌨️', 'Snow'], 75: ['❄️', 'Heavy snow'], 80: ['🌦️', 'Showers'], 81: ['🌧️', 'Showers'], 82: ['⛈️', 'Heavy showers'],
  95: ['⛈️', 'Thunderstorms'], 96: ['⛈️', 'Thunderstorms'], 99: ['⛈️', 'Thunderstorms'] };
/* ---------- where each day is: worked out from the whole trip, never from a name alone ----------
   From the trip's countries (its destination, "Place, Country" days),
   a place written with its country settling the same name without one, a search within the trip's countries, the
   namesake nearest the day before, and no place at all rather than a namesake far away. A trip from Tailorway arrives
   with its places already worked out (each day's `geo`). */
var PLACES_VERSION = 4;          // raised when places are worked out better: phones then look them up again
var FAR_KM = 3000;               // a mid-trip day this far from the day before, outside the trip's countries, is a namesake
var NOT_PLACE = /^(?:unesco|world heritage|heritage site|unesco world heritage(?: site)?|national park|free day|at leisure|rest day)\b/i;
function endOf(s) {              // where a travel day ends: the last part of "A - B", "A to B", "A -> B" that is a place
  var parts = String(s || '').replace(/\([^)]*\)/g, ' ').split(/\s+(?:-|–|—|to|->|→|\/|>)\s+|\s*(?:->|→)\s*/i)
    .map(function (p) { return p.replace(/^[\s,.\-]+|[\s,.\-]+$/g, '').replace(/\s+/g, ' '); });
  for (var i = parts.length - 1; i >= 0; i--) if (parts[i] && !NOT_PLACE.test(parts[i])) return parts[i];   // "Valletta – UNESCO": Valletta
  return '';
}
function placeOf(t, d) {         // a day with no place of its own but a route in its title ends at the title's last stop
  if (!d) return '';
  return endOf(d.location) || (/->|→/.test(d.title || '') ? endOf(d.title) : '');
}
/* the route, stop by stop, as the itinerary tells it: each day's "A -> B -> C" title, its flights and ferries
   ("Belize City to Toronto"), a travel title in words ("Land LHR, flight home to Seville") and its place ("Seville - Madrid") */
var TRAVEL_ITEM = /^(flight|ferry|rail|coach|cruise)$/i;
var TRAVEL_WORD = /\b(fly|flight|flights|flying|depart|departs|departing|land|lands|landing|arrive|arrives|arriving|journey|transfer|ferry|drive|train|return|returning|home)\b/i;
var STRIP = /^(?:by|via|take|taking|catch|board|our|your|flight|flights|fly|flying|depart|departs|departing|departure|leave|leaving|land|lands|landing|arrive|arrives|arriving|arrival|journey|drive|transfer|ferry|boat|train|bus|coach|cruise|return|returning|back|home|onward|overnight|trip|from|to|at|in|on)(?:\s+|$)/i;
var AIRPORTS = { LHR: 'London', LGW: 'London', STN: 'London', LTN: 'London', LCY: 'London', MAN: 'Manchester', BHX: 'Birmingham', EDI: 'Edinburgh',
  GLA: 'Glasgow', BRS: 'Bristol', NCL: 'Newcastle', DUB: 'Dublin', AGP: 'Malaga', MAD: 'Madrid', BCN: 'Barcelona', ALC: 'Alicante', PMI: 'Palma',
  LIS: 'Lisbon', OPO: 'Porto', FAO: 'Faro', CDG: 'Paris', ORY: 'Paris', AMS: 'Amsterdam', FRA: 'Frankfurt', MUC: 'Munich', FCO: 'Rome', ZRH: 'Zurich',
  IST: 'Istanbul', DXB: 'Dubai', DOH: 'Doha', AUH: 'Abu Dhabi', JFK: 'New York', EWR: 'Newark', BOS: 'Boston', MIA: 'Miami', ATL: 'Atlanta',
  LAX: 'Los Angeles', SFO: 'San Francisco', ORD: 'Chicago', DFW: 'Dallas', IAH: 'Houston', YYZ: 'Toronto', YUL: 'Montreal', YVR: 'Vancouver',
  MEX: 'Mexico City', CUN: 'Cancun', PTY: 'Panama City', SJO: 'San Jose, Costa Rica', GUA: 'Guatemala City', BZE: 'Belize City', BOG: 'Bogota',
  LIM: 'Lima', GRU: 'Sao Paulo', EZE: 'Buenos Aires', SCL: 'Santiago', SIN: 'Singapore', BKK: 'Bangkok', HKG: 'Hong Kong', NRT: 'Tokyo', HND: 'Tokyo',
  DEL: 'Delhi', BOM: 'Mumbai', SYD: 'Sydney', MEL: 'Melbourne', AKL: 'Auckland', JNB: 'Johannesburg', CPT: 'Cape Town', NBO: 'Nairobi', CAI: 'Cairo' };
var COUNTRY_WORDS = { uk: 'united kingdom', 'great britain': 'united kingdom', britain: 'united kingdom', england: 'united kingdom', scotland: 'united kingdom',
  wales: 'united kingdom', usa: 'united states', us: 'united states', america: 'united states', holland: 'netherlands' };
function countryName(s) {       // "the UK", "Belize", "Costa Rica": a country, not a stop
  var x = String(s || '').trim().toLowerCase().replace(/^the\s+/, '');
  return regionCodes()[x] ? x : COUNTRY_WORDS[x] || '';
}
function stopKey(n) { return String(n).split(',')[0].trim().toLowerCase(); }
function cleanStop(s, prose) {
  s = String(s || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,.\-]+|[\s,.\-]+$/g, '');
  if (prose) s = s.replace(/^(?:the|a|an|then|and)\s+/i, '');
  var was; do { was = s; s = s.replace(STRIP, ''); } while (s !== was);
  if (/^[A-Z]{3}$/.test(s)) return AIRPORTS[s] || '';                                  // LHR: London
  var tail = /^(.*\b(?:tour|tours|ruins|visit|excursion|day|cruise)\b.*?)\s(?:in|at|of|to)\s+(\S.*)$/i.exec(s);
  if (tail && /^[A-ZÀ-Þ]/.test(tail[2])) s = tail[2];                                 // "Guided Sunset Tour in Yaxhá": Yaxhá
  s = s.replace(/(?:\s+(?:tour|tours|trip|excursion|experience|adventure|visit))+$/i, '');   // "Caracol Maya Ruins Tour": the ruins, not a tour company
  if (NOT_PLACE.test(s)) return '';                                                    // words, not a place
  if (countryName(s)) return '';
  if (s.indexOf(',') < 0) {                                                            // "Flores Guatemala": Flores, Guatemala
    var w = s.split(' ');
    for (var k = 1; k <= 3 && k < w.length; k++) if (countryName(w.slice(-k).join(' '))) { s = w.slice(0, -k).join(' ') + ', ' + w.slice(-k).join(' '); break; }
  }
  if (prose && (!/^[A-ZÀ-Þ]/.test(s) || s.split(' ').length > 4)) return '';         // words, not a place
  return s.length > 2 && /[a-z]/i.test(s) ? s : '';
}
function legsOf(s, prose) {
  var parts = String(s || '').replace(/\([^)]*\)/g, ' ').split(/\s+(?:-|–|—|to|->|→|\/|>)\s+|\s*(?:->|→)\s*/i);
  if (prose) parts = [].concat.apply([], parts.map(function (p) {
    var o = []; p.split(/\s*,\s*/).forEach(function (x) { if (o.length && countryName(x)) o[o.length - 1] += ', ' + x; else o.push(x); }); return o;
  }));
  return parts.map(function (p) { return cleanStop(p, prose); }).filter(Boolean);
}
function travelTitle(s) { return TRAVEL_WORD.test(s || '') && /\bto\b/i.test(s || '') && !/->|→/.test(s || ''); }
function dayStops(d) {           // one day's stops in order, the title's route, flights and place merged
  var seqs = [], flown = [];
  if (/->|→/.test(d.title || '')) seqs.push(legsOf(d.title));
  else if (travelTitle(d.title)) { var a = legsOf(d.title, true); seqs.push(a); flown = flown.concat(a); }
  (d.items || []).forEach(function (it) {
    if (TRAVEL_ITEM.test(it.type || '') && /\bto\b|->|→/i.test(it.title || '')) { var b = legsOf(it.title, true); seqs.push(b); flown = flown.concat(b); }
  });
  if (d.location) seqs.push(legsOf(d.location));
  var out = [];
  var at = function (n) { for (var i = 0; i < out.length; i++) if (stopKey(out[i]) === stopKey(n)) return i; return -1; };
  seqs.forEach(function (sq) {
    sq.forEach(function (n, i) {
      var j = at(n);
      if (j >= 0) { if (n.indexOf(',') > 0 && out[j].indexOf(',') < 0) out[j] = n; return; }   // "Flores, Guatemala" says more than "Flores"
      var before = -1; for (var k = i + 1; k < sq.length && before < 0; k++) before = at(sq[k]);
      if (before >= 0) out.splice(before, 0, n); else out.push(n);
    });
  });
  return { stops: out, flown: flown };
}
function routeOf(t) {            // the whole route; travel stops (flights, first and last day) may be outside the trip's countries
  var stops = [], travel = {}, ends = {}, days = t.days || [];
  days.forEach(function (d, i) {
    var ds = dayStops(d), end = placeOf(t, d);
    if (end && ds.stops.map(stopKey).indexOf(stopKey(end)) < 0) ds.stops.push(end);
    if (end) ends[end] = 1;
    ds.flown.forEach(function (n) { travel[n] = 1; });
    ds.stops.forEach(function (n) {
      if (i === 0 || i === days.length - 1) travel[n] = 1;
      var last = stops[stops.length - 1];
      if (last && stopKey(last) === stopKey(n)) { if (n.indexOf(',') > 0 && last.indexOf(',') < 0) stops[stops.length - 1] = n; }
      else stops.push(n);
    });
  });
  return { stops: stops, travel: travel, ends: ends };
}
/* the map's route with flights airport to airport, the surest part of it (a flight's `legs`, from Tailorway): each day's
   own stops (worked out as above) around the flights leaving that day; a stop beside one of the day's airports is that
   airport. Points: {lat, lon, n, mode, flew}: how that point was reached, 'air' (flew), 'ship', 'train' or 'land' (by
   car or coach, unless the itinerary says otherwise). */
function modeTo(d, n) {          // how a day's stop is reached: a ferry or cruise to it, a train to it, else by road
  var key = stopKey(n), esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var said = function (words) { return new RegExp('\\b(?:' + words + ')\\b[^>→]*' + esc, 'i').test(d.title || ''); };
  var item = function (types) {    // a flight or ferry *to* the place ("Belize City to Toronto" flies to Toronto, not to Belize City)
    return (d.items || []).some(function (it) {
      if (!types.test(it.type || '')) return false;
      var parts = String(it.title || '').toLowerCase().split(/\s+(?:to|-|–|—)\s+|\s*(?:->|→)\s*/);
      for (var k = 1; k < parts.length; k++) if (parts[k].indexOf(key) >= 0) return true;
      return false;
    });
  };
  if (item(/^flight$/i) || said('fly|flies|flight|flights|flying')) return 'air';     // "Panama to San Jose" as a flight; "flight home to Seville"
  if (item(/^(ferry|cruise)$/i) || said('ferry|boat|cruise|sail|sailing|catamaran|launch')) return 'ship';
  if (item(/^rail$/i) || said('train|rail')) return 'train';
  return 'land';
}
function mapRoute(t) {
  var placed = function (a) { return a && typeof a.lat === 'number' && typeof a.lon === 'number'; };
  var by = {}, days = t.days || [];
  days.forEach(function (d) {
    (d.items || []).forEach(function (it) {
      (it.legs || []).forEach(function (l) {
        if (!placed(l.from) || !placed(l.to)) return;
        var k = l.date || d.date || '?' + days.indexOf(d); (by[k] = by[k] || []).push(l);
      });
    });
  });
  var pts = [];
  var add = function (g, n, mode) {
    var last = pts[pts.length - 1];
    // the same spot: an airport and its town (within 35 km) are the airport; other places only when next to each
    // other (a port and an island 33 km out to sea are two places, joined by a ferry)
    if (last && km(last, g) < (g.air || last.air ? 35 : 3)) {
      if (mode === 'air' || g.air) { last.lat = g.lat; last.lon = g.lon; last.n = n; last.air = true; if (mode === 'air') { last.mode = 'air'; last.flew = true; } }
      return;
    }
    if (last && mode === 'land' && km(last, g) > 700) mode = 'air';        // nobody drives that far in a day on a trip
    var before = pts[pts.length - 2];       // leaving an island the way you came: back by boat towards where the boat left from
    if (last && mode === 'land' && last.mode === 'ship' && before && km(before, g) < 60) mode = 'ship';
    pts.push({ lat: g.lat, lon: g.lon, n: n, mode: mode, flew: mode === 'air', air: !!g.air });
  };
  days.forEach(function (d, i) {
    var legs = by[d.date || '?' + i] || [];
    var ds = dayStops(d).stops, end = placeOf(t, d);
    if (end && ds.map(stopKey).indexOf(stopKey(end)) < 0) ds.push(end);
    var ground = ds.map(function (n) { return { n: n, g: t.places && t.places[n] }; }).filter(function (s) { return s.g; });
    var go = function (s) { add(s.g, s.g.n || s.n, modeTo(d, s.n)); };
    if (!legs.length) { ground.forEach(go); return; }
    var ports = [].concat.apply([], legs.map(function (l) { return [l.from, l.to]; }));
    var atPort = function (s) { return ports.some(function (a) { return km(a, s.g) < 35; }); };
    var first = -1; ground.forEach(function (s, k) { if (first < 0 && atPort(s)) first = k; });
    ground.forEach(function (s, k) { if (first >= 0 && k < first && !atPort(s)) go(s); });          // before the airport
    legs.forEach(function (l) { add({ lat: l.from.lat, lon: l.from.lon, air: true }, l.from.name, 'land'); add({ lat: l.to.lat, lon: l.to.lon, air: true }, l.to.name, 'air'); });
    ground.forEach(function (s, k) { if ((first < 0 || k > first) && !atPort(s)) go(s); });        // after landing
  });
  return pts;
}
/* every place a trip names, in route order, then up to 30 from its diary; the destination only when it is one place */
function tripPlaces(t) {
  var r = routeOf(t);
  var names = r.stops.concat(Object.keys(r.ends))           // each day's own place by its own name too, for the weather
    .concat((t.diary || []).map(function (en) { return en.place; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 30))
    .filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  return names.length ? names : (t.destination && !/,|&/.test(t.destination) ? [t.destination] : []);
}
var REGION = null;
function regionCodes() {         // a country's name (lower case) -> its two-letter code, from the browser's own list
  if (REGION) return REGION;
  REGION = {};
  try {
    var dn = new Intl.DisplayNames(['en'], { type: 'region' });
    for (var a = 65; a <= 90; a++) for (var b = 65; b <= 90; b++) { var c = String.fromCharCode(a, b), n = dn.of(c); if (n && n !== c) REGION[n.toLowerCase()] = c; }
  } catch (e) {}
  return REGION;
}
function tripCountries(t) {      // "Panama, Costa Rica, Guatemala & Belize" and the endings of "Place, Country" days
  var out = [];
  function add(x) { x = String(x || '').trim().toLowerCase(); if (x && out.indexOf(x) < 0) out.push(x); }
  String(t.destination || '').split(/,|&|\band\b|\/|•|\+/i).forEach(add);
  tripPlaces(t).forEach(function (p) { var a = String(p).split(','); if (a.length > 1) add(a[a.length - 1]); });
  return out;
}
var placeSearches = {};
function searchPlace(name, code) {
  var key = name.toLowerCase() + '|' + (code || '');
  if (!placeSearches[key]) {
    placeSearches[key] = fetch('https://geocoding-api.open-meteo.com/v1/search?count=20&language=en&format=json&name=' + encodeURIComponent(name) + (code ? '&countryCode=' + code : ''))
      .then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
        return ((j && j.results) || []).map(function (x) {
          return { lat: x.latitude, lon: x.longitude, tz: x.timezone || 'UTC', country: (x.country || '').toLowerCase(), admin1: (x.admin1 || '').toLowerCase(), code: (x.country_code || '').toUpperCase(), pop: x.population || 0, name: x.name || '' };
        });
      }).catch(function () { delete placeSearches[key]; return []; });
  }
  return placeSearches[key];
}
/* OpenStreetMap's own search (Photon), for what the first search does not know: islands, ruins, lakes, ports (Caye Caulker,
   Xunantunich, Lago de Atitlán). One question at a time, as the service asks; it gives no time zone, so a place found here
   takes the time zone of the nearest place on the route */
var osmQueue = Promise.resolve();
function searchOSM(name) {
  var key = 'osm|' + name.toLowerCase();
  if (!placeSearches[key]) {
    var ask = function (again) {
      var stop = typeof AbortController === 'function' ? new AbortController() : null;
      if (stop) setTimeout(function () { stop.abort(); }, 8000);          // never left waiting on it
      return fetch('https://photon.komoot.io/api/?limit=10&q=' + encodeURIComponent(name.replace(/,/g, ' ')), stop ? { signal: stop.signal } : {}).then(function (r) {
        if ((r.status === 503 || r.status === 429) && again) return new Promise(function (ok) { setTimeout(ok, 3000); }).then(function () { return ask(again - 1); });
        return r.ok ? r.json() : {};
      });
    };
    // Nominatim (OpenStreetMap's own search) when Photon is busy or down; null when neither answered, so the place is
    // asked about again another time rather than remembered as nowhere
    var nominatim = function () {
      var stop = typeof AbortController === 'function' ? new AbortController() : null;
      if (stop) setTimeout(function () { stop.abort(); }, 8000);
      return fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&q=' + encodeURIComponent(name.replace(/,/g, ' ')),
        stop ? { signal: stop.signal } : {}).then(function (r) { if (!r.ok) throw new Error('nominatim ' + r.status); return r.json(); }).then(function (l) {
        return (l || []).map(function (x) {
          var a = x.address || {};
          return { lat: +x.lat, lon: +x.lon, tz: '', country: (a.country || '').toLowerCase(), admin1: (a.state || '').toLowerCase(), code: (a.country_code || '').toUpperCase(), pop: 0, name: x.name || '', osm: true };
        });
      });
    };
    var p = osmQueue.then(function () { return ask(2); }).then(function (j) {
      if (!j || !j.features) throw new Error('photon');
      return j.features.map(function (f) {
        var q = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [0, 0];
        return { lat: c[1], lon: c[0], tz: '', country: (q.country || '').toLowerCase(), admin1: (q.state || '').toLowerCase(), code: (q.countrycode || '').toUpperCase(), pop: 0, name: q.name || '', osm: true };
      });
    }).catch(function () { return nominatim(); }).catch(function () { delete placeSearches[key]; return null; });
    osmQueue = p.then(function () { return new Promise(function (ok) { setTimeout(ok, 1000); }); });
    placeSearches[key] = p;
  }
  return placeSearches[key];
}
function typos(a, b) {           // how many letters apart two names are (Torronto, Toronto: 1)
  a = a.toLowerCase(); b = b.toLowerCase();
  var row = []; for (var j = 0; j <= b.length; j++) row[j] = j;
  for (var i = 1; i <= a.length; i++) {
    var prev = row[0]; row[0] = i;
    for (j = 1; j <= b.length; j++) { var t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return row[b.length];
}
function km(a, b) {
  var r = Math.PI / 180, la1 = a.lat * r, la2 = b.lat * r, h = Math.pow(Math.sin((la2 - la1) / 2), 2) + Math.cos(la1) * Math.cos(la2) * Math.pow(Math.sin((b.lon - a.lon) * r / 2), 2);
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function resolvePlaces(t) {
  var seq = tripPlaces(t);       // all of them, in order: each is judged against the day before
  var countries = tripCountries(t), codes = countries.map(function (c) { return regionCodes()[c]; }).filter(Boolean);
  var matches = function (c, want) { return c.country === want || c.admin1 === want || c.code.toLowerCase() === want || regionCodes()[want] === c.code; };
  var inTrip = function (c) { return countries.some(function (w) { return matches(c, w); }); };
  var dayNames = (t.days || []).map(function (d) { return placeOf(t, d); }).filter(Boolean);
  var lastDay = dayNames.length ? seq.indexOf(dayNames[dayNames.length - 1]) : -1;      // where the last day ends (usually home)
  var found = {}, unasked = {};     // unasked: OpenStreetMap could not be reached about it
  return Promise.all(seq.map(function (n) {
    return searchPlace(n).then(function (cs) { return cs.length || n.indexOf(',') < 0 ? cs : searchPlace(n.split(',')[0].trim()); }).then(function (cs) { found[n] = cs; });
  })).then(function () {         // what the first search does not know, from OpenStreetMap, within the trip's countries
    // only the route's own stops (not diary places), the day's own places first, and a few at most: it is slow
    var route = routeOf(t);
    var ask = route.stops.filter(function (n, i, a) { return a.indexOf(n) === i && !found[n].some(inTrip) && !(route.travel[n] && found[n].length); });
    ask = ask.filter(function (n) { return route.ends[n]; }).concat(ask.filter(function (n) { return !route.ends[n]; })).slice(0, 12);
    return Promise.all(ask.map(function (n) {
      return searchOSM(n).then(function (cs) { if (!cs) unasked[n] = 1; found[n] = (cs || []).filter(inTrip).concat(found[n]); });
    }));
  }).then(function () {
    var route = routeOf(t);
    var settled = {};            // "Antigua, Guatemala" settles plain "Antigua"
    seq.forEach(function (n) {
      if (n.indexOf(',') < 0) return;
      var want = n.split(',').pop().trim().toLowerCase(), hit = found[n].filter(function (c) { return matches(c, want); })[0];
      if (hit) settled[n.split(',')[0].trim().toLowerCase()] = hit;
    });
    // anchors: places the trip itself settles ("Monteverde, Costa Rica"; "Antigua" once "Antigua, Guatemala" is known)
    var anchor = seq.map(function (n) {
      if (n.indexOf(',') < 0) return settled[n.toLowerCase()] || null;
      var want = n.split(',').pop().trim().toLowerCase();
      return (found[n] || []).filter(function (c) { return matches(c, want); })[0] || null;
    });
    var nextAnchor = function (k) { for (var j = k + 1; j < seq.length; j++) if (anchor[j]) return anchor[j]; return null; };
    var biggestOf = function (list) { return list.reduce(function (b, c) { return !b || c.pop > b.pop ? c : b; }, null); };
    // a namesake is judged by how near it is to the days either side, and by its size: a capital beats a hamlet
    var score = function (c, prev, next) {
      var d = [prev, next].filter(Boolean).map(function (o) { return km(c, o); });
      return (d.length ? Math.min.apply(null, d) : 0) - 150 * Math.log10(c.pop + 1);
    };
    var out = {}, prev = null;
    return seq.reduce(function (p, n, k) {
      return p.then(function () {
        var keep = function (b) { if (!(n in out)) out[n] = b ? { lat: b.lat, lon: b.lon, tz: b.tz, cc: b.code || '', n: n.split(',')[0].trim() } : null; if (b) prev = b; };
        if (anchor[k]) return keep(anchor[k]);
        var cs = found[n] || [], want = n.indexOf(',') >= 0 ? n.split(',').pop().trim().toLowerCase() : '', next = nextAnchor(k);
        var pool = cs.filter(function (c) { return want ? matches(c, want) : inTrip(c); });
        var edge = k === 0 || k === lastDay || !!route.travel[n], outside = biggestOf(cs.filter(function (c) { return pool.indexOf(c) < 0; }));
        var biggest = Math.max.apply(null, [0].concat(pool.map(function (c) { return c.pop; })));
        if (edge && !want && outside && outside.pop > 20 * biggest + 50000) return keep(outside);   // home or a stopover: Málaga, Spain
        var near = pool.length && (prev || next) ? Math.min.apply(null, pool.map(function (c) { return Math.min(prev ? km(c, prev) : 1e9, next ? km(c, next) : 1e9); })) : 0;
        var more = (!pool.length || near > 500) && codes.length    // not found in the trip's countries, or only far away: look in each of them
          ? Promise.all(codes.map(function (code) { return searchPlace(n.split(',')[0].trim(), code); })).then(function (l) { return pool.concat.apply(pool, l); })
          : Promise.resolve(pool);
        return more.then(function (pl) {
          var best = null;
          if (pl.length) best = pl.slice().sort(function (a, b) { return score(a, prev, next) - score(b, prev, next); })[0];
          // (a place written with its country is never put in another one: "Saint Julian's, Malta" is in Malta or nowhere)
          else if (cs.length && !want && (edge || !countries.length || !prev || km(cs[0], prev) < FAR_KM)) best = edge ? biggestOf(cs) : cs[0];
          // a stop on the way (a ruin, a lake, a port) is near the route, or it is not the place meant
          if (best && !edge && !route.ends[n] && (prev || next) && Math.min(prev ? km(best, prev) : 1e9, next ? km(best, next) : 1e9) > 400) best = null;
          keep(best);                                         // else: a namesake far away; no pin is better than a wrong one
        });
      });
    }, Promise.resolve()).then(function () {
      seq.forEach(function (n) {     // a name spelt two ways in one trip (Torronto, Caye Cualker) is the one that was found
        if (out[n] || n.length < 5) return;
        var twin = seq.filter(function (m) { return out[m] && m !== n && typos(stopKey(m), stopKey(n)) <= 2; })[0];
        if (twin) out[n] = { lat: out[twin].lat, lon: out[twin].lon, tz: out[twin].tz, n: out[twin].n };
      });
      var timed = seq.map(function (n) { return out[n]; }).filter(function (g) { return g && g.tz; });
      seq.forEach(function (n) {     // a place from OpenStreetMap: the time zone of the nearest place in its country
        var g = out[n]; if (!g || g.tz) return;
        var same = timed.filter(function (o) { return !g.cc || ccOf(o) === g.cc; });
        var near = (same.length ? same : timed).slice().sort(function (a, b) { return km(a, g) - km(b, g); })[0];
        var own = !same.length && g.cc ? Object.keys(TZ_CC).filter(function (z) { return TZ_CC[z] === g.cc; }) : [];
        g.tz = own.length ? (own.filter(function (z) { return /^Europe|^America|^Asia|^Africa|^Australia/.test(z); })[0] || own[0]) : near ? near.tz : 'UTC';
      });
      Object.keys(unasked).forEach(function (n) { if (!out[n]) delete out[n]; });   // no answer: asked again next time
      return out;
    });
  });
}
/* a trip's places are worked out once (again when the method improves) and kept with the trip */
function ensurePlaces(t) {
  var changed = false;
  if (t.placesV !== PLACES_VERSION) { t.places = {}; t.placesV = PLACES_VERSION; changed = true; }
  t.places = t.places || {};
  (t.days || []).forEach(function (d) {               // places an adviser's software already worked out
    var n = placeOf(t, d);
    if (d.geo && n && !(t.places[n] && t.places[n].lat === d.geo.lat)) { t.places[n] = { lat: d.geo.lat, lon: d.geo.lon, tz: d.geo.tz || 'UTC', n: d.geo.n || n }; changed = true; }
  });
  var missing = tripPlaces(t).filter(function (n) { return !(n in t.places); });
  if (!missing.length || !navigator.onLine) return changed ? DB.put('trips', t).then(function () { return true; }) : Promise.resolve(false);
  return resolvePlaces(t).then(function (got) {
    missing.forEach(function (n) { if (n in got) t.places[n] = got[n] || null; });     // not in got: asked again next time
    return DB.put('trips', t).then(function () { return true; });
  });
}
function wxDays(t) {
  var out = [], last = '';
  (t.days || []).forEach(function (d) {
    var n = placeOf(t, d) || last, p = t.places && t.places[n];          // a day with no place of its own: still where the last one ended
    if (n) last = n;
    if (p && validDate(d.date)) out.push({ d: d.date, n: p.n || n, lat: p.lat, lon: p.lon, tz: p.tz });
  });
  if (!out.length && t.places && t.places[t.destination] && validDate(t.start)) {
    var q = t.places[t.destination];
    out.push({ d: t.start, n: q.n, lat: q.lat, lon: q.lon, tz: q.tz }, { d: t.end || t.start, n: q.n, lat: q.lat, lon: q.lon, tz: q.tz });
  }
  return out;
}
function clock(tz) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date()); } catch (e) { return ''; } }
function tzDiff(tz) {
  try {
    var now = new Date(), there = new Date(now.toLocaleString('en-US', { timeZone: tz })), here = new Date(now.toLocaleString('en-US'));
    var k = Math.round((there - here) / 1800000) / 2;
    return k ? Math.abs(k) + ' h ' + (k > 0 ? 'ahead of' : 'behind') + ' your phone' : 'same time as your phone';
  } catch (e) { return ''; }
}
function drawWeather(box, t) {
  var days = wxDays(t), now = today();
  if (!days.length || now < days[0].d || now > days[days.length - 1].d) return;
  var i = 0; days.forEach(function (d, k) { if (d.d <= now) i = k; });
  var here = days[i], next = null;
  for (var m = i + 1; m < days.length; m++) if (days[m].n !== here.n) { next = days[m]; break; }
  var spots = [here].concat(next ? [next] : []);
  var key = 'ws-wx-' + spots.map(function (s) { return s.lat + ',' + s.lon; }).join('|') + '-' + now;
  function card(s, label, w, isNext) {
    var line = '';
    if (w && !isNext && w.current) {
      var c = WX_CODES[w.current.weather_code] || ['🌡️', ''];
      line = '<span class="wxw"><span class="wxi">' + c[0] + '</span><span><b>' + Math.round(w.current.temperature_2m) + '°C</b> ' + h(c[1]) + '</span></span>';
    } else if (w && w.daily) {
      var k = w.daily.time.indexOf(s.d); if (k < 0 && !isNext) k = 0;
      if (k >= 0) {
        var c2 = WX_CODES[w.daily.weather_code[k]] || ['🌡️', ''];
        line = '<span class="wxw"><span class="wxi">' + c2[0] + '</span><span><b>' + Math.round(w.daily.temperature_2m_max[k]) + '° / ' + Math.round(w.daily.temperature_2m_min[k]) + '°</b> ' + h(c2[1]) + '</span></span>';
      }
    }
    return '<div class="wxc' + (isNext ? ' next' : '') + '"><div class="wxl">' + label + '</div><div class="wxn">' + h(s.n) + '</div><div class="wxr"><span class="wxt" data-tz="' + h(s.tz) + '">' + clock(s.tz) + '</span>' + line + '</div>'
      + '<div class="wxs">' + (isNext ? h(niceDate(s.d)) + (line ? ' · forecast for the day you arrive' : '') : h(tzDiff(s.tz))) + '</div></div>';
  }
  function draw(wx, when) {
    box.innerHTML = card(here, 'Where you are', wx && wx[0], false) + (next ? card(next, 'Next stop', wx && wx[1], true) : '')
      + (when ? '<div class="wxs">Weather from Open-Meteo · ' + h(when) + '</div>' : '');
    box.hidden = false;
  }
  var saved = null; try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  draw(saved && saved.wx, saved && 'saved ' + saved.at);
  fetch('https://api.open-meteo.com/v1/forecast?latitude=' + spots.map(function (s) { return s.lat; }).join(',') + '&longitude=' + spots.map(function (s) { return s.lon; }).join(',')
    + '&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=16')
    .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return; var wx = Array.isArray(j) ? j : [j], at = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      try { localStorage.setItem(key, JSON.stringify({ wx: wx, at: at })); } catch (e) {}
      if (document.body.contains(box)) draw(wx, 'updated ' + at);
    }).catch(function () {});
}
setInterval(function () { $$('.wxt[data-tz]').forEach(function (el) { el.textContent = clock(el.getAttribute('data-tz')); }); }, 20000);

/* ---------- on the road: what's next on the trip, and the news where you are ----------
   What's next: from the trip under way, the next thing in the itinerary by the clock where the day is (a time read from
   an item's "when", such as "Departs 10:40" or "7.30pm"), and where you sleep tonight (the day's hotel, or the last one
   booked in the same place). Nothing is asked of anyone for it.
   Local news, only when tapped: the weather to watch for the next three days (Open-Meteo), the UK government's travel
   advice for the country (GOV.UK, which answers the phone directly) and the news of the last few days that could
   change plans (storms, strikes, protests, airports, roads), from Google News through news.php on the website, as news
   sites do not answer a phone. Only the place's and country's names are sent, and its position to Open-Meteo. */
function itemMinutes(it) {         // the time of day an item says it happens, in minutes, or null
  var s = String(it.when || it.title || ''), m = s.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm)?\b/i), hr, mn, ap;
  if (m) { hr = +m[1]; mn = +m[2]; ap = m[3]; }
  else { m = s.match(/\b(1[0-2]|0?[1-9])\s*(am|pm)\b/i); if (!m) return null; hr = +m[1]; mn = 0; ap = m[2]; }
  ap = String(ap || '').toLowerCase();
  if (ap === 'pm' && hr < 12) hr += 12; if (ap === 'am' && hr === 12) hr = 0;
  return hr * 60 + mn;
}
function nowIn(tz) {               // the date and the minute of the day where the trip is
  try {
    var p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { d: p.year + '-' + p.month + '-' + p.day, m: +p.hour * 60 + +p.minute };
  } catch (e) { var n = new Date(); return { d: today(), m: n.getHours() * 60 + n.getMinutes() }; }
}
function isStay(it) { return /^(hotel|accommodation)$/i.test(String(it.type || '')); }
function dayGeo(t, d) { var n = d && placeOf(t, d); return n && t.places && t.places[n] ? t.places[n] : null; }
/* the trip's next steps: [{label, it, d}], the next thing first, then tonight's stay */
function whatsNext(t) {
  var days = (t.days || []).filter(function (d) { return validDate(d.date); });
  if (!days.length) return [];
  var first = days.filter(function (d) { return d.date <= today(); }).pop() || days[0], g = dayGeo(t, first), now = nowIn(g && g.tz);
  var di = -1; days.forEach(function (d, i) { if (d.date <= now.d) di = i; });
  var dToday = di >= 0 && days[di].date === now.d ? days[di] : null, out = [];
  if (dToday) {
    var items = (dToday.items || []).filter(function (it) { return it.title || it.type; });
    var timed = items.filter(function (it) { var m = itemMinutes(it); return m !== null && m >= now.m - 10 && !isStay(it); })
      .sort(function (a, b) { return itemMinutes(a) - itemMinutes(b); });
    var loose = items.filter(function (it) { return itemMinutes(it) === null && !isStay(it); });
    if (timed.length) out.push({ label: 'Next', it: timed[0], d: dToday });
    else if (loose.length && now.m < 17 * 60) out.push({ label: 'Today', it: loose[0], d: dToday });
  }
  // where you sleep tonight: today's hotel, or the last one booked in the place you are in now
  if (dToday && dToday.date !== days[days.length - 1].date) {
    var here = placeOf(t, dToday), stay = null;
    for (var k = di; k >= 0 && !stay; k--) {
      var s = (days[k].items || []).filter(isStay)[0];
      if (s && (k === di || placeOf(t, days[k]) === here)) stay = { it: s, d: days[k] };
      if (k < di && placeOf(t, days[k]) !== here) break;
    }
    if (stay) out.push({ label: 'Tonight', it: stay.it, d: stay.d });
  }
  if (!out.length || out[0].label === 'Tonight') {         // nothing more today: the first of the next day that has something
    var nx = days.slice(di + 1).filter(function (d) { return (d.items || []).length || d.title; })[0];
    if (nx) {
      var it = (nx.items || []).slice().sort(function (a, b) { return (itemMinutes(a) === null ? 9999 : itemMinutes(a)) - (itemMinutes(b) === null ? 9999 : itemMinutes(b)); })[0];
      var lab = nx.date === iso(new Date(new Date(now.d + 'T12:00:00').getTime() + 864e5)) ? 'Tomorrow' : niceDate(nx.date);
      out.splice(out.length && out[0].label === 'Tonight' ? 0 : out.length, 0, { label: lab, it: it || { title: nx.title }, d: nx, dayOnly: !it });
    }
  }
  return out.slice(0, 2);
}
function nextFacts(it) {           // the handful of lines worth having to hand on the way: address, phone, reference, check-in
  var want = /address|phone|tel|reference|booking|confirmation|check.?in|check.?out|terminal|gate|meeting|pick.?up/i;
  return (it.facts || []).filter(function (f) { return f && f[1] && want.test(f[0] || ''); }).slice(0, 3);
}
function mapsLink(it, t, d) {
  var addr = (it.facts || []).filter(function (f) { return /address/i.test(f[0] || ''); })[0];
  var q = addr ? addr[1] : [it.title, placeOf(t, d)].filter(Boolean).join(', ');
  return q && !/^(flight|transfer|other)$/i.test(it.type || '') || addr ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : '';
}
function nextCardHTML(t) {
  var steps = whatsNext(t);
  if (!steps.length) return '';
  return '<section class="nextup"><div class="nu-top"><p class="nu-head">⏭️ What\'s next</p><a class="link small" href="#/trip/' + h(t.id) + '/today">Today ›</a></div>'
    + steps.map(function (s) {
      var it = s.it, ty = String(it.type || '').toLowerCase(), ic = s.dayOnly ? icon('compass', 'ic type') : icon(TYPE_ICON[ty] || 'star', 'ic type');
      var m = itemMinutes(it), facts = nextFacts(it), map = s.dayOnly ? '' : mapsLink(it, t, s.d), link = safeUrl(it.link);
      var place = placeOf(t, s.d), fno = ty === 'flight' && !s.dayOnly ? flightNumber(it) : '';
      if (fno) map = '';                                   // a flight's way is its live status, not directions
      return '<div class="nu-step"><span class="nu-when' + (s.label === 'Tonight' ? ' night' : '') + '">' + h(s.label) + (s.label === 'Next' && m !== null ? ' · ' + ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2) : '') + '</span>'
        + '<div class="nu-what">' + ic + '<b>' + h(it.title || (TYPES.filter(function (x) { return x[0] === ty; })[0] || [0, 'Plans'])[1]) + '</b></div>'
        + (it.when || place ? '<p class="nu-meta">' + [it.when, place].filter(Boolean).map(h).join(' · ') + '</p>' : '')
        + facts.map(function (f) { return '<p class="nu-fact"><span>' + h(f[0]) + '</span> ' + (/phone|tel/i.test(f[0]) ? '<a href="tel:' + h(String(f[1]).replace(/[^\d+]/g, '')) + '">' + h(f[1]) + '</a>' : h(f[1])) + '</p>'; }).join('')
        + (fno && hasServer() && connKey('flightaware') && s.d.date <= iso(new Date(Date.now() + 864e5)) ? '<div class="fl-box" data-flight="' + h(fno) + '" data-day="' + h(s.d.date) + '"></div>' : '')
        + (map || link || fno ? '<p class="nu-links">' + (fno ? '<a href="' + h(liveLink(fno)) + '" target="_blank" rel="noopener">✈️ Live status</a>' : '') + (map ? '<a href="' + h(map) + '" target="_blank" rel="noopener">🗺️ Directions</a>' : '') + (link ? '<a href="' + h(link) + '" target="_blank" rel="noopener">' + h(it.link_text || 'Booking') + ' ›</a>' : '') + '</p>' : '')
        + '</div>';
    }).join('') + '</section>';
}
/* where the news is for: the place the trip is in today, and its country */
function newsWhere(t) {
  var days = (t.days || []).filter(function (d) { return validDate(d.date) && d.date <= today(); }), d = days.pop();
  var g = d && dayGeo(t, d), n = d && placeOf(t, d);
  if (!g) return null;
  var cc = ccOf(g);
  return cc ? { cc: cc, country: landName(cc), place: String((g.n || n || '').split(',')[0]).trim(), lat: g.lat, lon: g.lon } : null;
}
function newsButton(t) { return newsWhere(t) ? (hasServer() ? '<button class="btn ghost small" data-news="' + h(t.id) + '">📰 Local news</button>' : '') + (aiChosen() ? '<button class="btn ghost small" data-look="' + h(t.id) + '">📷 What am I looking at?</button>' : '') : ''; }
var FCDO_ALERT = { avoid_all_but_essential_travel_to_parts: 'advises against all but essential travel to parts of the country',
  avoid_all_travel_to_parts: 'advises against all travel to parts of the country',
  avoid_all_but_essential_travel_to_whole_country: 'advises against all but essential travel to the whole country',
  avoid_all_travel_to_whole_country: 'advises against all travel to the whole country' };
var NEWS_KIND = [[/hurricane|typhoon|cyclone|storm|flood|rain|landslide|snow|heatwave|wildfire|fire\b|weather/i, '🌀'], [/earthquake|quake|tsunami|volcano|eruption/i, '🌋'],
  [/strike|protest|unrest|riot|curfew|blockade|roadblock|demonstrat|march\b|clash/i, '✊'], [/airport|flight|airline|plane|runway/i, '✈️'],
  [/road|highway|bridge|train|rail|bus\b|ferry|port\b|border|traffic/i, '🚧'], [/outbreak|virus|dengue|cholera|health/i, '🩺'], [/travel|tourist|visitor/i, '🧳']];
function newsKind(title) { for (var i = 0; i < NEWS_KIND.length; i++) if (NEWS_KIND[i][0].test(title)) return NEWS_KIND[i][1]; return '📰'; }
function agoOf(isoTime) {
  var s = (Date.now() - new Date(isoTime).getTime()) / 1000; if (!(s >= 0)) return '';
  return s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + (Math.round(s / 86400) === 1 ? ' day ago' : ' days ago');
}
var FCDO_INDEX = null;
function fcdoSlug(cc) {            // the GOV.UK page for a country: its name, or one of the names it goes by
  var name = plain(landName(cc)), get = FCDO_INDEX ? Promise.resolve(FCDO_INDEX)
    : fetch('https://www.gov.uk/api/content/foreign-travel-advice').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
      FCDO_INDEX = ((j.links && j.links.children) || []).map(function (k) { var c = (k.details && k.details.country) || {}; return { slug: c.slug, names: [c.name].concat(c.synonyms || []).filter(Boolean).map(plain) }; });
      return FCDO_INDEX;
    });
  return get.then(function (l) {
    var hit = l.filter(function (x) { return x.names.indexOf(name) >= 0; })[0] || l.filter(function (x) { return x.names.some(function (n) { return n.indexOf(name) >= 0 || name.indexOf(n) >= 0; }); })[0];
    return hit ? hit.slug : '';
  });
}
function weatherWatch(w) {         // the next three days' weather that could change plans
  var out = [], d = w && w.daily; if (!d) return out;
  d.time.slice(0, 3).forEach(function (day, i) {
    var c = d.weather_code[i], g = d.wind_gusts_10m_max ? d.wind_gusts_10m_max[i] : 0, p = d.precipitation_sum ? d.precipitation_sum[i] : 0, tx = d.temperature_2m_max[i];
    var why = [];
    if (c >= 95) why.push('⛈️ Thunderstorms');
    else if (c === 65 || c === 82 || p >= 30) why.push('🌧️ Heavy rain' + (p ? ' (' + Math.round(p) + ' mm)' : ''));
    if (c === 75 || c === 86) why.push('❄️ Heavy snow');
    if (g >= 60) why.push('💨 Strong winds, gusts to ' + Math.round(g) + ' km/h');
    if (tx >= 38) why.push('🌡️ Very hot, up to ' + Math.round(tx) + '°C');
    if (why.length) out.push({ d: day, why: why });
  });
  return out;
}
function newsSheet(t) {
  var w = newsWhere(t), s = $('#sheet'); if (!w || !s) return;
  s.innerHTML = '<div class="sheet-in news-sheet"><h3>📰 ' + h(w.place && w.place !== w.country ? w.place + ', ' + w.country : w.country) + ' today</h3>'
    + '<p class="small">What could affect your travels: the weather, the official advice and the latest news.</p>'
    + '<section id="nwWx"><h4>Weather to watch</h4><p class="small nw-wait">Looking…</p></section>'
    + '<section id="nwGov"><h4>' + flagOf('GB') + ' UK travel advice</h4><p class="small nw-wait">Looking…</p></section>'
    + '<section id="nwNews"><h4>Travel news</h4><p class="small nw-wait">Looking…</p></section>'
    + '<p class="small nw-foot">Only the name of the place, and its position for the weather, are sent to find these: the weather from Open-Meteo, the advice from GOV.UK and the news from Google News, through this website.</p>'
    + '<button class="link" id="nwClose">Close</button></div>';
  s.hidden = false;
  $('#nwClose').onclick = function () { s.hidden = true; s.innerHTML = ''; };
  function fill(id, html) { var el = $('#' + id, s); if (el) el.innerHTML = el.firstElementChild.outerHTML + html; }
  if (!navigator.onLine) { ['nwWx', 'nwGov', 'nwNews'].forEach(function (id) { fill(id, '<p class="small">No signal just now. Try again when you have one.</p>'); }); return; }
  // the weather: where you are, and the next stop if it is another place
  var spots = [{ n: w.place || w.country, lat: w.lat, lon: w.lon }];
  var nextDay = (t.days || []).filter(function (d) { return validDate(d.date) && d.date > today() && d.date <= iso(new Date(Date.now() + 2 * 864e5)) && dayGeo(t, d) && km(dayGeo(t, d), w) > 30; })[0];
  if (nextDay) { var ng = dayGeo(t, nextDay); spots.push({ n: String(ng.n || placeOf(t, nextDay)).split(',')[0], lat: ng.lat, lon: ng.lon }); }
  fetch('https://api.open-meteo.com/v1/forecast?latitude=' + spots.map(function (x) { return x.lat; }).join(',') + '&longitude=' + spots.map(function (x) { return x.lon; }).join(',')
    + '&daily=weather_code,temperature_2m_max,precipitation_sum,wind_gusts_10m_max&timezone=auto&forecast_days=3')
    .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) throw 0;
      var all = (Array.isArray(j) ? j : [j]).map(function (x, i) { return { n: spots[i].n, l: weatherWatch(x) }; });
      var bad = all.filter(function (x) { return x.l.length; });
      fill('nwWx', bad.length ? bad.map(function (x) {
        return x.l.map(function (y) { return '<p class="nw-warn"><b>' + h(x.n) + ', ' + h(y.d === today() ? 'today' : y.d === iso(new Date(Date.now() + 864e5)) ? 'tomorrow' : niceDate(y.d)) + ':</b> ' + y.why.map(h).join(' · ') + '</p>'; }).join('');
      }).join('') : '<p class="nw-ok">✓ Nothing severe forecast for the next three days in ' + h(all.map(function (x) { return x.n; }).join(' or ')) + '.</p>');
    }).catch(function () { fill('nwWx', '<p class="small">The forecast could not be reached just now.</p>'); });
  // the UK government's advice: any warning against travel, and what changed last
  fcdoSlug(w.cc).then(function (slug) {
    if (!slug) { fill('nwGov', '<p class="small">GOV.UK has no travel advice page for ' + h(w.country) + '.</p>'); return; }
    return fetch('https://www.gov.uk/api/content/foreign-travel-advice/' + encodeURIComponent(slug)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) throw 0;
      var dt = j.details || {}, al = (dt.alert_status || []).map(function (a) { return FCDO_ALERT[a]; }).filter(Boolean);
      var when = j.public_updated_at ? niceDate(String(j.public_updated_at).slice(0, 10)) : '';
      fill('nwGov', (al.length ? al.map(function (a) { return '<p class="nw-warn">⚠️ The FCDO ' + h(a) + '.</p>'; }).join('') : '<p class="nw-ok">✓ No warning against travel to ' + h(w.country) + '.</p>')
        + (dt.change_description ? '<p class="small"><b>Latest update' + (when ? ', ' + h(when) : '') + ':</b> ' + h(String(dt.change_description).trim()) + '</p>' : '')
        + '<p class="small"><a href="https://www.gov.uk/foreign-travel-advice/' + h(slug) + '" target="_blank" rel="noopener">Read the full advice on GOV.UK ›</a></p>');
    });
  }).catch(function () { fill('nwGov', '<p class="small">The travel advice could not be reached just now.</p>'); });
  // the news, through the website
  fetch('news.php?c=' + encodeURIComponent(w.country) + '&p=' + encodeURIComponent(w.place || ''), { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.items) throw 0;
      fill('nwNews', j.items.length ? '<ul class="nw-list">' + j.items.slice(0, 12).map(function (x) {
        return '<li><span class="nw-k">' + newsKind(x.t) + '</span><a href="' + h(safeUrl(x.u)) + '" target="_blank" rel="noopener">' + h(x.t) + '</a><small>' + [x.s, x.d ? agoOf(x.d) : ''].filter(Boolean).map(h).join(' · ') + '</small></li>';
      }).join('') + '</ul>' : '<p class="nw-ok">✓ No news in the last few days of storms, strikes, protests or travel trouble in ' + h(w.place || w.country) + '.</p>');
    }).catch(function () { fill('nwNews', '<p class="small">The news could not be reached just now' + (location.protocol === 'https:' ? '' : ': it needs the website') + '. Try again in a while.</p>'); });
}


/* ---------- the guide: a tour of each World Heritage site on a trip, ready with no signal ----------
   Free for everyone: a tour made from Wikipedia (the site's article, found by its UNESCO number on Wikidata, and the
   places Wikipedia knows within the site, as stops in walking order), with its credit. With the traveller's own key
   for Claude, Gemini or ChatGPT (More, Connections), the AI rewrites that tour in the voice of their guide, Jasper or
   Celeste, and answers questions there and then when there is a signal. Either way it is read aloud in a British voice
   by the phone itself, which needs no signal.
   Kept in the database (store "guides", id the site's: "whs-252"): {id, n, cc, lat, lon, free: {title, url, intro,
   stops: [{title, url, lat, lon, text}], at}, ai: {by, model, persona, intro, stops: [{title, text}], closing, at}}.
   Fetched by itself, on Wi-Fi when the phone says (never on mobile data or with Data Saver), for the trips under way and
   those starting within a week; the guide offers itself when the traveller's location shows them at a site. */
var GUIDE_DEFAULTS = { persona: 'jasper', names: { jasper: 'Jasper', celeste: 'Celeste' }, ai: '', voice: '' };
function guideSet() { var o = {}; try { o = JSON.parse(localStorage.getItem('ws-guide') || '{}') || {}; } catch (e) {} return { persona: o.persona || 'jasper', names: Object.assign({}, GUIDE_DEFAULTS.names, o.names || {}), ai: o.ai || '', voice: o.voice || '', rec: o.rec || '', gvoice: o.gvoice || {} }; }
function saveGuideSet(g) { try { localStorage.setItem('ws-guide', JSON.stringify(g)); } catch (e) {} }
var PERSONAS = {
  jasper: { he: 'he', style: 'a calm, courteous English gentleman with a dry wit: precise, unhurried and quietly amused, the perfect butler turned scholar. Speaks in measured British English, addresses the traveller warmly but formally, and allows himself the occasional understated joke.', pitch: 0.9, rate: 0.95, voice: /male|daniel|arthur|oliver|george|ryan|thomas|gbd|gbb|rjs|-m\d/i },
  celeste: { he: 'she', style: 'a cool, elegant Englishwoman: softly spoken, poised and thoughtful, with a quiet sense of wonder. Speaks in refined British English, unhurried, with vivid but restrained description and a touch of wistfulness.', pitch: 1.05, rate: 0.93, voice: /female|serena|kate|martha|stephanie|libby|sonia|gba|gbc|gbg|-f\d/i } };
function guideName(g) { g = g || guideSet(); return g.names[g.persona] || GUIDE_DEFAULTS.names[g.persona]; }

/* the World Heritage sites a trip names or passes (as the passport finds them) */
function tripSites(t) {
  return heritage().then(function (whs) {
    var f = travels([t], whs).found;
    return whs.filter(function (s) { return f[s.id]; });
  });
}
function wikiApi(q) { return fetch('https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&' + q).then(function (r) { if (!r.ok) throw new Error('Wikipedia ' + r.status); return r.json(); }); }
function wikiTitle(s) {            // the site's English Wikipedia article: by its UNESCO number on Wikidata, else by its name
  var q = 'SELECT ?a WHERE { ?i wdt:P757 "' + s.no + '". ?a schema:about ?i; schema:isPartOf <https://en.wikipedia.org/> } LIMIT 1';
  return fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    var b = j && j.results && j.results.bindings[0];
    return b ? decodeURIComponent(b.a.value.split('/wiki/')[1]).replace(/_/g, ' ') : '';
  }).catch(function () { return ''; }).then(function (t) {
    return t || wikiApi('action=query&list=search&srlimit=1&srsearch=' + encodeURIComponent(s.n)).then(function (j) { var x = j.query && j.query.search[0]; return x ? x.title : ''; });
  });
}
var NOT_A_STOP = /\b(station|stop|hotel|hostel|school|college|university|academy|street|road|avenue|lane|highway|district|neighbourhood|neighborhood|municipality|borough|ward|parish|constituency|bus|metro|subway|tram|airport|company|restaurant|caf[eé]|shop|shopping|bank|embassy|consulate|hospital|clinic|stadium|arena|newspaper|radio|television|club|association|party|election|office building|apartment|condominium|residential)\b/i;
// a stop is a place to stand in, not a state, a time or an event that happened there
var NOT_A_PLACE = /^\d{3,4}\b|\b(emirate|kingdom|empire|caliphate|dynasty|sultanate|republic|province|duchy|county of|massacre|battle|siege|sack of|expedition|raid|campaign|treaty|war|revolt|rebellion|uprising|riot|attack|bombing|earthquake|fire of|flood of|history of|culture of|list of|timeline)\b/i;
var NOT_A_PLACE_DESC = /\b(former (country|state|kingdom)|historical (state|country|period|region)|event|battle|conflict|massacre|novel|film|song|album|person|politician|writer|poet|painter|footballer|singer|actor|actress)\b/i;
function walkOrder(start, stops) { // nearest next, from where the site's own point is (often its gate or heart)
  var left = stops.slice(), out = [], at = start;
  while (left.length) { left.sort(function (a, b) { return km(at, a) - km(at, b); }); at = left.shift(); out.push(at); }
  return out;
}
function freeTour(s) {
  return wikiTitle(s).then(function (title) {
    if (!title) throw new Error('Wikipedia has no article for ' + s.n + '.');
    var intro = wikiApi('action=query&prop=extracts|pageimages|coordinates&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=800&redirects=1&titles=' + encodeURIComponent(title));
    return intro.then(function (j) {
      var p = (j.query.pages || [])[0] || {}, at = p.coordinates && p.coordinates[0] ? { lat: p.coordinates[0].lat, lon: p.coordinates[0].lon } : { lat: s.lat, lon: s.lon };
      // the places Wikipedia knows within the site: a wide site (a park, a city's centre) reaches further
      var radius = /national park|reserve|landscape|forest|mountains?|island|lagoon|coast|bay|valley|desert|canyon|routes?|sites/i.test(s.n) ? 2500 : 700;
      return wikiApi('action=query&list=geosearch&gslimit=40&gsradius=' + radius + '&gscoord=' + at.lat + '|' + at.lon).then(function (g) {
        var near = (g.query.geosearch || []).filter(function (x) { return x.title !== p.title && x.pageid !== p.pageid; });
        if (!near.length) return { p: p, at: at, stops: [] };
        return wikiApi('action=query&prop=extracts|description|pageimages&exintro=1&explaintext=1&exsentences=4&exlimit=20&piprop=thumbnail&pithumbsize=480&pageids=' + near.slice(0, 20).map(function (x) { return x.pageid; }).join('|'))
          .then(function (d) {
            var by = {}; (d.query.pages || []).forEach(function (x) { by[x.pageid] = x; });
            var stops = near.slice(0, 20).map(function (x) { var q = by[x.pageid] || {}; return { title: x.title, lat: x.lat, lon: x.lon, text: q.extract || '', desc: q.description || '', img: q.thumbnail && q.thumbnail.source }; })
              .filter(function (x) { return x.text.length > 80 && !NOT_A_STOP.test(x.title) && !NOT_A_STOP.test(x.desc) && !NOT_A_PLACE.test(x.title) && !NOT_A_PLACE_DESC.test(x.desc); }).slice(0, 9);
            return { p: p, at: at, stops: walkOrder(at, stops) };
          });
      });
    }).then(function (r) {
      var url = function (t) { return 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(t).replace(/ /g, '_')); };
      return { title: r.p.title || title, url: url(r.p.title || title), intro: (r.p.extract || '').trim(), img: r.p.thumbnail && r.p.thumbnail.source,
        lat: r.at.lat, lon: r.at.lon, stops: r.stops.map(function (x) { return { title: x.title, url: url(x.title), lat: x.lat, lon: x.lon, text: x.text.trim(), img: x.img }; }), at: new Date().toISOString() };
    });
  });
}
/* pictures kept with the guide, so it shows them with no signal (Wikimedia lets a page fetch them) */
function keepPicture(src) {
  if (!src) return Promise.resolve(null);
  return fetch(src).then(function (r) { return r.ok ? r.blob() : null; }).catch(function () { return null; });
}

/* ---- the AI services, each with the traveller's own key; the model is the service's newest of the right kind ---- */
var AI = {
  claude: { name: 'Claude', by: 'Anthropic',
    models: function (k) { return fetch('https://api.anthropic.com/v1/models?limit=100', { headers: aiHead('claude', k) }).then(aiJson).then(function (j) {
      var ids = (j.data || []).map(function (m) { return m.id; }); return ids.filter(function (i) { return /sonnet/.test(i); })[0] || ids[0]; }); },
    ask: function (k, model, system, msgs, json) {
      return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, aiHead('claude', k)),
        body: JSON.stringify({ model: model, max_tokens: json ? 6000 : 1200, system: system, messages: msgs }) }).then(aiJson)
        .then(function (j) { return (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join(''); }); } },
  gemini: { name: 'Gemini', by: 'Google',
    models: function (k) { return fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(k)).then(aiJson).then(function (j) {
      var ok = (j.models || []).filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && /flash/.test(m.name) && !/lite|image|tts|live|audio|exp|preview|thinking|embedding/.test(m.name); })
        .map(function (m) { return m.name.replace(/^models\//, ''); });
      return newest(ok) || ((j.models || [])[0] || {}).name; }); },
    ask: function (k, model, system, msgs, json) {
      return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(k), { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: msgs.map(function (m) { return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }; }),
          generationConfig: json ? { responseMimeType: 'application/json', maxOutputTokens: 8000 } : { maxOutputTokens: 1500 } }) }).then(aiJson)
        .then(function (j) { var c = (j.candidates || [])[0]; return c && c.content ? (c.content.parts || []).map(function (p) { return p.text || ''; }).join('') : ''; }); } },
  openai: { name: 'ChatGPT', by: 'OpenAI',
    models: function (k) { return fetch('https://api.openai.com/v1/models', { headers: aiHead('openai', k) }).then(aiJson).then(function (j) {
      var ok = (j.data || []).map(function (m) { return m.id; }).filter(function (i) { return /^gpt-\d/.test(i) && !/audio|realtime|tts|transcribe|search|image|instruct|codex|nano|\d{4}-\d\d-\d\d/.test(i); });
      return newest(ok.filter(function (i) { return /mini/.test(i); })) || newest(ok); }); },
    ask: function (k, model, system, msgs, json) {
      return fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, aiHead('openai', k)),
        body: JSON.stringify(Object.assign({ model: model, messages: [{ role: 'system', content: system }].concat(msgs) }, json ? { response_format: { type: 'json_object' } } : {})) }).then(aiJson)
        .then(function (j) { var c = (j.choices || [])[0]; return c && c.message ? c.message.content || '' : ''; }); } } };
function aiHead(id, k) { return id === 'claude' ? { 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } : { Authorization: 'Bearer ' + k }; }
function aiJson(r) {
  return r.json().catch(function () { return {}; }).then(function (j) {
    if (r.ok) return j;
    var m = (j.error && (j.error.message || j.error)) || ('HTTP ' + r.status);
    throw new Error(r.status === 401 || r.status === 403 || /api key/i.test(m) ? 'The service did not accept that key. Check you copied all of it.' : r.status === 429 ? 'The service says too many requests, or no credit left: ' + m : String(m).slice(0, 200));
  });
}
function newest(ids) {             // "gemini-3.0-flash" over "gemini-2.5-flash": the highest version first
  var v = function (i) { var m = String(i).match(/(\d+(?:\.\d+)?)/); return m ? +m[1] : 0; };
  return (ids || []).slice().sort(function (a, b) { return v(b) - v(a) || a.length - b.length; })[0] || '';
}
function aiModel(id, key) {        // remembered once found, found again when its key changes
  var k = 'ws-model-' + id, was = null; try { was = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) {}
  if (was && was.key === key.slice(-6) && Date.now() - was.at < 30 * 864e5) return Promise.resolve(was.m);
  return AI[id].models(key).then(function (m) { if (!m) throw new Error(AI[id].name + ' offered no model to use.'); try { localStorage.setItem(k, JSON.stringify({ m: m, key: key.slice(-6), at: Date.now() })); } catch (e) {} return m; });
}
function aiChosen() {              // the traveller's choice of AI, else the first one they have linked
  var g = guideSet(), ids = ['claude', 'gemini', 'openai'].filter(function (i) { return connKey(i); });
  return g.ai && connKey(g.ai) ? g.ai : ids[0] || '';
}
function aiAsk(id, system, msgs, json) { var k = connKey(id); return aiModel(id, k).then(function (m) { return AI[id].ask(k, m, system, msgs, json).then(function (t) { return { text: t, model: m }; }); }); }
function guideSystem(s, free, persona) {
  var P = PERSONAS[persona], g = guideSet();
  return 'You are ' + (g.names[persona] || persona) + ', a personal tour guide in the Wayshelf travel app, ' + P.style
    + ' You are guiding a traveller around ' + s.n + ' (' + s.cc.map(landName).join(', ') + '), a UNESCO World Heritage site inscribed in ' + (s.year || 'its year') + '.'
    + ' What you know of it, from Wikipedia:\n\n' + (free ? free.intro + '\n\n' + free.stops.map(function (x, i) { return (i + 1) + '. ' + x.title + ': ' + x.text; }).join('\n') : '')
    + '\n\nKeep to what is well established; when unsure, say so rather than invent. Never give medical, legal or safety guarantees. Write for the ear: it is read aloud.';
}
/* the Wikipedia stop an AI's stop is about: by its name ("Kinkaku-ji, the Golden Pavilion" is Kinkaku-ji), else the same place in the order */
function freeStopFor(free, title, i) {
  var words = function (t) { return plain(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2 && !/^(the|and|of|de|del|la|le)$/.test(w); }); };
  var want = words(title), best = null, score = 0;
  (free.stops || []).forEach(function (f) { var have = words(f.title), n = have.filter(function (w) { return want.indexOf(w) >= 0; }).length / Math.max(1, have.length); if (n > score) { score = n; best = f; } });
  return score >= 0.5 ? best : (free.stops || [])[i] || {};
}
function aiTour(s, free, id) {
  var persona = guideSet().persona;
  var ask = 'Write the guided tour of ' + s.n + ' as JSON: {"intro": "...", "stops": [{"title": "...", "text": "..."}], "closing": "..."}. '
    + 'The intro welcomes the traveller in your own voice and tells the site\'s story in 150 to 220 words. Then one stop for each place below, in this order (the walking order), each 90 to 150 words: '
    + 'what to look at, its story, one detail most visitors miss, and how to get to the next stop. A closing of 40 to 70 words. Stops: '
    + (free.stops.length ? free.stops.map(function (x) { return x.title; }).join('; ') : 'none listed: give 4 to 6 stops of your own, the main things to see in a sensible walking order') + '.';
  return aiAsk(id, guideSystem(s, free, persona), [{ role: 'user', content: ask }], true).then(function (r) {
    var t = r.text.replace(/^```(?:json)?\s*|\s*```$/g, ''), j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    if (!j.intro || !Array.isArray(j.stops)) throw new Error('The tour came back incomplete.');
    return { by: id, model: r.model, persona: persona, intro: String(j.intro), closing: String(j.closing || ''),
      stops: j.stops.map(function (x, i) { var f = freeStopFor(free, x.title, i); return { title: String(x.title || f.title || ''), text: String(x.text || ''), lat: f.lat, lon: f.lon, of: f.title || '' }; }), at: new Date().toISOString() };
  });
}

/* ---- getting guides ready: the free tour, its pictures, and the AI's when the traveller has a key ---- */
var GUIDE_BUSY = false, GUIDE_RUN = Promise.resolve(0);
function getGuide(id) { return DB.get('guides', id).catch(function () { return null; }); }
function makeGuide(s, withAI) {
  return getGuide(s.id).then(function (g) {
    g = g || { id: s.id, n: s.n, cc: s.cc, lat: s.lat, lon: s.lon, year: s.year };
    var free = g.free ? Promise.resolve(g.free) : freeTour(s).then(function (f) {
      return Promise.all([keepPicture(f.img)].concat(f.stops.map(function (x) { return keepPicture(x.img); }))).then(function (pics) {
        f.pic = pics[0]; f.stops.forEach(function (x, i) { x.pic = pics[i + 1]; }); return f;
      });
    });
    return free.then(function (f) {
      g.free = f;
      var id = withAI && aiChosen();
      var stale = g.ai && (g.ai.by !== id || g.ai.persona !== guideSet().persona);
      if (!id || (g.ai && !stale)) return g;
      return aiTour(s, f, id).then(function (a) { g.ai = a; return g; }, function (e) { g.aiError = e.message; return g; });
    }).then(function (x) { delete x.audioError; return withAI && recorder() ? recordTour(x) : x; })
      .then(function (x) { return DB.put('guides', x).then(function () { return x; }); });
  });
}
function onWifi() { var c = navigator.connection; return navigator.onLine && !(c && (c.saveData || c.type === 'cellular')); }
/* the trips under way and those starting within a week (or, when asked, one trip or every trip still to come): each
   site's guide, made once, with the AI's when linked. now: whatever the connection; again: made afresh; step(done, of) */
function syncGuides(now, opts) {
  opts = opts || {};
  // asked for now while the tours are already downloading in the background: this one follows when that one is done
  if (GUIDE_BUSY) return now ? GUIDE_RUN.then(function () { return syncGuides(now, opts); }) : Promise.resolve(0);
  if (!navigator.onLine || (!now && !onWifi())) return Promise.resolve(0);
  GUIDE_BUSY = true;
  var soon = iso(new Date(Date.now() + 7 * 864e5)), made = 0;
  return GUIDE_RUN = DB.all('trips').then(function (ts) {
    var trips = ts.filter(function (t) {
      if (t.kind === 'event') return false;
      if (opts.trip) return t.id === opts.trip;
      return stage(t) === 'away' || (stage(t) === 'coming' && (opts.all || (t.start && t.start <= soon))) || (opts.all && stage(t) === 'planning');
    });
    return Promise.all(trips.map(tripSites)).then(function (lists) {
      var seen = {}, sites = [];
      lists.forEach(function (l) { l.forEach(function (s) { if (!seen[s.id]) { seen[s.id] = 1; sites.push(s); } }); });
      var done = 0; if (opts.step) opts.step(0, sites.length);
      return sites.reduce(function (q, s) { return q.then(function () { return getGuide(s.id).then(function (g) {
        var ai = aiChosen(), want = opts.again || !g || !g.free || (ai && (!g.ai || g.ai.by !== ai || g.ai.persona !== guideSet().persona) && !g.aiError)
          || (recorder() && !g.audioError && tourParts(g).some(function (p) { return !recordedPart(g, p.k, p.text); }));
        if (!want) return;
        var fresh = opts.again && g ? DB.del('guides', s.id).catch(function () {}) : Promise.resolve();
        return fresh.then(function () { return makeGuide(s, true); }).then(function () { made++; }, function () {});
      }).then(function () { done++; if (opts.step) opts.step(done, sites.length); }); }); }, Promise.resolve());
    });
  }).then(function () { GUIDE_BUSY = false; return made; }, function () { GUIDE_BUSY = false; return made; });
}
/* the tours downloaded now, with how far it has got on the button itself */
function downloadTours(btn, opts) {
  if (!navigator.onLine) { toast('Downloading needs a signal'); return; }
  var was = btn ? btn.textContent : '';
  if (btn) btn.disabled = true;
  syncGuides(true, Object.assign({ step: function (d, of) { if (btn) btn.textContent = of ? 'Downloading ' + Math.min(d + 1, of) + ' of ' + of + '…' : 'Looking for sites…'; } }, opts)).then(function (n) {
    toast(n ? (n === 1 ? 'One tour is ready with no signal' : n + ' tours are ready with no signal') : 'All the tours were already here');
    route();
  });
}
/* ---- read aloud: the phone's own British voice for the guide ---- */
var SPEAK = { on: false };
function guideVoice() {
  var vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [], g = guideSet(), P = PERSONAS[g.persona];
  var gb = vs.filter(function (v) { return /^en[-_]GB/i.test(v.lang); }), en = vs.filter(function (v) { return /^en/i.test(v.lang); });
  if (g.voice) { var mine = vs.filter(function (v) { return v.voiceURI === g.voice; })[0]; if (mine) return mine; }
  return gb.filter(function (v) { return P.voice.test(v.name + ' ' + v.voiceURI); })[0] || gb.filter(function (v) { return v.localService; })[0] || gb[0] || en[0] || null;
}
function say(text, done) {
  if (!window.speechSynthesis) { if (done) done(); return; }
  speechSynthesis.cancel();
  var P = PERSONAS[guideSet().persona], v = guideVoice();
  // spoken a sentence or two at a time: phones stop long speech part way
  var parts = String(text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text], i = 0;
  SPEAK.on = true;
  (function next() {
    if (!SPEAK.on) return;
    if (i >= parts.length) { SPEAK.on = false; if (done) done(); return; }
    var u = new SpeechSynthesisUtterance(parts[i++].trim());
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB';
    u.pitch = P.pitch; u.rate = P.rate;
    u.onend = next; u.onerror = function () { SPEAK.on = false; if (done) done(); };
    speechSynthesis.speak(u);
  })();
}
function hush() { SPEAK.on = false; if (window.speechSynthesis) speechSynthesis.cancel(); if (typeof PLAYER !== 'undefined' && PLAYER) { try { PLAYER.pause(); } catch (e) {} PLAYER = null; } }

/* ---- the guide's page ---- */
function guideView(id) {
  hush();
  return Promise.all([getGuide(id), heritage()]).then(function (r) {
    var g = r[0], s = (r[1] || []).filter(function (x) { return x.id === id; })[0];
    if (!s && !g) { location.hash = '#/'; return; }
    s = s || { id: g.id, n: g.n, cc: g.cc, lat: g.lat, lon: g.lon, year: g.year };
    if (!g || !g.free) {
      show(brandbar() + '<main class="guide"><h1 class="page-title">🏛️ ' + h(s.n) + '</h1><div class="card"><p>' + (navigator.onLine ? 'Getting the guide ready…' : 'This guide was not downloaded before the signal went. It will download by itself next time you have Wi-Fi.') + '</p></div></main>');
      if (navigator.onLine) makeGuide(s, true).then(function () { if (location.hash === '#/guide/' + id) guideView(id); }, function (e) { var c = $('.guide .card'); if (c) c.innerHTML = '<p>' + h(e.message) + '</p>'; });
      return;
    }
    var set = guideSet(), name = guideName(set), ai = g.ai && g.ai.persona === set.persona ? g.ai : null, f = g.free;
    var stops = ai ? ai.stops : f.stops, intro = ai ? ai.intro : f.intro;
    var pic = function (b) { return b instanceof Blob ? URL.createObjectURL(b) : ''; };
    var me = hereGet(), dist = function (x) { return me && x.lat != null && Date.now() - me.at < 30 * 60e3 ? ' · ' + (km(me, x) < 1 ? Math.round(km(me, x) * 1000) + ' m' : km(me, x).toFixed(1) + ' km') + ' from you' : ''; };
    var walk = function (x) { return x.lat != null ? 'https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=' + x.lat + ',' + x.lon : ''; };
    show(brandbar() + '<main class="guide">'
      + (pic(f.pic) ? '<figure class="gd-hero"><img src="' + pic(f.pic) + '" alt=""></figure>' : '')
      + '<p class="kicker">UNESCO World Heritage · ' + h(s.cc.map(landName).join(', ')) + (s.year ? ' · ' + s.year : '') + '</p><h1 class="page-title">' + h(s.n) + '</h1>'
      + '<div class="gd-who"><span class="gd-face">' + (set.persona === 'jasper' ? '🎩' : '🌙') + '</span><span><b>' + h(name) + '</b> is your guide' + (ai ? '' : ' · reading from Wikipedia') + '<br><small>'
      + (ai ? 'Tour written by ' + h(AI[ai.by].name) + ' · ' : '') + (recordedPart(g, 'intro', intro) ? 'Recorded voice · ' : '') + (navigator.onLine ? 'Ready offline' : 'Offline: all here') + '</small></span>'
      + '<button class="btn small" id="gdPlay">▶ Listen</button></div>'
      + (aiChosen() ? '<p class="gd-talk">' + (connKey('gemini') ? '<button class="btn gd-talkbtn" id="gdTalk">🎙️ Talk to ' + h(name) + '</button>' : '') + '<button class="btn ghost" id="gdLook">📷 What am I looking at?</button></p>' : '')
      + '<section class="gd-part" data-say="intro"><h2>Welcome</h2><div class="prose">' + paras(intro) + '</div><button class="link" data-play="intro">▶ Listen to this</button></section>'
      + (stops.length ? '<h2 class="gd-h">The tour · ' + stops.length + ' stops</h2>' + stops.map(function (x, i) {
        var fs = ai ? (f.stops.filter(function (o) { return o.title === x.of; })[0] || freeStopFor(f, x.title, i)) : f.stops[i] || {};
        return '<section class="gd-part gd-stop" data-say="' + i + '"><div class="gd-n">' + (i + 1) + '</div><div>' + (pic(fs.pic) ? '<img class="gd-pic" src="' + pic(fs.pic) + '" alt="">' : '')
          + '<h3>' + h(x.title) + '</h3><p class="small">' + h(dist(fs).replace(/^ · /, '')) + '</p><div class="prose">' + paras(x.text) + '</div>'
          + '<p class="nu-links"><button class="link" data-play="' + i + '">▶ Listen</button>' + (walk(fs) ? '<a href="' + h(walk(fs)) + '" target="_blank" rel="noopener">🚶 Walk there</a>' : '') + '</p></div></section>';
      }).join('') : '')
      + (ai && ai.closing ? '<section class="gd-part" data-say="closing"><div class="prose">' + paras(ai.closing) + '</div></section>' : '')
      + '<section class="gd-ask" id="gdAsk">' + (aiChosen() ? '<h2>Ask ' + h(name) + '</h2><div class="gd-chat" id="gdChat"></div><div class="col-add"><input id="gdQ" placeholder="e.g. Why was it abandoned?" autocomplete="off"><button class="btn small" id="gdGo">Ask</button></div><p class="small">Needs a signal. Answers come from ' + h(AI[aiChosen()].name) + ', with your own key, and can be wrong.</p>'
        : '<p class="small">Link Claude, Gemini or ChatGPT in <a href="#/more">More › Connections</a> for a tour written by ' + h(name) + ', and to ask questions as you go.</p>') + '</section>'
      + '<p class="small gd-credit">' + (ai ? 'Written by ' + h(AI[ai.by].name) + ' (' + h(ai.model) + ') from ' : 'From ') + 'Wikipedia: <a href="' + h(f.url) + '" target="_blank" rel="noopener">' + h(f.title) + '</a>'
      + (f.stops.length ? ' and the articles on each stop' : '') + ', <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. ' + (ai ? 'AI can make mistakes. ' : '') + 'Downloaded ' + h(niceDate(String(ai ? ai.at : f.at).slice(0, 10))) + '.</p>'
      + '</main>', function () {
      var order = ['intro'].concat(stops.map(function (x, i) { return String(i); })).concat(ai && ai.closing ? ['closing'] : []);
      var textOf = function (k) { return k === 'intro' ? intro : k === 'closing' ? ai.closing : stops[+k].title + '. ' + stops[+k].text; };
      var mark = function (k) { $$('.gd-part').forEach(function (p) { p.classList.toggle('speaking', p.dataset.say === k); }); var el = $('.gd-part[data-say="' + k + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      var play = function (k, all) {
        if (!$('#gdPlay')) return; mark(k); $('#gdPlay').textContent = '⏸ Pause';
        var rec = recordedPart(g, k, textOf(k));
        (rec ? function (cb) { playBlob(rec, cb); } : function (cb) { say(textOf(k), cb); })(function () { var n = order[order.indexOf(k) + 1]; if (all && n && n !== 'closing' && k === 'intro') play(n, false); else if (all && n === 'closing') play(n, false); else { var pb = $('#gdPlay'); if (pb) pb.textContent = '▶ Listen'; mark(''); } });
      };
      $('#gdPlay').onclick = function () { if (SPEAK.on) { hush(); this.textContent = '▶ Listen'; mark(''); } else play('intro', true); };
      $$('[data-play]').forEach(function (b) { b.onclick = function () { play(b.dataset.play, false); }; });
      var talk = $('#gdTalk'); if (talk) talk.onclick = function () { liveSheet(s, g); };
      var look = $('#gdLook'); if (look) look.onclick = function () { DB.all('trips').then(function (ts) { var t = ts.filter(function (x) { return stage(x) === 'away'; })[0]; lookSheet({ site: s, guide: g, tripId: t ? t.id : '', place: s.n, cc: s.cc[0] }); }); };
      var go = $('#gdGo');
      if (go) {
        var chat = [];
        var ask = function () {
          var q = ($('#gdQ').value || '').trim(); if (!q) return;
          if (!navigator.onLine) { $('#gdChat').insertAdjacentHTML('beforeend', '<p class="small">Questions need a signal. The tour above works without one.</p>'); return; }
          $('#gdQ').value = ''; chat.push({ role: 'user', content: q });
          $('#gdChat').insertAdjacentHTML('beforeend', '<p class="gd-q">' + h(q) + '</p><p class="gd-a" id="gdWait">…</p>');
          aiAsk(aiChosen(), guideSystem(s, f, set.persona) + ' Answer as ' + name + ', briefly (under 120 words), for the ear.', chat, false).then(function (r) {
            chat.push({ role: 'assistant', content: r.text }); var w = $('#gdWait'); if (w) { w.removeAttribute('id'); w.innerHTML = paras(r.text); } say(r.text);
          }, function (e) { var w = $('#gdWait'); if (w) { w.removeAttribute('id'); w.textContent = e.message; } chat.pop(); });
        };
        go.onclick = ask; $('#gdQ').onkeydown = function (e) { if (e.key === 'Enter') ask(); };
      }
    });
  });
}
/* a trip's guides, listed in its book, each ready offline or not yet */
function guidesSection(t) {
  return tripSites(t).then(function (ss) {
    if (!ss.length) return '';
    return Promise.all(ss.map(function (s) { return getGuide(s.id); })).then(function (gs) {
      var ready = gs.filter(function (g) { return g && g.free; }).length;
      return '<section id="guides"><p class="kicker">Your guide</p><h2>World Heritage on this trip</h2><p class="small">' + h(guideName()) + ' can show you round '
        + (ss.length === 1 ? 'this site' : 'these ' + ss.length + ' sites') + '. ' + (ready === ss.length ? 'All ready with no signal.' : ready + ' of ' + ss.length + ' ready with no signal. They download by themselves on Wi-Fi in the week before, or tap Download tours now.') + '</p>'
        + '<div class="card menu">' + ss.map(function (s, i) {
          var g = gs[i], mb = sizeOf(g) / 1048576; return '<a href="#/guide/' + h(s.id) + '"><span class="big">🏛️</span><span><b>' + h(s.n) + '</b><small>' + (g && g.free ? (g.ai ? '✓ Ready offline · by ' + h(AI[g.ai.by].name) : '✓ Ready offline') + (mb ? ' · recorded voice, ' + (mb < 1 ? '<1' : Math.round(mb)) + ' MB' : '') : 'Not downloaded yet') + '</small></span><span class="go">›</span></a>';
        }).join('') + '</div><p class="row-btns">' + (ready < ss.length ? '<button class="btn small" data-act="guides-now" data-id="' + h(t.id) + '">⬇ Download tours now</button>'
          : '<button class="link" data-act="guides-now" data-id="' + h(t.id) + '" data-again="1">⬇ Download them again</button>') + '</p></section>';
    });
  }).catch(function () { return ''; });
}
/* on arrival: the traveller's location shows them at a site on the trip under way */
function guideArrival(x) {
  if (!x || !x.lat) return;
  DB.all('trips').then(function (ts) {
    var t = ts.filter(function (t) { return t.kind !== 'event' && stage(t) === 'away'; })[0]; if (!t) return;
    return tripSites(t).then(function (ss) {
      // near the site's own point, or its article's or a stop's (a site in two parts has its point in one of them)
      return Promise.all(ss.map(function (s) { return getGuide(s.id); })).then(function (gs) {
        return ss.filter(function (s, i) { var f = gs[i] && gs[i].free; return [s].concat(f ? [f].concat(f.stops) : []).some(function (p) { return p && p.lat != null && km(x, p) < 1.5; }); })[0];
      });
    }).then(function (at) {
      if (!at) return;
      var k = 'ws-guide-offered-' + at.id + '-' + today(); try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) {}
      band('🏛️ You are at ' + h(at.n) + '. <u>' + h(guideName()) + ' can show you round</u>', 'new', function () { band(''); location.hash = '#/guide/' + at.id; });
    });
  }).catch(function () {});
}
/* the guide's settings, in More */
function guideSettingsHTML() {
  var g = guideSet(), vs = (window.speechSynthesis && speechSynthesis.getVoices().filter(function (v) { return /^en/i.test(v.lang); })) || [];
  var ais = ['claude', 'gemini', 'openai'].filter(function (i) { return connKey(i); });
  return '<h2>Your guide</h2><div class="card gd-set"><p class="small">At World Heritage sites on your trips, your guide shows you round and reads the tour aloud. It downloads by itself on Wi-Fi, so it works with no signal.</p>'
    + '<div class="gd-pick">' + ['jasper', 'celeste'].map(function (p) {
      return '<label class="gd-opt' + (g.persona === p ? ' on' : '') + '"><input type="radio" name="gdPersona" value="' + p + '"' + (g.persona === p ? ' checked' : '') + '><span class="gd-face">' + (p === 'jasper' ? '🎩' : '🌙') + '</span><b>' + h(g.names[p]) + '</b><small>' + (p === 'jasper' ? 'A calm, dry-witted English gentleman' : 'A cool, elegant Englishwoman') + '</small></label>';
    }).join('') + '</div>'
    + '<label class="field"><span>Your guide\'s name</span><input id="gdName" value="' + h(g.names[g.persona]) + '" maxlength="24"></label>'
    + '<label class="field"><span>Voice</span><select id="gdVoice"><option value="">The best British voice on this phone</option>' + vs.map(function (v) { return '<option value="' + h(v.voiceURI) + '"' + (g.voice === v.voiceURI ? ' selected' : '') + '>' + h(v.name) + ' (' + h(v.lang) + ')</option>'; }).join('') + '</select></label>'
    + (connKey('gemini') || connKey('openai') ? '<label class="field"><span>Tours read in</span><select id="gdRec">'
        + (connKey('gemini') ? '<option value="gemini"' + (recorder() === 'gemini' ? ' selected' : '') + '>Gemini\'s natural voice (about 2 MB a minute)</option>' : '')
        + (connKey('openai') && Date.now() < Date.UTC(2027, 0, 6) ? '<option value="openai"' + (recorder() === 'openai' ? ' selected' : '') + '>ChatGPT\'s natural voice (until 6 January 2027)</option>' : '')
        + '<option value="phone"' + (!recorder() ? ' selected' : '') + '>The phone\'s own voice (nothing to download)</option></select></label>' : '')
    + (connKey('gemini') ? '<label class="field"><span>' + h(g.names[g.persona]) + '\'s voice with Gemini</span><select id="gdGem">' + GEM_VOICES[g.persona === 'jasper' ? 'male' : 'female'].map(function (v) { return '<option' + (geminiVoice(g.persona) === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select></label>' : '')
    + '<p class="row-btns"><button class="btn ghost small" id="gdHear">▶ Hear ' + h(g.names[g.persona]) + '</button> <button class="btn small" data-act="guides-now">⬇ Download tours now</button></p><p class="small" id="gdHearNote" hidden></p>'
    + '<p class="small" id="gdCount"></p>'
    + (ais.length > 1 ? '<label class="field"><span>Tours written by</span><select id="gdAI">' + ais.map(function (i) { return '<option value="' + i + '"' + (aiChosen() === i ? ' selected' : '') + '>' + AI[i].name + '</option>'; }).join('') + '</select></label>'
      : ais.length ? '<p class="small">Tours are written by ' + AI[ais[0]].name + ', with your key.</p>' : '<p class="small">Free tours come from Wikipedia. Link Claude, Gemini or ChatGPT below for tours written in ' + h(g.names[g.persona]) + '\'s own words, and to ask questions.</p>')
    + '</div>';
}
function wireGuideSettings(redraw) {
  var g = guideSet();
  $$('input[name="gdPersona"]').forEach(function (r) { r.onchange = function () { g.persona = r.value; g.voice = ''; saveGuideSet(g); redraw(); }; });
  var n = $('#gdName'); if (n) n.onchange = function () { g.names[g.persona] = n.value.trim() || GUIDE_DEFAULTS.names[g.persona]; saveGuideSet(g); redraw(); };
  var v = $('#gdVoice'); if (v) v.onchange = function () { g.voice = v.value; saveGuideSet(g); };
  var a = $('#gdAI'); if (a) a.onchange = function () { g.ai = a.value; saveGuideSet(g); };
  var c = $('#gdCount'); if (c) DB.all('guides').then(function (l) { l = l.filter(function (x) { return x.free; }); c.textContent = l.length ? (l.length === 1 ? 'One tour' : l.length + ' tours') + ' on this phone, ready with no signal. Download tours now fetches them for all your trips to come.' : 'Download tours now fetches the tours for all your trips to come.'; }).catch(function () {});
  var r = $('#gdRec'); if (r) r.onchange = function () { g.rec = r.value; saveGuideSet(g); };
  var gm = $('#gdGem'); if (gm) gm.onchange = function () { g.gvoice = Object.assign({}, g.gvoice); g.gvoice[g.persona] = gm.value; saveGuideSet(g); };
  var hear = $('#gdHear'); if (hear) hear.onclick = function () {
    var line = g.persona === 'jasper' ? 'Good afternoon. I am ' + g.names.jasper + ', and I shall be your guide. Do mind the step.' : 'Hello. I\'m ' + g.names.celeste + '. Shall we begin? There is so much here worth seeing.';
    var id = recorder(), note = $('#gdHearNote');
    if (!id || !navigator.onLine) { say(line); return; }
    hear.disabled = true; hear.textContent = 'Recording a sample…';
    speakToBlob(id, line, g.persona).then(function (b) { hear.disabled = false; hear.textContent = '▶ Hear ' + g.names[g.persona]; playBlob(b); },
      function (e) { hear.disabled = false; hear.textContent = '▶ Hear ' + g.names[g.persona]; if (note) { note.hidden = false; note.textContent = AI[id].name + ' could not record: ' + e.message + ' The phone\'s own voice is used meanwhile.'; } say(line); });
  };
}
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = function () { var v = $('#gdVoice'); if (v && v.options.length < 2 && /#\/more/.test(location.hash)) route(); };
window.addEventListener('online', function () { setTimeout(function () { syncGuides(); }, 3000); });


/* ---------- the guide's own voice: recorded ahead in a natural voice, and talking live with Gemini ----------
   Recorded: with a Gemini key (or, until OpenAI retires its speech models in January 2027, a ChatGPT key), each part of a
   tour (welcome, every stop, farewell) is recorded once in the guide's voice when the tour downloads, and kept with it,
   so it plays with no signal: Gemini's speech comes as 24 kHz sound, kept at 16 kHz (about 2 MB a minute); ChatGPT's as
   MP3. A part whose words change is recorded again. Without either, the phone's own British voice reads it.
   Live: with a Gemini key and a signal, Talk to the guide opens a conversation by voice (the Gemini Live API, from the
   phone straight to Google): the microphone at 16 kHz in, the guide's voice at 24 kHz out, what both say written as
   captions, the guide stopping when interrupted. The guide knows the site, its stops and the nearest one to the
   traveller. Sessions last up to 15 minutes. */
var GEM_VOICES = { male: ['Charon', 'Sadaltager', 'Iapetus', 'Algenib', 'Rasalgethi', 'Orus'], female: ['Vindemiatrix', 'Despina', 'Achernar', 'Sulafat', 'Gacrux', 'Kore'] };
var OAI_VOICES = { jasper: 'fable', celeste: 'sage' };
function geminiVoice(persona) { var g = guideSet(); return (g.gvoice && g.gvoice[persona]) || (persona === 'jasper' ? 'Charon' : 'Vindemiatrix'); }
function accentLine(persona) {
  return persona === 'jasper' ? 'Speak English with a refined southern English accent (Received Pronunciation): a calm, warm, measured older gentleman, unhurried, with a hint of dry amusement.'
    : 'Speak English with a refined southern English accent (Received Pronunciation): a cool, elegant, softly spoken woman, poised and unhurried, with a quiet sense of wonder.';
}
/* which voice records the tours: the traveller's choice, else Gemini's, else ChatGPT's (while it lasts), else none */
function recorder() {
  var g = guideSet(), ok = function (i) { return connKey(i) && (i !== 'openai' || Date.now() < Date.UTC(2027, 0, 6)); };
  if (g.rec === 'phone') return '';
  if (g.rec && ok(g.rec)) return g.rec;
  return ok('gemini') ? 'gemini' : ok('openai') ? 'openai' : '';
}
function sigOf(s) { var x = 0; s = String(s); for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return (x >>> 0).toString(36) + s.length; }
function ttsModel(id, key) {
  var k = 'ws-tts-' + id, was = null; try { was = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) {}
  if (was && was.key === key.slice(-6) && Date.now() - was.at < 30 * 864e5) return Promise.resolve(was.m);
  var find = id === 'gemini'
    ? fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key)).then(aiJson).then(function (j) {
      var l = (j.models || []).filter(function (m) { return /tts/.test(m.name) && (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && !/lite|pro/.test(m.name); }).map(function (m) { return m.name.replace(/^models\//, ''); });
      return newest(l) || 'gemini-3.8-flash-tts'; })
    : fetch('https://api.openai.com/v1/models', { headers: aiHead('openai', key) }).then(aiJson).then(function (j) {
      var l = (j.data || []).map(function (m) { return m.id; }).filter(function (i) { return /tts/.test(i) && !/^tts-1/.test(i); });
      return l.indexOf('gpt-4o-mini-tts') >= 0 ? 'gpt-4o-mini-tts' : newest(l) || 'gpt-4o-mini-tts'; });
  return find.then(function (m) { try { localStorage.setItem(k, JSON.stringify({ m: m, key: key.slice(-6), at: Date.now() })); } catch (e) {} return m; });
}
function b64ToBytes(b) { var s = atob(b), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
function bytesToB64(a) { var s = '', n = 0x8000; for (var i = 0; i < a.length; i += n) s += String.fromCharCode.apply(null, a.subarray(i, i + n)); return btoa(s); }
/* 16-bit sound at one rate made into a WAV at another (Gemini's 24 kHz kept at 16 kHz: speech loses nothing) */
function pcmToWav(bytes, from, to) {
  var src = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2)), r = from / to, n = Math.floor(src.length / r), out = new Int16Array(n);
  for (var i = 0; i < n; i++) { var a = i * r, j = Math.floor(a), f = a - j; out[i] = j + 1 < src.length ? Math.round(src[j] * (1 - f) + src[j + 1] * f) : src[j]; }
  var buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = function (o, s) { for (var k = 0; k < s.length; k++) v.setUint8(o + k, s.charCodeAt(k)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, to, true); v.setUint32(28, to * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  new Int16Array(buf, 44).set(out);
  return new Blob([buf], { type: 'audio/wav' });
}
/* one part of a tour, spoken by the guide's natural voice: a Blob of sound */
function speakToBlob(id, text, persona) {
  var key = connKey(id);
  return ttsModel(id, key).then(function (model) {
    if (id === 'gemini') {
      return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: accentLine(persona) + ' Read the following aloud as a tour guide, exactly as written:\n\n' + text }] }],
          generationConfig: { responseModalities: ['AUDIO'], speechConfig: { languageCode: 'en-GB', voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice(persona) } } } } }) })
        .then(aiJson).then(function (j) {
          var parts = ((((j.candidates || [])[0] || {}).content || {}).parts || []).filter(function (p) { return p.inlineData && p.inlineData.data; });
          if (!parts.length) throw new Error('Gemini sent no sound back.');
          var all = parts.map(function (p) { return b64ToBytes(p.inlineData.data); }), len = all.reduce(function (a, b) { return a + b.length; }, 0), one = new Uint8Array(len), at = 0;
          all.forEach(function (b) { one.set(b, at); at += b.length; });
          var rate = +((parts[0].inlineData.mimeType || '').match(/rate=(\d+)/) || [0, 24000])[1];
          return pcmToWav(one, rate, 16000);
        });
    }
    return fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, aiHead('openai', key)),
      body: JSON.stringify({ model: model, voice: OAI_VOICES[persona], input: String(text).slice(0, 4000), instructions: accentLine(persona), response_format: 'mp3' }) })
      .then(function (r) { if (!r.ok) return aiJson(r); return r.blob(); });
  });
}
/* a tour's parts, each with the words it says */
function tourParts(g) {
  var set = guideSet(), ai = g.ai && g.ai.persona === set.persona ? g.ai : null, f = g.free || { stops: [] }, out = [];
  out.push({ k: 'intro', text: ai ? ai.intro : f.intro });
  (ai ? ai.stops : f.stops).forEach(function (x, i) { out.push({ k: String(i), text: x.title + '. ' + x.text }); });
  if (ai && ai.closing) out.push({ k: 'closing', text: ai.closing });
  return out.filter(function (p) { return p.text && p.text.trim(); });
}
/* each part recorded once in the guide's voice; a part already recorded with these words is kept */
function recordTour(g) {
  var id = recorder(), persona = guideSet().persona; if (!id || !navigator.onLine) return Promise.resolve(g);
  var who = id + '|' + persona + '|' + (id === 'gemini' ? geminiVoice(persona) : OAI_VOICES[persona]);
  var a = g.audio && g.audio.who === who ? g.audio : { who: who, parts: {} };
  return tourParts(g).reduce(function (p, part) {
    return p.then(function () {
      var sig = sigOf(part.text), had = a.parts[part.k];
      if (had && had.sig === sig) return;
      return speakToBlob(id, part.text, persona).then(function (b) { a.parts[part.k] = { sig: sig, blob: b }; }, function (e) { g.audioError = e.message; });
    });
  }, Promise.resolve()).then(function () { g.audio = a; return g; });
}
function recordedPart(g, k, text) {     // the recording of this part, if it says these words in this guide's voice
  var id = recorder(), persona = guideSet().persona; if (!g || !g.audio || !id) return null;
  var who = id + '|' + persona + '|' + (id === 'gemini' ? geminiVoice(persona) : OAI_VOICES[persona]);
  var p = g.audio.who === who && g.audio.parts[k];
  return p && p.sig === sigOf(text) && p.blob instanceof Blob ? p.blob : null;
}
var PLAYER = null;
function playBlob(b, done) {
  hush();
  var a = new Audio(URL.createObjectURL(b)); PLAYER = a; SPEAK.on = true;
  a.onended = function () { SPEAK.on = false; URL.revokeObjectURL(a.src); if (PLAYER === a) PLAYER = null; if (done) done(); };
  a.onerror = function () { SPEAK.on = false; if (done) done(); };
  a.play().catch(function () { SPEAK.on = false; if (done) done(); });
}
function sizeOf(g) { var n = 0; if (g && g.audio) Object.keys(g.audio.parts).forEach(function (k) { var b = g.audio.parts[k].blob; if (b && b.size) n += b.size; }); return n; }

/* ---- talking live with the guide (Gemini Live API) ---- */
var LIVE = null;
function liveModel(key) {
  var k = 'ws-live-gemini', was = null; try { was = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) {}
  if (was && was.key === key.slice(-6) && Date.now() - was.at < 30 * 864e5) return Promise.resolve(was.m);
  return fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key)).then(aiJson).then(function (j) {
    var l = (j.models || []).filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('bidiGenerateContent') >= 0 && /live/.test(m.name) && !/thinking/.test(m.name); }).map(function (m) { return m.name.replace(/^models\//, ''); });
    var m = l.filter(function (n) { return !/preview/.test(n); })[0] ? newest(l.filter(function (n) { return !/preview/.test(n); })) : newest(l);
    m = m || 'gemini-3.8-live';
    try { localStorage.setItem(k, JSON.stringify({ m: m, key: key.slice(-6), at: Date.now() })); } catch (e) {}
    return m;
  });
}
function liveSheet(s, g) {
  var sh = $('#sheet'), set = guideSet(), name = guideName(set), key = connKey('gemini');
  if (!key || !sh) return;
  hush();
  sh.innerHTML = '<div class="sheet-in live-sheet"><div class="lv-face ' + set.persona + '" id="lvFace"><span>' + (set.persona === 'jasper' ? '🎩' : '🌙') + '</span></div>'
    + '<h3>' + h(name) + '</h3><p class="small" id="lvState">Connecting…</p><div class="lv-cap" id="lvCap"></div>'
    + '<p class="row-btns lv-btns"><button class="btn ghost small" id="lvMute">🎙️ Mute</button> <button class="btn small" id="lvEnd">End</button></p>'
    + '<p class="small lv-note">A conversation with Gemini, with your own key: what you say goes to Google while you talk. Up to 15 minutes.</p></div>';
  sh.hidden = false;
  var state = function (t) { var e = $('#lvState'); if (e) e.textContent = t; };
  var cap = function (who, t, add) {
    var c = $('#lvCap'); if (!c) return;
    var last = c.lastElementChild;
    if (add && last && last.dataset.who === who) last.textContent += t; else { var p = document.createElement('p'); p.dataset.who = who; p.className = 'lv-' + who; p.textContent = t; c.appendChild(p); }
    c.scrollTop = c.scrollHeight;
  };
  var me = hereGet(), f = g && g.free, near = '';
  if (me && f && Date.now() - me.at < 30 * 60e3) {
    var all = [{ title: s.n, lat: f.lat, lon: f.lon }].concat(f.stops).filter(function (x) { return x.lat != null; }).sort(function (a, b) { return km(me, a) - km(me, b); });
    if (all[0]) near = ' The traveller is about ' + Math.round(km(me, all[0]) * 1000) + ' metres from ' + all[0].title + '.';
  }
  var system = guideSystem(s, f, set.persona) + ' ' + accentLine(set.persona) + ' This is a spoken conversation while the traveller walks round the site: keep each answer short and natural (a few sentences), offer to say more, and never read lists aloud.' + near
    + (g && g.ai ? ' Your written tour said: ' + g.ai.intro + ' ' + g.ai.stops.map(function (x) { return x.title + ': ' + x.text; }).join(' ') : '');
  var L = LIVE = { ws: null, mic: null, ctx: null, play: null, next: 0, srcs: [], muted: false, ended: false, timer: null, lock: null };
  var end = function (why) {
    if (L.ended) return; L.ended = true;
    try { L.ws && L.ws.close(); } catch (e) {}
    try { L.mic && L.mic.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { L.ctx && L.ctx.close(); } catch (e) {}
    try { L.play && L.play.close(); } catch (e) {}
    try { L.lock && L.lock.release(); } catch (e) {}
    clearTimeout(L.timer); if (LIVE === L) LIVE = null;
    if (why) state(why); else { sh.hidden = true; sh.innerHTML = ''; }
    var f2 = $('#lvFace'); if (f2) f2.classList.remove('talking', 'listening');
  };
  $('#lvEnd').onclick = function () { end(''); };
  $('#lvMute').onclick = function () { L.muted = !L.muted; this.textContent = L.muted ? '🎙️ Unmute' : '🎙️ Mute'; state(L.muted ? 'Muted: ' + name + ' cannot hear you' : 'Listening…'); };
  if (!navigator.onLine) { end('Talking needs a signal. The written tour works without one.'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { end('This browser cannot use the microphone.'); return; }
  var playPcm = function (b64) {          // the guide's voice, 24 kHz, each piece queued after the last
    if (!L.play) return;
    var bytes = b64ToBytes(b64), pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    var buf = L.play.createBuffer(1, pcm.length, 24000), ch = buf.getChannelData(0);
    for (var i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    var src = L.play.createBufferSource(); src.buffer = buf; src.connect(L.play.destination);
    var t = Math.max(L.play.currentTime + 0.05, L.next); src.start(t); L.next = t + buf.duration; L.srcs.push(src);
    src.onended = function () { L.srcs = L.srcs.filter(function (x) { return x !== src; }); if (!L.srcs.length) { var fc = $('#lvFace'); if (fc) fc.classList.remove('talking'); state(L.muted ? 'Muted' : 'Listening…'); } };
    var fc = $('#lvFace'); if (fc) fc.classList.add('talking'); state(name + ' is speaking… (just talk to interrupt)');
  };
  var stopVoice = function () { L.srcs.forEach(function (x) { try { x.stop(); } catch (e) {} }); L.srcs = []; L.next = 0; };
  Promise.all([navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), liveModel(key)]).then(function (r) {
    if (L.ended) { r[0].getTracks().forEach(function (t) { t.stop(); }); return; }
    L.mic = r[0];
    L.play = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    L.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { L.lock = w; }).catch(function () {});
    var ws = L.ws = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key));
    ws.onopen = function () {
      ws.send(JSON.stringify({ setup: { model: 'models/' + r[1],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice(set.persona) } } } },
        systemInstruction: { parts: [{ text: system }] }, inputAudioTranscription: {}, outputAudioTranscription: {} } }));
    };
    ws.onmessage = function (ev) {
      (typeof ev.data === 'string' ? Promise.resolve(ev.data) : ev.data.text ? ev.data.text() : Promise.resolve(new TextDecoder().decode(ev.data))).then(function (t) {
        var m = {}; try { m = JSON.parse(t); } catch (e) { return; }
        if (m.setupComplete) {
          state('Listening…'); startMic();
          ws.send(JSON.stringify({ realtimeInput: { text: 'Greet me in a sentence or two, as my guide, and ask what I would like to know about ' + s.n + '.' } }));
          L.timer = setTimeout(function () { end('Our 15 minutes are up. Tap Talk again to carry on.'); }, 15 * 60e3);
        }
        var c = m.serverContent;
        if (c) {
          if (c.interrupted) stopVoice();
          ((c.modelTurn && c.modelTurn.parts) || []).forEach(function (p) { if (p.inlineData && p.inlineData.data && /audio/.test(p.inlineData.mimeType || 'audio')) playPcm(p.inlineData.data); });
          if (c.inputTranscription && c.inputTranscription.text) cap('you', c.inputTranscription.text, true);
          if (c.outputTranscription && c.outputTranscription.text) cap('guide', c.outputTranscription.text, true);
          if (c.turnComplete) { var cc = $('#lvCap'); if (cc) cc.appendChild(Object.assign(document.createElement('span'), { className: 'lv-turn' })); }
        }
        if (m.goAway) state('The session is ending soon.');
      });
    };
    ws.onerror = function () { if (!L.ended) state('The connection to Gemini failed.'); };
    ws.onclose = function (ev) {
      if (L.ended) return;
      var why = ev.reason || '';
      end(/api key|permission|unauthori[sz]ed/i.test(why) ? 'Gemini did not accept your key. Check it in Connections.' : why ? 'Gemini ended the conversation: ' + why.slice(0, 160) : 'The conversation ended.');
    };
    function startMic() {                 // the microphone, 16 kHz 16-bit, sent a tenth of a second at a time
      var src = L.ctx.createMediaStreamSource(L.mic), rate = L.ctx.sampleRate, keep = [], keepN = 0;
      var proc = L.ctx.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = function (e) {
        if (L.ended || L.muted || ws.readyState !== 1) return;
        var x = e.inputBuffer.getChannelData(0), ratio = rate / 16000, n = Math.floor(x.length / ratio), out = new Int16Array(n);
        for (var i = 0; i < n; i++) { var a = Math.floor(i * ratio), b = Math.min(x.length, Math.floor((i + 1) * ratio)), sum = 0; for (var k = a; k < b; k++) sum += x[k]; var v = sum / Math.max(1, b - a); out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767))); }
        keep.push(out); keepN += n;
        if (keepN >= 1600) {
          var all = new Int16Array(keepN), at = 0; keep.forEach(function (c) { all.set(c, at); at += c.length; }); keep = []; keepN = 0;
          ws.send(JSON.stringify({ realtimeInput: { audio: { data: bytesToB64(new Uint8Array(all.buffer)), mimeType: 'audio/pcm;rate=16000' } } }));
        }
      };
      src.connect(proc); proc.connect(L.ctx.destination);
      var fc = $('#lvFace'); if (fc) fc.classList.add('listening');
    }
  }, function (e) {
    end(e && e.name === 'NotAllowedError' ? 'The microphone is off for Wayshelf. Allow it in your phone\'s settings to talk to ' + name + '.' : (e && e.message) || 'The microphone could not be used.');
  });
}


/* ---------- What am I looking at? A photo from the camera, and the guide says what it is ----------
   With the traveller's own Claude, Gemini or ChatGPT key and a signal: the phone's camera opens, the picture (made
   small on the phone first) goes with what the guide knows (the site and its stops, or the day's place, and roughly
   where the traveller is) to the AI the traveller chose, and the answer comes back in the guide's own words, read aloud.
   The picture can be kept with the trip's photos, and the site's in the passport. Nothing else is kept or sent. */
function lookAsk(id, system, text, jpeg64) {
  var k = connKey(id);
  return aiModel(id, k).then(function (model) {
    if (id === 'claude') return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, aiHead('claude', k)),
      body: JSON.stringify({ model: model, max_tokens: 900, system: system, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg64 } }, { type: 'text', text: text }] }] }) })
      .then(aiJson).then(function (j) { return (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join(''); });
    if (id === 'gemini') return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(k), { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: jpeg64 } }, { text: text }] }], generationConfig: { maxOutputTokens: 1200 } }) })
      .then(aiJson).then(function (j) { var c = (j.candidates || [])[0]; return c && c.content ? (c.content.parts || []).map(function (p) { return p.text || ''; }).join('') : ''; });
    return fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, aiHead('openai', k)),
      body: JSON.stringify({ model: model, messages: [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text: text }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + jpeg64 } }] }] }) })
      .then(aiJson).then(function (j) { var c = (j.choices || [])[0]; return c && c.message ? c.message.content || '' : ''; });
  });
}
function blobToB64(b) { return blobToData(b).then(function (d) { return String(d).split(',')[1] || ''; }); }
/* where: {site (a World Heritage site, with its guide's material), place, cc, tripId} */
function lookSheet(where) {
  var sh = $('#sheet'), set = guideSet(), name = guideName(set), id = aiChosen();
  if (!sh) return;
  hush();
  if (!id) { sh.innerHTML = '<div class="sheet-in"><h3>📷 What am I looking at?</h3><p>Link Claude, Gemini or ChatGPT in <a href="#/more">More › Connections</a>, and ' + h(name) + ' can tell you what you are looking at from a photo.</p><button class="link" id="lkClose">Close</button></div>'; sh.hidden = false; $('#lkClose').onclick = function () { sh.hidden = true; }; return; }
  if (!navigator.onLine) { toast('What am I looking at needs a signal'); return; }
  new Promise(function (ok) {      // the camera itself, where the phone offers it; else the photo library
    var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment');
    i.onchange = function () { ok(Array.prototype.slice.call(i.files || [])); }; i.click();
  }).then(function (files) {
    var f = files && files[0]; if (!f) return;
    sh.innerHTML = '<div class="sheet-in look-sheet"><h3>📷 What am I looking at?</h3><img class="lk-pic" id="lkPic" alt=""><div class="gd-who lk-who"><span class="gd-face">' + (set.persona === 'jasper' ? '🎩' : '🌙') + '</span><span><b>' + h(name) + '</b><br><small id="lkState">Having a look…</small></span>'
      + '<button class="btn small" id="lkPlay" hidden>▶ Listen</button></div><div class="prose" id="lkSay"></div>'
      + '<div class="col-add" id="lkMore" hidden><input id="lkQ" placeholder="Ask more about it" autocomplete="off"><button class="btn small" id="lkGo">Ask</button></div>'
      + '<p class="row-btns" id="lkKeep" hidden></p><p class="small">Looked at by ' + h(AI[id].name) + ' with your own key. AI can be wrong: check signs and notices.</p><button class="link" id="lkClose">Close</button></div>';
    sh.hidden = false;
    $('#lkClose').onclick = function () { hush(); sh.hidden = true; sh.innerHTML = ''; };
    return shrink(f, 1280).then(function (small) {
      $('#lkPic').src = URL.createObjectURL(small);
      var me = hereGet(), here = me && Date.now() - me.at < 30 * 60e3 ? ' The traveller\'s phone puts them at ' + me.lat.toFixed(5) + ', ' + me.lon.toFixed(5) + (me.place ? ' (' + me.place + ')' : '') + '.' : '';
      var gd = where.guide, near = '';
      if (me && gd && gd.free) {
        var all = [{ title: where.site.n, lat: gd.free.lat, lon: gd.free.lon }].concat(gd.free.stops).filter(function (x) { return x.lat != null; }).sort(function (a, b) { return km(me, a) - km(me, b); });
        if (all[0]) near = ' The nearest place on the tour is ' + all[0].title + ', about ' + Math.round(km(me, all[0]) * 1000) + ' metres away.';
      }
      var system = (where.site ? guideSystem(where.site, gd && gd.free, set.persona) : 'You are ' + name + ', a personal tour guide in the Wayshelf travel app, ' + PERSONAS[set.persona].style + ' The traveller is in ' + (where.place || landName(where.cc || '')) + ' today.')
        + here + near + ' The traveller has just taken a photo and asks what they are looking at. Identify it as precisely as you honestly can (building, part of a building, artwork, plant, food, sign...), say how sure you are, then tell them its story in your own voice, briefly: 80 to 140 words, written for the ear. If a sign or label is in another language, translate it. If you cannot tell, say what it might be and what would help (a sign, another angle).';
      var chat = [];
      return blobToB64(small).then(function (b64) {
        return lookAsk(id, system, 'What am I looking at?', b64).then(function (answer) {
          chat.push({ role: 'user', content: 'What am I looking at? (a photo the traveller took: ' + (where.site ? 'at ' + where.site.n : 'in ' + (where.place || '')) + ')' }, { role: 'assistant', content: answer });
          var st = $('#lkState'); if (st) st.textContent = 'Here is what I see';
          $('#lkSay').innerHTML = paras(answer);
          var speak = function () {
            var rid = recorder();
            if (rid && navigator.onLine) { $('#lkPlay').textContent = '…'; speakToBlob(rid, answer, set.persona).then(function (b) { $('#lkPlay').textContent = '▶ Listen'; playBlob(b); }, function () { $('#lkPlay').textContent = '▶ Listen'; say(answer); }); }
            else say(answer);
          };
          $('#lkPlay').hidden = false; $('#lkPlay').onclick = function () { if (SPEAK.on) { hush(); this.textContent = '▶ Listen'; } else speak(); };
          speak();
          $('#lkMore').hidden = false;
          var go = function () {
            var q = ($('#lkQ').value || '').trim(); if (!q) return; $('#lkQ').value = '';
            $('#lkSay').insertAdjacentHTML('beforeend', '<p class="gd-q">' + h(q) + '</p><p class="gd-a" id="lkWait">…</p>');
            chat.push({ role: 'user', content: q });
            aiAsk(id, system + ' Answer follow-up questions briefly (under 100 words).', chat, false).then(function (r) { chat.push({ role: 'assistant', content: r.text }); var w = $('#lkWait'); if (w) { w.removeAttribute('id'); w.innerHTML = paras(r.text); } say(r.text); },
              function (e) { chat.pop(); var w = $('#lkWait'); if (w) { w.removeAttribute('id'); w.textContent = e.message; } });
          };
          $('#lkGo').onclick = go; $('#lkQ').onkeydown = function (e) { if (e.key === 'Enter') go(); };
          // keep the picture: with the trip's photos, and the site's in the passport
          if (where.tripId) {
            $('#lkKeep').hidden = false;
            $('#lkKeep').innerHTML = '<button class="btn ghost small" id="lkSave">📥 Keep this photo</button>';
            $('#lkSave').onclick = function () {
              var b = this; b.disabled = true;
              var pid = uid('p');
              DB.put('photos', { id: pid, blob: small }).then(function () {
                return Promise.resolve().then(function () {
                  return DB.get('trips', where.tripId).then(function (t) { if (!t) return; t.myPhotos = (t.myPhotos || []).concat([pid]); return DB.put('trips', t); }).then(function () {
                    if (!where.site) return; return myPassport().then(function (pp) { if (!pp) return; pp.pics = pp.pics || {}; pp.pics[where.site.id] = (pp.pics[where.site.id] || []).concat([pid]); return savePassport(pp); });
                  });
                });
              }).then(function () { b.textContent = '✓ Kept with your trip' + (where.site ? ' and the site' : ''); }, function () { b.disabled = false; toast('It could not be kept'); });
            };
          }
        });
      });
    }).catch(function (e) { var st = $('#lkState'); if (st) st.textContent = (e && e.message) || 'It could not be looked at just now.'; });
  });
}

/* the camera from a trip under way: at a World Heritage site of the trip when the traveller is there, else the day's place */
function lookFromTrip(t) {
  var days = (t.days || []).filter(function (d) { return validDate(d.date) && d.date <= today(); }), d = days.pop(), g = d && dayGeo(t, d), me = hereGet();
  var where = { tripId: t.id, place: d ? placeOf(t, d) : t.destination, cc: ccOf(g) };
  return tripSites(t).then(function (ss) {
    var p = me && Date.now() - me.at < 30 * 60e3 ? me : g;
    return Promise.all(ss.map(function (s) { return getGuide(s.id); })).then(function (gs) {
      var best = null, bd = 3;
      ss.forEach(function (s, i) { var f = gs[i] && gs[i].free; [s].concat(f ? [f].concat(f.stops) : []).forEach(function (q) { if (p && q && q.lat != null && km(p, q) < bd) { bd = km(p, q); best = i; } }); });
      if (best !== null) { where.site = ss[best]; where.guide = gs[best]; }
      lookSheet(where);
    });
  }).catch(function () { lookSheet(where); });
}
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-look]'); if (!b) return;
  DB.get('trips', b.getAttribute('data-look')).then(function (t) { if (t) lookFromTrip(t); });
});

/* ---------- connections: optional services a traveller links with their own key (More, Connections) ----------
   Wayshelf is free and needs no account, so a service that wants one is the traveller's own: they sign up, paste their
   key here, and it stays on this phone (localStorage "ws-key-<id>"), sent only with that service's own questions. Each
   entry says what it adds, how to get a key and how to check it; a new service is one more entry. */
var CONNECTIONS = [
  { id: 'flightaware', icon: '✈️', name: 'FlightAware', adds: 'Live flight status in What\'s next: the gate, terminal, delays and baggage belt for each flight on the day it flies.',
    how: 'Sign up for the free <b>Personal</b> tier of FlightAware AeroAPI. It asks for a card, but up to $5 of lookups a month are free, more than a traveller\'s own flights use. Then copy your key from <b>My AeroAPI › API Keys</b>.',
    signup: 'https://www.flightaware.com/aeroapi/', test: function (key) { return flightStatus('BA1', today(), key, true); },
    without: 'Without it, each flight still has a ✈️ Live status link to its page on FlightAware.' },
  { id: 'gemini', icon: '✨', name: 'Gemini', adds: 'Your guide\'s tours of World Heritage sites written in its own words, and questions answered as you go.',
    how: 'Make a free key in <b>Google AI Studio</b> (Get API key). Google gives a free allowance each day; heavy use may need billing turned on.',
    signup: 'https://aistudio.google.com/apikey', test: function (key) { return AI.gemini.models(key); } },
  { id: 'claude', icon: '🟠', name: 'Claude', adds: 'Your guide\'s tours of World Heritage sites written in its own words, and questions answered as you go.',
    how: 'Make a key in the <b>Anthropic Console</b> (Settings › API keys). It needs a little credit added; a tour costs a few pence.',
    signup: 'https://console.anthropic.com/settings/keys', test: function (key) { return AI.claude.models(key); } },
  { id: 'openai', icon: '💬', name: 'ChatGPT', adds: 'Your guide\'s tours of World Heritage sites written in its own words, and questions answered as you go.',
    how: 'Make a key on the <b>OpenAI platform</b> (API keys). It needs a little credit added; a tour costs a few pence. (A ChatGPT Plus subscription does not include it.)',
    signup: 'https://platform.openai.com/api-keys', test: function (key) { return AI.openai.models(key); } }
];
function connKey(id) { try { return localStorage.getItem('ws-key-' + id) || ''; } catch (e) { return ''; } }
function setConnKey(id, k) { try { if (k) localStorage.setItem('ws-key-' + id, k); else localStorage.removeItem('ws-key-' + id); localStorage.removeItem('ws-model-' + id); } catch (e) {} if (k && AI[id]) setTimeout(function () { syncGuides(true); }, 500); }
function connectionsHTML() {
  return '<h2>Connections</h2><div class="card conns"><p class="small">Optional extras from other services. Each needs your own free account with them: your key stays on this phone and is sent only with that service\'s own lookups.</p>'
    + CONNECTIONS.filter(function (c) { return c.id !== 'flightaware' || hasServer(); }).map(function (c) {
      var k = connKey(c.id);
      return '<section class="conn" data-conn="' + c.id + '"><h3>' + c.icon + ' ' + h(c.name) + (k ? ' <span class="chip booked">Linked</span>' : '') + '</h3><p>' + h(c.adds) + '</p>'
        + (k ? '<p class="small">Linked with your key ending <b>' + h(k.slice(-4)) + '</b>.</p><p class="row-btns"><button class="btn ghost small" data-conn-test="' + c.id + '">Check it works</button> <button class="link danger" data-conn-off="' + c.id + '">Remove the key</button></p>'
          : '<p class="small">' + c.how + ' <a href="' + h(c.signup) + '" target="_blank" rel="noopener">Sign up ›</a></p>'
            + '<div class="col-add"><input type="password" autocomplete="off" spellcheck="false" placeholder="Paste your ' + h(c.name) + ' key" data-conn-key="' + c.id + '"><button class="btn small" data-conn-save="' + c.id + '">Link</button></div>'
            + (c.without ? '<p class="small">' + h(c.without) + '</p>' : ''))
        + '<p class="small conn-note" data-conn-note="' + c.id + '" hidden></p></section>';
    }).join('') + '</div>';
}
function wireConnections(redraw) {
  function note(id, msg, bad) { var n = $('[data-conn-note="' + id + '"]'); if (n) { n.hidden = false; n.className = 'small conn-note' + (bad ? ' bad' : ' good'); n.innerHTML = msg; } }
  function check(c, key) {
    note(c.id, 'Checking…');
    return c.test(key).then(function () { note(c.id, '✓ ' + h(c.name) + ' answered: it works.'); return true; },
      function (e) { note(c.id, h(e && e.message || 'It did not work.'), true); return false; });
  }
  $$('[data-conn-save]').forEach(function (b) {
    b.onclick = function () {
      var c = CONNECTIONS.filter(function (x) { return x.id === b.dataset.connSave; })[0], inp = $('[data-conn-key="' + c.id + '"]'), k = (inp.value || '').trim();
      if (!k) { inp.focus(); return; }
      check(c, k).then(function (ok) { if (ok) { setConnKey(c.id, k); redraw(); } });
    };
  });
  $$('[data-conn-test]').forEach(function (b) { b.onclick = function () { var c = CONNECTIONS.filter(function (x) { return x.id === b.dataset.connTest; })[0]; check(c, connKey(c.id)); }; });
  $$('[data-conn-off]').forEach(function (b) { b.onclick = function () { if (confirm('Remove your key from this phone? You can paste it again at any time.')) { setConnKey(b.dataset.connOff, ''); redraw(); } }; });
}

/* ---------- flights: a Live status link for every flight, and with a FlightAware key the gate, delay and belt ---------- */
function flightNumber(it) {        // "UX55", "BA2156": from the flight's legs and lines, then its title
  var sure = (it.legs || []).map(function (l) { return l.flight; })
    .concat((it.facts || []).filter(function (f) { return /flight/i.test(f[0] || ''); }).map(function (f) { return f[1]; }));
  var all = sure.concat([it.title, it.when]);
  for (var i = 0; i < all.length; i++) {
    var s = String(all[i] || '').toUpperCase(), m = s.match(/\b([A-Z]{2})\s?(\d{1,4})\b/) || (i < sure.length ? s.match(/\b([A-Z]\d|\d[A-Z])\s?(\d{1,4})\b/) : null);
    if (m) return m[1] + m[2];
  }
  return '';
}
function liveLink(no) { return 'https://www.flightaware.com/live/flight/' + encodeURIComponent(no); }
var FLIGHT_SEEN = {};
/* the flight's status from FlightAware, through flight.php with the traveller's key (kept 10 minutes on the phone) */
function flightStatus(no, day, key, fresh) {
  var k = no + '|' + day, was = FLIGHT_SEEN[k];
  if (!fresh && was && Date.now() - was.at < 10 * 60e3) return Promise.resolve(was.f);
  if (!navigator.onLine) return Promise.reject(new Error('No signal just now.'));
  return fetch('flight.php?f=' + encodeURIComponent(no) + '&d=' + encodeURIComponent(day || ''), { cache: 'no-store', headers: { 'X-Wayshelf-Key': key } })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); }, function () { throw new Error('The website could not be reached just now.'); })
    .then(function (x) {
      if (x.ok && x.j.flight) { FLIGHT_SEEN[k] = { at: Date.now(), f: x.j.flight }; return x.j.flight; }
      if (x.status === 404 && x.j.error === 'none') { if (fresh) return null; throw new Error(x.j.why || 'FlightAware has no such flight that day.'); }
      throw new Error(x.j.error === 'key' ? 'FlightAware did not accept that key. Check you copied all of it.' : x.j.why || x.j.error || 'FlightAware could not answer just now.');
    });
}
function clockAt(isoTime, tz) {
  if (!isoTime) return '';
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hour: '2-digit', minute: '2-digit' }).format(new Date(isoTime)); } catch (e) { return ''; }
}
function flightLine(f) {
  var o = f.out || {}, i = f.in || {}, tzO = f.from && f.from.tz, tzI = f.to && f.to.tz;
  var late = f.delay_out != null ? Math.round(f.delay_out / 60) : null, lateIn = f.delay_in != null ? Math.round(f.delay_in / 60) : null;
  var cls = f.cancelled ? 'bad' : (late || 0) >= 15 || (lateIn || 0) >= 15 ? 'warn' : 'good';
  var said = f.cancelled ? 'Cancelled' : f.diverted ? 'Diverted' : f.status || (late >= 15 ? 'Delayed' : 'On time');
  var dep = o.actual ? 'Left ' + clockAt(o.actual, tzO) : o.est && o.est !== o.sched ? 'Now leaves ' + clockAt(o.est, tzO) + ' <s>' + clockAt(o.sched, tzO) + '</s>' : o.sched ? 'Leaves ' + clockAt(o.sched, tzO) : '';
  var arr = i.actual ? 'Landed ' + clockAt(i.actual, tzI) : i.est ? 'Due ' + clockAt(i.est, tzI) + (i.sched && i.est !== i.sched ? ' <s>' + clockAt(i.sched, tzI) + '</s>' : '') : i.sched ? 'Due ' + clockAt(i.sched, tzI) : '';
  var at = function (t, g) { return [t ? 'Terminal ' + h(t) : '', g ? 'Gate <b>' + h(g) + '</b>' : ''].filter(Boolean).join(' · '); };
  return '<div class="fl-live ' + cls + '"><p class="fl-said">' + h(said) + (late >= 5 && !o.actual ? ' · ' + late + ' min late' : '') + '</p>'
    + '<p>🛫 ' + h((f.from && (f.from.city || f.from.code)) || '') + ': ' + dep + (at(f.terminal_out, f.gate_out) ? ' · ' + at(f.terminal_out, f.gate_out) : '') + '</p>'
    + '<p>🛬 ' + h((f.to && (f.to.city || f.to.code)) || '') + ': ' + arr + (at(f.terminal_in, f.gate_in) ? ' · ' + at(f.terminal_in, f.gate_in) : '') + (f.baggage ? ' · Bags: belt <b>' + h(f.baggage) + '</b>' : '') + '</p>'
    + (f.progress > 0 && f.progress < 100 ? '<div class="fl-bar"><i style="width:' + f.progress + '%"></i></div>' : '')
    + '<p class="small">From FlightAware · ' + h(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) + '</p></div>';
}
function fillFlights(root) {
  var key = connKey('flightaware'); if (!key || !hasServer()) return;
  $$('[data-flight]', root || document).forEach(function (el) {
    el.innerHTML = '<p class="small">Looking up ' + h(el.dataset.flight) + ' on FlightAware…</p>';
    flightStatus(el.dataset.flight, el.dataset.day, key).then(function (f) { el.innerHTML = f ? flightLine(f) : ''; },
      function (e) { el.innerHTML = '<p class="small">' + h(e.message) + '</p>'; });
  });
}
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-news]'); if (!b) return;
  DB.get('trips', b.getAttribute('data-news')).then(function (t) { if (t) newsSheet(t); });
});

/* ---------- the views ---------- */
var view = $('#view');
function show(html, after) {
  view.innerHTML = html; fillPhotos(view);
  if (after) after();
  fillHere(); fillFlights(view);
}
function owner() { try { return localStorage.getItem('ws-owner') || ''; } catch (e) { return ''; } }

/* ---------- the brand: header, credits, tabs ---------- */
var SWOOSH = '<svg class="swoosh" viewBox="0 0 150 8" preserveAspectRatio="none" aria-hidden="true"><path d="M2 3 Q75 9 148 2" fill="none" stroke="#DAA94D" stroke-width="2.4" stroke-linecap="round"/></svg>';
function brandbar() {
  return '<header class="brandbar"><div class="in"><img class="mark" src="icons/symbol-480.png" alt=""><div><div class="wordmark">Way<b>shelf</b></div>' + SWOOSH
    + '<div class="tagline">Your life library</div></div>' + avatarHTML() + '</div></header><div id="herebar" class="herebar" hidden></div>';
}
/* ---------- here and now, under the header: where the phone is, its local time and weather, and the money there in the
   traveller's home currency. Only once they say so (the phone then asks for its location); kept for half an hour.
   The place from OpenStreetMap (Nominatim), the weather and time zone from Open-Meteo, the rates from ExchangeRate-API
   (open.er-api.com, daily, credited in the converter) */
var CUR = (function () {   // each country's currency (ISO 3166 -> ISO 4217)
  var o = {};
  ('AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AQ:USD AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF '
  + 'BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL BS:BSD BT:BTN BV:NOK BW:BWP BY:BYN BZ:BZD CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF '
  + 'CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CW:XCG CX:AUD CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EC:USD '
  + 'EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK '
  + 'GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GS:GBP GT:GTQ GU:USD GW:XOF GY:GYD HK:HKD HM:AUD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR IL:ILS IM:GBP IN:INR '
  + 'IO:USD IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK '
  + 'LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT '
  + 'MO:MOP MP:USD MQ:EUR MR:MRU MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR '
  + 'NR:AUD NU:NZD NZ:NZD OM:OMR PA:USD PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PN:NZD PR:USD PS:ILS PT:EUR PW:USD PY:PYG QA:QAR RE:EUR RO:RON '
  + 'RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SH:SHP SI:EUR SJ:NOK SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD '
  + 'SX:XCG SY:SYP SZ:SZL TC:USD TD:XAF TF:EUR TG:XOF TH:THB TJ:TJS TK:NZD TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX '
  + 'UM:USD US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND VU:VUV WF:XPF WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG').split(' ')
    .forEach(function (p) { var k = p.split(':'); o[k[0]] = k[1]; });
  return o;
})();
function hereState() { try { return localStorage.getItem('ws-here-on') || ''; } catch (e) { return ''; } }   // '1' on, '0' not wanted
function hereGet() { try { return JSON.parse(localStorage.getItem('ws-here') || 'null'); } catch (e) { return null; } }
function homeCurrency() { return CUR[(PP && PP.home) || ''] || ''; }
function money(n, cur) {
  try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, maximumFractionDigits: n >= 100 ? 0 : 2 }).format(n); } catch (e) { return n.toFixed(2) + ' ' + cur; }
}
function rates(base) {             // the day's rates from the home currency, kept for 12 hours
  var key = 'ws-rates-' + base, c = null;
  try { c = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  if (c && Date.now() - c.at < 12 * 3600e3) return Promise.resolve(c);
  return fetch('https://open.er-api.com/v6/latest/' + base).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || j.result !== 'success') return c;
    var v = { at: Date.now(), base: base, rates: j.rates, when: j.time_last_update_utc };
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
    return v;
  }).catch(function () { return c; });
}
var hereBusy = false, hereTick = null;
function fillHere() {
  var el = $('#herebar'); if (!el) return;
  var st = hereState(), x = hereGet();
  if (st === '0') { el.hidden = true; return; }
  if (st !== '1') {
    el.innerHTML = '<button class="here-ask" id="hereAsk">📍 Show the local time, weather and money where you are</button><button class="here-x" id="hereNo" aria-label="Not now">×</button>';
    el.hidden = false;
    $('#hereAsk').onclick = function () { try { localStorage.setItem('ws-here-on', '1'); } catch (e) {} el.innerHTML = '<span class="here-wait">📍 Finding where you are…</span>'; refreshHere(); };
    $('#hereNo').onclick = function () { try { localStorage.setItem('ws-here-on', '0'); } catch (e) {} el.hidden = true; };
    return;
  }
  if (x) drawHere(el, x); else el.innerHTML = '<span class="here-wait">📍 Finding where you are…</span>', el.hidden = false;
  if (!x || Date.now() - x.at > 30 * 60e3) refreshHere();
}
function refreshHere() {
  if (hereBusy || !navigator.geolocation || !navigator.onLine) return;
  hereBusy = true;
  navigator.geolocation.getCurrentPosition(function (pos) {
    var lat = pos.coords.latitude, lon = pos.coords.longitude, old = hereGet();
    var same = old && old.place && km(old, { lat: lat, lon: lon }) < 5;
    var placeP = same ? Promise.resolve({ place: old.place, cc: old.cc }) :
      fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&lat=' + lat + '&lon=' + lon).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
        var a = (j && j.address) || {};
        return { place: a.city || a.town || a.village || a.municipality || a.county || a.state || '', cc: String(a.country_code || '').toUpperCase() };
      }).catch(function () { return { place: '', cc: old ? old.cc : '' }; });
    var wxP = fetch('https://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code&timezone=auto&latitude=' + lat + '&longitude=' + lon)
      .then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    Promise.all([placeP, wxP]).then(function (r) {
      var x = { at: Date.now(), lat: lat, lon: lon, place: r[0].place, cc: r[0].cc, tz: (r[1] && r[1].timezone) || (old && old.tz) || '',
        temp: r[1] && r[1].current ? r[1].current.temperature_2m : null, code: r[1] && r[1].current ? r[1].current.weather_code : null };
      try { localStorage.setItem('ws-here', JSON.stringify(x)); } catch (e) {}
      hereBusy = false; var el = $('#herebar'); if (el) drawHere(el, x);
      guideArrival(x);
    });
  }, function (err) {
    hereBusy = false; var el = $('#herebar');
    if (el && !hereGet()) el.innerHTML = '<span class="here-wait">📍 ' + (err && err.code === 1 ? 'Location is off for Wayshelf. Allow it in your phone\'s settings to see the local time, weather and money.' : 'Could not find where you are just now.') + '</span>';
  }, { maximumAge: 10 * 60e3, timeout: 20000 });
}
function drawHere(el, x) {
  var wx = WX_CODES[x.code] || null, local = CUR[x.cc] || '', home = homeCurrency();
  el.innerHTML = '<span class="here-place">📍 ' + (x.cc ? flagOf(x.cc) + ' ' : '') + h(x.place || (x.cc ? landName(x.cc) : 'Here')) + '</span>'
    + (x.tz ? '<span class="here-time" data-tz="' + h(x.tz) + '">🕒 ' + clock(x.tz) + '</span>' : '')
    + (wx && x.temp != null ? '<span class="here-wx">' + wx[0] + ' ' + Math.round(x.temp) + '°C</span>' : '')
    + (local ? '<button class="here-cur" id="hereCur">💱 ' + (home && home !== local ? '<span id="hereRate">' + h(local) + '</span>' : h(local)) + '</button>' : '');
  el.hidden = false;
  clearInterval(hereTick);
  hereTick = setInterval(function () { var t = $('.here-time'); if (t) t.textContent = '🕒 ' + clock(t.dataset.tz); else clearInterval(hereTick); }, 30000);
  if (local && home && home !== local) rates(home).then(function (r) {
    var i = $('#hereRate'); if (!i || !r || !r.rates[local]) return;
    var per = r.rates[local];                      // local money for one of home: shown the way round that gives 1 or more
    i.textContent = per >= 1 ? money(1, home) + ' = ' + money(per, local) : money(1, local) + ' = ' + money(1 / per, home);
  });
  var b = $('#hereCur'); if (b) b.onclick = function () { converter(local, home); };
  arrival(el, x);
}
/* arriving in a country: a stamp a tap away, like a passport at the border. Asked once each arrival (not again until the
   phone is in another country), and not when a trip under way, or a stamp of the last few days, already has it. */
function arrival(el, x) {
  var handled = ''; try { handled = localStorage.getItem('ws-arrived') || ''; } catch (e) {}
  var mark = function () { try { localStorage.setItem('ws-arrived', x.cc); } catch (e) {} };
  if (!x.cc || handled === x.cc) return;
  Promise.all([myPassport(), DB.all('trips')]).then(function (r) {
    var me = r[0], home = me && me.home;
    if (!me || !home) return;                                   // no passport yet: nothing to stamp
    if (x.cc === home) { mark(); return; }                      // home: the next country abroad will be asked about
    var near = function (d) { return d && Math.abs((new Date(today()) - new Date(String(d).slice(0, 10))) / 864e5) <= 3; };
    var have = (me.visits || []).some(function (v) { return v.cc === x.cc && near(v.date); })
      || travels(r[1]).visits.some(function (v) { return v.cc === x.cc && v.seen && near(v.date || v.soon); })
      || travels(r[1]).visits.some(function (v) { return v.cc === x.cc && !v.seen && near(v.soon); });
    if (have) { mark(); return; }
    if (!document.body.contains(el)) return;
    var box = document.createElement('div'); box.className = 'here-stamp';
    box.innerHTML = '<span>🛂 Welcome to ' + flagOf(x.cc) + ' <b>' + h(landName(x.cc)) + '</b>!</span>'
      + '<button class="btn small" id="hereStamp">Stamp my passport</button><button class="here-x" id="hereStampNo" aria-label="Not this time">×</button>';
    el.appendChild(box);
    $('#hereStamp').onclick = function () {
      me.visits = (me.visits || []).concat([{ id: uid(), cc: x.cc, date: today(), note: x.place || '' }]);
      savePassport(me).then(function () { mark(); box.remove(); toast('Stamped: ' + landName(x.cc) + ' 🛂'); if (/^#\/passport/.test(location.hash)) route(); });
    };
    $('#hereStampNo').onclick = function () { mark(); box.remove(); };
  });
}
function converter(local, home) {   // the money here and at home, either way round
  var s = $('#sheet');
  rates(home || local).then(function (r) {
    var per = r && home && r.rates[local] ? r.rates[local] : null;
    s.innerHTML = '<div class="sheet-in pp-sheet"><h3>💱 ' + h(local) + (home && home !== local ? ' and ' + h(home) : '') + '</h3>'
      + (per ? '<label class="fld"><span>' + h(local) + ' (here)</span><input id="cvLocal" type="number" inputmode="decimal" value="' + (per >= 10 ? Math.round(per * 10) : 10) + '"></label>'
        + '<label class="fld"><span>' + h(home) + ' (home)</span><input id="cvHome" type="number" inputmode="decimal"></label>'
        + '<p class="small">Rates of ' + h(r.when ? new Date(r.when).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'today') + ', a guide only. <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a></p>'
        : '<p class="small">' + (home ? 'The rate could not be fetched just now.' : 'Choose your home country in your passport to see the money here in your own.') + '</p>')
      + '<button class="link" data-act="sheet-close">Close</button></div>';
    s.hidden = false;
    var a = $('#cvLocal'), b = $('#cvHome');
    if (!a) return;
    var round = function (n) { return Math.round(n * 100) / 100; };
    a.oninput = function () { b.value = a.value ? round(a.value / per) : ''; };
    b.oninput = function () { a.value = b.value ? round(b.value * per) : ''; };
    a.oninput();
  });
}
/* the traveller in the corner, like a profile picture: their passport photo or initials, a tap from their passport */
var PP = null;                    // the passport, kept to hand for the corner picture (filled by myPassport and savePassport)
function avatarHTML() {
  var name = (PP && PP.name) || owner(), photo = PP && PP.photo;
  var initials = (name || '').split(/\s+|&|\band\b/i).filter(Boolean).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase();
  return '<a class="avatar" id="avatar" href="#/passport" aria-label="Your traveller\'s passport' + (name ? ', ' + h(name) : '') + '" title="Your passport">'
    + (photo ? '<img src="' + h(photo) + '" alt="">' : initials ? '<span>' + h(initials) + '</span>' : '<span>📘</span>') + '</a>';
}
function refreshAvatar() { var a = $('#avatar'); if (a) a.outerHTML = avatarHTML(); }
/* The edition: this copy's own few touches, from edition.js (loaded before this file). The free Wayshelf's is empty; an
   edition for an adviser's clients (Tailorway's) sets its credits, the foot of a book's PDF, its address and its help:
     credits     HTML in place of "Made by Tailorway", at the foot of More and Trips (the licence and source still follow)
     pdfFooter   HTML added to the foot of a book's PDF
     appUrl      this copy's address, where links to it should go (otherwise wherever it is opened)
     sourceUrl   where its source code can be had (otherwise this repository)
     help        {contact, site, privacy}: put over the help's own (help.json)
   Everything else is the same code: the editions differ only in these. */
var ED = (typeof window !== 'undefined' && window.WAYSHELF_EDITION) || {};
/* The website's own helpers (news.php, flight.php, share.php, book.php) are there when Wayshelf is hosted with PHP. On a
   plain host, such as GitHub Pages, they are not: what needs them (local news, live flight status, sharing by link,
   shared books) is then not offered, and everything else works the same. Found out once a day, and noted. */
var SERVER = (function () {
  try { var c = JSON.parse(localStorage.getItem('ws-server') || 'null'); if (c && Date.now() - c.at < 864e5) return c.has; } catch (e) {}
  return !/\.github\.io$/.test(location.hostname);              // until known: a GitHub Pages site has none
})();
function hasServer() { return SERVER; }
function checkServer() {
  return fetch('share.php?a=ping', { cache: 'no-store' }).then(function (r) {
    return /json/i.test(r.headers.get('content-type') || '');       // share.php answers in JSON, even to a question it does not know
  }).catch(function () { return null; }).then(function (has) {
    if (has === null) return;                                       // offline: ask another time
    try { localStorage.setItem('ws-server', JSON.stringify({ has: has, at: Date.now() })); } catch (e) {}
    if (has !== SERVER) { SERVER = has; if (typeof route === 'function') route(); }
  });
}
/* Wayshelf is made by Tailorway, the travel platform for advisers: a light word of it, in More */
var TAILORWAY_URL = 'https://github.com/unixuser101/wayshelf#made-by-tailorway';
function credits() {
  return '<p class="credits">' + (ED.credits || ('<a class="tw-credit" href="' + h(TAILORWAY_URL) + '" target="_blank" rel="noopener"><img src="icons/tailorway.svg" alt="" width="20" height="20"> Made by <b>Tailorway</b></a>'
    + '<br><span class="small">The travel platform for advisers: give your clients their trips in their own Wayshelf.</span>'))
    + '<br>Wayshelf is free software, under the <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener">GNU AGPL</a>'
    + (SOURCE_URL ? ' · <a href="' + h(SOURCE_URL) + '" target="_blank" rel="noopener">Source code</a>' : '') + '</p>';
}
var TAB_ICONS = {
  shelf: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  trips: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  maps: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  memories: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  occasions: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18M12 9v11"/><path d="M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 .5 6-1.5S14 5 12 9z"/>',
  shared: '<circle cx="8.5" cy="9" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M3 19c.5-3.5 3-5.5 5.5-5.5S13.5 15.5 14 19"/><path d="M14.5 14.2c.6-.3 1.3-.4 2-.4 2.2 0 4 1.6 4.5 4.7"/>',
  more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>'
};
function tabbar(on) {
  var tabs = [['shelf', '#/', 'Home'], ['trips', '#/trips', 'Trips'], ['occasions', '#/occasions', 'Occasions'], ['shared', '#/shared', 'Shared'], ['more', '#/more', 'More']];
  $('#tabbar').innerHTML = '<div class="in">' + tabs.map(function (t) {
    return '<a href="' + t[1] + '"' + (t[0] === on ? ' class="on" aria-current="page"' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + TAB_ICONS[t[0]] + '</svg>' + t[2] + '</a>';
  }).join('') + '</div>';
  $('#tabbar').hidden = !on;
}

/* ---------- the bookcase ---------- */
function shortWhen(t) {
  if (isEvent(t) && t.event === 'memoriam' && validDate(t.start) && validDate(t.end)) return t.start.slice(0, 4) + '–' + t.end.slice(0, 4);
  if (t.approx && t.when) return t.when.split(' · ')[0];
  if (!validDate(t.start)) return t.when || '';
  var d = new Date(t.start + 'T12:00:00'); return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear();
}
function countdown(t) {
  if (!validDate(t.start)) return '';
  var n = Math.round((new Date(t.start + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
  return n === 1 ? 'Tomorrow' : n > 1 && n < 100 ? 'In ' + n + ' days' : '';
}
/* ---------- life's moments: a shelf for each kind, and the dates that come round each year ---------- */
/* a shelf for each category of the vision, with only the categories that have books (all of them when `every`) */
function lifeShelves(trips, every) {
  var events = trips.filter(isEvent), out = '';
  CATEGORIES.forEach(function (c) {
    var list = sortBooks(events.filter(function (t) { return categoryOf(t) === c[0]; }), 'life');
    if (!list.length && !every) return;
    var add = EVENTS.filter(function (e) { return e[5] === c[0]; })[0];
    out += '<section class="shelf' + (c[0] === 'remembrance' ? ' memoriam' : '') + '"><h2>' + c[2] + ' ' + h(c[1]) + (list.length > 1 ? ' <span class="n">' + list.length + '</span>' : '') + '</h2>'
      + bookcase(list, 'life', 'Nothing here yet. Tap ＋ to add ' + add[2].toLowerCase()) + '</section>';
  });
  return out;
}
function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
/* the next time each yearly date comes round, within `days` */
function comingRound(trips, days) {
  var now = new Date(today() + 'T12:00:00'), out = [];
  trips.filter(function (t) { return isEvent(t) && t.yearly; }).forEach(function (t) {
    var base = t.event === 'memoriam' ? t.end : t.start;
    if (!validDate(base)) return;
    var b = new Date(base + 'T12:00:00'), next = new Date(now.getFullYear(), b.getMonth(), b.getDate(), 12);
    if (b.getMonth() === 1 && b.getDate() === 29 && next.getMonth() !== 1) next = new Date(now.getFullYear(), 1, 28, 12);   // 29 February in other years
    if (next < now) next.setFullYear(next.getFullYear() + 1);
    var n = next.getFullYear() - b.getFullYear(), inDays = Math.round((next - now) / 864e5);
    if (n < 1 || inDays > days) return;
    var who = t.person || t.title || 'Someone', what;
    if (t.event === 'birth' || t.event === 'birthday') what = who + "'s " + ordinal(n) + ' birthday';
    else if (t.event === 'wedding' || t.event === 'anniversary') what = who + ': ' + ordinal(n) + ' wedding anniversary';
    else if (t.event === 'memoriam') what = 'Remembering ' + who + ', ' + n + (n === 1 ? ' year' : ' years');
    else what = (t.title || who) + ': ' + ordinal(n) + ' anniversary';
    out.push({ t: t, what: what, inDays: inDays, icon: eventOf(t)[3] });
  });
  return out.sort(function (a, b) { return a.inDays - b.inDays; });
}
function remindersCard(trips) {
  var list = comingRound(trips, 31);
  if (!list.length) return '';
  return '<div class="soon"><h3>Coming round</h3>' + list.map(function (r) {
    var when = r.inDays === 0 ? 'Today' : r.inDays === 1 ? 'Tomorrow' : 'In ' + r.inDays + ' days';
    return '<a href="#/trip/' + h(r.t.id) + '"><span class="big">' + r.icon + '</span><span>' + h(r.what) + '</span><b>' + when + '</b></a>';
  }).join('') + '</div>';
}

function bookHTML(t, key) {
  var c = coverOf(t), tag = key === 'away' ? 'Away now' : key === 'coming' ? countdown(t) : key === 'life' && validDate(t.start) && t.start > today() ? countdown(t) || 'Coming up' : '';
  return '<a class="book ' + key + '" href="#/trip/' + h(t.id) + '"><div class="cover' + (c ? '' : ' blank') + '">' + (c ? '<img data-photo="' + h(c) + '" alt="">' : '')
    + (c && t.cover_lettered && !t.myCover ? '' : '<span class="lt">' + h(t.title || 'Untitled trip') + '</span>')      // a painted cover has its title already
    + (shortWhen(t) ? '<span class="lb">' + h(shortWhen(t)) + '</span>' : '')
    + (tag ? '<span class="tag">' + h(tag) + '</span>' : '') + '</div></a>';
}
function bookcase(list, key, emptyText) {
  if (!list.length) return '<div class="case"><div class="row"><div class="book empty"><div class="cover"><span class="hint">' + h(emptyText) + '</span></div></div></div><div class="plank"></div></div>';
  var per = window.innerWidth >= 640 ? 5 : 3, out = '';
  for (var i = 0; i < list.length; i += per) out += '<div class="row">' + list.slice(i, i + per).map(function (t) { return bookHTML(t, key); }).join('') + '</div><div class="plank"></div>';
  return '<div class="case">' + out + '</div>';
}
function awayBanner(away) {
  if (!away.length) return '';
  var t = away[0];
  return '<a class="today" href="#/trip/' + h(t.id) + '/today"><span class="big">🧭</span><span><b>You are away now</b><br>' + h(t.title || 'Your trip') + '</span><span class="go">Today ›</span></a>'
    + '<div class="wx" hidden data-wx-trip="' + h(t.id) + '"></div>' + nextCardHTML(t) + (newsButton(t) ? '<p class="nu-news">' + newsButton(t) + '</p>' : '');
}
function wireWeather(away) {
  away.slice(0, 1).forEach(function (t) {
    var box = $('[data-wx-trip="' + t.id + '"]'); if (!box) return;
    drawWeather(box, t);
    ensurePlaces(t).then(function (changed) { if (changed) drawWeather(box, t); });
  });
}
var FAB = '<button class="fab" data-act="add" aria-label="Add a trip or a memory">＋</button>';

/* Home: what is happening now. While away, everything for the trip under way is here, behind one tab: today, what is
   next, the weather and news, its book and its map, and the documents to hand. Holidays still to come are planned on
   Trips, and life's moments kept on Occasions, so the books each live in one place. */
function shelfView() {
  return Promise.all([DB.all('trips'), myPassport()]).then(function (r0) {
    var trips = r0[0], me = r0[1], now = today();
    var later = false; try { later = !!localStorage.getItem('ws-pp-later'); } catch (e) {}
    // each person's own passport: offered until it is set up (or put off); after that it is on Trips and in the corner
    var pp = me || later ? '' : '<div class="docs ppinvite"><span class="big">📘</span><span><h3>Set up your traveller\'s passport</h3><p>Your name, home and photo. Your trips stamp it with every country you visit, and you earn badges as you explore.</p>'
      + '<p class="row-btns"><a class="btn small" href="#/passport">Set it up</a> <button class="btn ghost small" data-act="pp-later">Later</button></p></span></div>';
    var away = trips.filter(function (t) { return stage(t) === 'away'; });
    var trip = away[0], tripLinks = trip ? '<p class="row-btns home-trip"><a class="btn small" href="#/trip/' + h(trip.id) + '">📖 Open the book</a> '
      + '<a class="btn ghost small" href="#/maps/' + h(trip.id) + '">🗺️ Map of this trip</a> <a class="btn ghost small" href="#/passport">📘 Passport</a></p>' : '';
    var reminders = remindersCard(trips);
    var hour = new Date().getHours(), first = me && me.name ? String(me.name).trim().split(/\s+/)[0] : '';
    var hello = (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : '');
    var welcome = trips.length ? '' : '<div class="welcome"><h2>Welcome to your life\'s library</h2><p>Every holiday and every celebration is a book: the trips you are planning and remember go on <b>Trips</b>, and life\'s moments, births, weddings, birthdays, graduations and those we remember, on <b>Occasions</b>. Tap <b>＋</b> to add your first.</p><p class="small">Everything stays on this phone. Nothing is sent anywhere.</p></div>';
    var quiet = !trips.length || trip ? ''
      : '<div class="lifehint"><p><b>No trip under way.</b> When you travel, everything for the trip is here: today, what is next, the weather and news.</p><p>Holidays to come are planned on <a href="#/trips">Trips</a>, and life\'s moments kept on <a href="#/occasions">Occasions</a>.</p></div>';
    show(brandbar() + '<main class="home"><h1 class="page-title">' + h(hello) + '</h1>' + welcome + pp + awayBanner(away) + tripLinks + quiet
      + '<a class="docs" href="#/docs"><span class="big">🛂</span><span><h3>My documents</h3><p>Passports, visas, insurance and certificates, always to hand.</p></span><span class="go">Open ›</span></a>' + reminders
      + inviteCard() + installCard() + credits() + '</main>' + FAB, function () { tabbar('shelf'); wireWeather(away); });
  });
}

function tcard(t) {
  var c = coverOf(t), st = stage(t), from = fromAdviser(t) && t.source.brand && t.source.brand.name;
  var when = st === 'away' ? 'Away now' : st === 'coming' ? countdown(t) : st === 'planning' ? 'Being planned' : st === 'life' && validDate(t.start) && t.start > today() ? countdown(t) || 'Coming up' : '';
  return '<a class="tcard" href="#/trip/' + h(t.id) + '"><span class="th2">' + (c ? '<img data-photo="' + h(c) + '" alt="">' : '') + '</span><span><h3>' + h(t.title || 'Untitled trip') + '</h3>'
    + '<p>' + h([dateRange(t), t.destination].filter(Boolean).join(' · ')) + '</p>' + (when || from ? '<p>' + (when ? '<span class="when">' + h(when) + '</span>' : '') + (when && from ? ' · ' : '') + (from ? 'From ' + h(from) : '') + '</p>' : '') + '</span></a>';
}
function tripsView() {
  return DB.all('trips').then(function (trips) {
    var groups = [['coming', 'Coming up'], ['planning', 'Being planned']].map(function (g) {      // the trip under way is on Home
      var mine = sortBooks(trips.filter(function (t) { return stage(t) === g[0]; }), g[0]);
      return mine.length ? '<p class="group">' + g[1] + '</p>' + mine.map(tcard).join('') : '';
    }).join('');
    var away = trips.filter(function (t) { return stage(t) === 'away'; })[0];
    var awayNote = away ? '<a class="docs" href="#/"><span class="big">🧭</span><span><h3>You are away now</h3><p>Everything for ' + h(away.title || 'your trip') + ' is on Home.</p></span><span class="go">Home ›</span></a>' : '';
    var mem = sortBooks(trips.filter(function (t) { return stage(t) === 'memories'; }), 'memories');
    var ppCard = '<a class="docs" href="#/passport"><span class="big">📘</span><span><h3>Your traveller\'s passport</h3><p>Country stamps, region badges and the wonders you have seen.</p></span><span class="go">Open ›</span></a>';
    var mapCard = '<a class="docs" href="#/maps"><span class="big">🗺️</span><span><h3>Map of your journeys</h3><p>Every place on your shelf, and the route of each trip.</p></span><span class="go">Open ›</span></a>';
    show(brandbar() + '<main><h1 class="page-title">Trips</h1><p class="page-lead">Holidays to plan and look forward to, and the ones you remember.</p>' + awayNote
      + (groups || '<div class="welcome"><p>No trips coming up. Tap <b>＋</b> to plan one, flights, hotels and plans, day by day.</p></div>')
      + '<p class="group">Travel memories</p>' + bookcase(mem, 'memories', 'Trips you have been on. Add one with ＋') + ppCard + mapCard
      + credits() + '</main>' + FAB, function () { tabbar('trips'); });
  });
}
function memoriesView() { location.hash = '#/trips'; }

/* Occasions: life's moments, a shelf for each category of the vision (the dates coming round are on Home) */
function occasionsView() {
  return DB.all('trips').then(function (trips) {
    show(brandbar() + '<main><h1 class="page-title">Occasions</h1><p class="page-lead">Births, weddings, birthdays, celebrations, family stories, and those forever remembered.</p>'
      + lifeShelves(trips, true) + credits() + '</main>' + FAB, function () { tabbar('occasions'); });
  });
}

/* ---------- the map: every place on the shelf (OpenStreetMap, needs a signal) ---------- */
var STAGE_COLOUR = { away: '#008F9B', coming: '#0B2D4A', planning: '#4ECAC4', memories: '#DAA94D', life: '#9B6FA8' };
/* ---------- invite family and friends: the app's own link, with a word from the traveller, by the phone's share
   sheet, WhatsApp, email or a copied link, or a QR code to scan across the table (vendor/qrcode.js, MIT) ---------- */
var APP_URL = ED.appUrl || (location.origin + location.pathname.replace(/[^/]*$/, ''));     // wherever this copy is hosted
// where this copy's source code can be had: whoever hosts Wayshelf for others must offer it (GNU AGPL, section 13)
var SOURCE_URL = ED.sourceUrl !== undefined ? ED.sourceUrl : 'https://github.com/unixuser101/wayshelf';
function inviteCard(words) {
  return '<a class="docs invite" href="#" data-act="invite-app"><span class="big">💌</span><span><h3>Invite family and friends</h3><p>'
    + h(words || 'Share Wayshelf: free, for everyone\'s trips and life\'s moments, with their own traveller\'s passport.') + '</p></span><span class="go">Invite ›</span></a>';
}
function inviteWords() {
  var who = (PP && PP.name) || owner();
  return (who ? who.split(/\s+/)[0] + ' has invited you to Wayshelf' : 'Come and try Wayshelf')
    + ', a free app for your trips and life\'s moments: holidays and memories as books on a shelf, your own traveller\'s passport with country stamps and badges, and books to make together with family. '
    + 'Open this link in Chrome and add it to your home screen: ';
}
function loadQR() {
  if (window.qrcode) return Promise.resolve();
  return new Promise(function (ok, fail) { var s = document.createElement('script'); s.src = 'vendor/qrcode.js'; s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
}
function inviteSheet() {
  var s = $('#sheet'), words = inviteWords(), all = words + APP_URL;
  s.innerHTML = '<div class="sheet-in invite-sheet"><h3>💌 Invite family and friends</h3>'
    + '<p class="small">Wayshelf is free. Everyone keeps their own books and passport on their own phone; you can share books with them once they have it.</p>'
    + '<div class="invite-btns">' + (navigator.share ? '<button class="btn" id="invShare">Share…</button>' : '')
    + '<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(all) + '">WhatsApp</a>'
    + '<a class="btn ghost" href="mailto:?subject=' + encodeURIComponent('Come and try Wayshelf') + '&body=' + encodeURIComponent(all) + '">Email</a>'
    + '<button class="btn ghost" id="invCopy">Copy link</button></div>'
    + '<p class="small center">Or show them this to scan with their phone\'s camera:</p><div class="invite-qr" id="invQR"></div>'
    + '<p class="small center">' + h(APP_URL) + '</p><button class="link" data-act="sheet-close">Close</button></div>';
  s.hidden = false;
  if ($('#invShare')) $('#invShare').onclick = function () { navigator.share({ title: 'Wayshelf', text: words, url: APP_URL }).catch(function () {}); };
  $('#invCopy').onclick = function () {
    if (navigator.clipboard) navigator.clipboard.writeText(all).then(function () { toast('Copied: paste it in a message'); }, function () { toast(APP_URL); });
    else toast(APP_URL);
  };
  loadQR().then(function () {
    var q = qrcode(0, 'M'); q.addData(APP_URL); q.make();
    var box = $('#invQR'); if (box) box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }).catch(function () { var box = $('#invQR'); if (box) box.remove(); });
}
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise(function (ok, fail) {
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet.css'; document.head.appendChild(css);
    var s = document.createElement('script'); s.src = 'vendor/leaflet.js'; s.onload = ok; s.onerror = fail; document.head.appendChild(s);
  });
}
function mapsView(only) {          // only: one trip's id, for its own map (#/maps/<id>)
  return (only ? DB.get('trips', only) : Promise.resolve(null)).then(function (one) {
  var how = '<p class="small maphow">✈️ flight · ⛴️ boat · 🚆 train · 🚐 road · the arrows show the way you go</p>';
  var head = one ? '<p class="small"><a href="#/trip/' + h(one.id) + '">‹ ' + h(one.title || 'Back to the trip') + '</a></p><h1 class="page-title">Map of this trip</h1>' + how
    : '<h1 class="page-title">Maps</h1><p class="small">Choose the trips to show:</p><div class="mapsel" id="mapsel"></div>' + how;
  show(brandbar() + '<main>' + head + '<div class="mapwrap"><div id="map"></div></div><p class="small" id="mapnote"></p></main>', function () { tabbar('trips'); });
  if (!navigator.onLine) { $('#mapnote').textContent = 'The map needs a signal. Everything else works without one.'; return Promise.resolve(); }
  return Promise.all([loadLeaflet(), one ? [one] : DB.all('trips')]).then(function (r) {
    var trips = r[1];
    $('#mapnote').textContent = trips.length ? 'Finding the places on your shelf…' : 'Add a trip or a memory and its places appear here.';
    var map = L.map('map', { zoomControl: true, attributionControl: true, minZoom: 2, worldCopyJump: true }).setView([30, 0], 2);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    // each trip is drawn as soon as its places are known, the trips under way and coming up first
    var order = { away: 0, coming: 1, planning: 2, memories: 3, life: 4 };
    trips = trips.slice(0, 40).sort(function (a, b) { return (order[stage(a)] || 5) - (order[stage(b)] || 5); });
    var gone = function () { return !document.body.contains($('#map')); };
    // which trips are shown: the phone remembers; at first, the trips under way, coming up and being planned
    var chosen = null;
    try { chosen = JSON.parse(localStorage.getItem('ws-map-trips') || 'null'); } catch (e) {}
    var ids = trips.map(function (t) { return t.id; });
    if (one) chosen = [one.id];
    else if (!Array.isArray(chosen) || !chosen.some(function (x) { return ids.indexOf(x) >= 0; })) {
      chosen = trips.filter(function (t) { return order[stage(t)] <= 2; }).map(function (t) { return t.id; });
      if (!chosen.length) chosen = ids.slice();
    }
    var layers = {}, bounds = {};
    var fit = function () {
      var all = [].concat.apply([], chosen.map(function (id) { return bounds[id] || []; }));
      if (all.length) map.fitBounds(all, { padding: [30, 30], maxZoom: 7 });
    };
    var sel = $('#mapsel');
    var chips = function () {
      if (!sel) return;
      sel.innerHTML = trips.map(function (t) {
        var on = chosen.indexOf(t.id) >= 0, name = t.title || 'Untitled';
        return '<button class="mchip' + (on ? ' on' : '') + '" data-id="' + h(t.id) + '" aria-pressed="' + on + '"><i style="background:' + STAGE_COLOUR[stage(t)] + '"></i>'
          + h(name.length > 30 ? name.slice(0, 28) + '…' : name) + '</button>';
      }).join('') + '<button class="mchip link" data-all="1">All</button><button class="mchip link" data-all="0">None</button>';
    };
    var choose = function (list) {
      chosen = list;
      try { localStorage.setItem('ws-map-trips', JSON.stringify(chosen)); } catch (e) {}
      ids.forEach(function (id) { var lg = layers[id]; if (!lg) return; if (chosen.indexOf(id) >= 0) lg.addTo(map); else map.removeLayer(lg); });
      chips(); fit();
    };
    if (sel) sel.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.all) return choose(b.dataset.all === '1' ? ids.slice() : []);
      var id = b.dataset.id, k = chosen.indexOf(id);
      choose(k >= 0 ? chosen.filter(function (x) { return x !== id; }) : chosen.concat([id]));
    });
    chips();
    var MODE = { air: '✈️', ship: '⛴️', train: '🚆', land: '🚐' };
    // a mark shows only when its part of the route is long enough on the screen to hold it; zooming in shows more
    var marks = [];
    var room = function (mk) { var on = mk.len0 * Math.pow(2, map.getZoom()) > 110; mk.setOpacity(on ? 1 : 0); if (mk._icon) mk._icon.style.display = on ? '' : 'none'; };
    var grow = function () {                        // the marks grow as the map is zoomed in
      var z = map.getZoom(); map.getContainer().style.setProperty('--mvs', Math.min(1.7, 1 + Math.max(0, z - 4) * 0.12).toFixed(2));
    };
    map.on('zoomend', function () { grow(); marks.forEach(room); }); grow();
    var fitted = false;
    var draw = function (t) {
      if (gone()) return;
      var col = STAGE_COLOUR[stage(t)], seen = {}, lg = L.layerGroup(), pts = [];
      var pin = function (g, label) {
        var at = g.lat + ',' + g.lon; if (seen[at]) return; seen[at] = 1;
        pts.push([g.lat, g.lon]);
        L.circleMarker([g.lat, g.lon], { radius: 7, color: '#fff', weight: 2, fillColor: col, fillOpacity: 1 }).addTo(lg)
          .bindPopup('<b>' + h(label) + '</b><br><a href="#/trip/' + h(t.id) + '">' + h(t.title || 'Open the trip') + ' ›</a>');
      };
      // the route as the itinerary goes, out and home again, flights airport to airport
      var path = mapRoute(t);
      if (!path.length) tripPlaces(t).forEach(function (n) { var g = t.places && t.places[n]; if (g) path.push({ lat: g.lat, lon: g.lon, n: g.n || n }); });
      path.forEach(function (p) { pin(p, p.n); });
      for (var k = 1; k < path.length; k++) {
        var a = path[k - 1], b = path[k], mode = b.mode || 'land';
        L.polyline([[a.lat, a.lon], [b.lat, b.lon]], mode === 'air' ? { color: col, weight: 2.5, opacity: .9 }
          : { color: col, weight: 2.5, opacity: .85, dashArray: mode === 'ship' ? '2 7' : '7 6' }).addTo(lg);
        if (!b.mode || km(a, b) < 20) continue;                    // too short to mark
        // halfway along the line as drawn: how you go, and an arrow the way you go
        var pa = map.project([a.lat, a.lon], 0), pb = map.project([b.lat, b.lon], 0);
        var mid = map.unproject(pa.add(pb).divideBy(2), 0), deg = Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180 / Math.PI;
        var mk = L.marker(mid, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'mvm', iconSize: [64, 40], iconAnchor: [32, 20],
          html: '<span class="mvb"><span class="mvi">' + MODE[mode] + '</span><span class="mva" style="color:' + col + ';transform:rotate(' + deg.toFixed(0) + 'deg)">➜</span></span>' }) }).addTo(lg);
        mk.len0 = pa.distanceTo(pb); marks.push(mk); room(mk);
      }
      (t.diary || []).forEach(function (en) { var g = en.place && t.places && t.places[en.place]; if (g) pin(g, g.n || en.place); });   // diary places, as pins
      layers[t.id] = lg; bounds[t.id] = pts;
      if (chosen.indexOf(t.id) >= 0) {
        lg.addTo(map);
        // the first chosen trip drawn (the one under way or coming up) is shown whole; the rest are added around it
        if (!fitted && pts.length) { fitted = true; map.fitBounds(pts, { padding: [30, 30], maxZoom: 7 }); }
      }
    };
    var left = trips.length;
    var mine = trips.filter(function (t) { return chosen.indexOf(t.id) >= 0; }).concat(trips.filter(function (t) { return chosen.indexOf(t.id) < 0; }));
    return mine.reduce(function (p, t) {
      return p.then(function () { return gone() ? null : ensurePlaces(t).catch(function () {}).then(function () {
        draw(t); left--;
        if (!gone() && left) $('#mapnote').textContent = 'Finding the places on your shelf… (' + left + ' more)';
      }); });
    }, Promise.resolve()).then(function () {
      if (gone()) return;
      if (!fitted) fit();
      var any = Object.keys(bounds).some(function (id) { return bounds[id].length; });
      $('#mapnote').textContent = any ? 'Tap a place to open its trip. Map © OpenStreetMap contributors.' : 'Add places to your trips (Where, on each day) and they appear here.';
    });
  }).catch(function () { var n = $('#mapnote'); if (n) n.textContent = 'The map could not be loaded. Check you have a signal.'; });
  });
}

/* ---------- the traveller's passport: country stamps, region badges and collections ----------
   One passport per person per app (store "passport", id "me"): {name, home, photo, visits: [{id, cc, date, note}],
   hidden: ["<trip id>|<CC>"], sites: [{id, date, note}] (sights seen: "whs-<UNESCO number>", "w7-…"),
   notSites: [id] (the trips' suggestions answered "not this time")}. A stamp for every visit, like a real passport: each trip that reaches a country stamps
   it once, with the day it arrived, and the traveller adds their own visits (a date, a year, or just "been there");
   a country counts once however many stamps it has. Countries come from each trip's places: each day's own place and
   its stops, not airports only passed through; a place knows its country by its code or, for places from Tailorway,
   by its time zone (zone.tab). Seen: a memory, or the days of a trip under way that have passed; the rest of a trip to
   come is planned. Tiers, for a region's countries and a collection's sights alike: bronze at half, silver at three
   quarters, gold at all of them. Whether a sight was seen is the traveller's call: trips only suggest. */
var TZ_CC = (function () { var o = {}; 'Africa/Abidjan:CI|Africa/Accra:GH|Africa/Addis_Ababa:ET|Africa/Algiers:DZ|Africa/Asmara:ER|Africa/Bamako:ML|Africa/Bangui:CF|Africa/Banjul:GM|Africa/Bissau:GW|Africa/Blantyre:MW|Africa/Brazzaville:CG|Africa/Bujumbura:BI|Africa/Cairo:EG|Africa/Casablanca:MA|Africa/Ceuta:ES|Africa/Conakry:GN|Africa/Dakar:SN|Africa/Dar_es_Salaam:TZ|Africa/Djibouti:DJ|Africa/Douala:CM|Africa/El_Aaiun:EH|Africa/Freetown:SL|Africa/Gaborone:BW|Africa/Harare:ZW|Africa/Johannesburg:ZA|Africa/Juba:SS|Africa/Kampala:UG|Africa/Khartoum:SD|Africa/Kigali:RW|Africa/Kinshasa:CD|Africa/Lagos:NG|Africa/Libreville:GA|Africa/Lome:TG|Africa/Luanda:AO|Africa/Lubumbashi:CD|Africa/Lusaka:ZM|Africa/Malabo:GQ|Africa/Maputo:MZ|Africa/Maseru:LS|Africa/Mbabane:SZ|Africa/Mogadishu:SO|Africa/Monrovia:LR|Africa/Nairobi:KE|Africa/Ndjamena:TD|Africa/Niamey:NE|Africa/Nouakchott:MR|Africa/Ouagadougou:BF|Africa/Porto-Novo:BJ|Africa/Sao_Tome:ST|Africa/Tripoli:LY|Africa/Tunis:TN|Africa/Windhoek:NA|America/Adak:US|America/Anchorage:US|America/Anguilla:AI|America/Antigua:AG|America/Araguaina:BR|America/Argentina/Buenos_Aires:AR|America/Argentina/Catamarca:AR|America/Argentina/Cordoba:AR|America/Argentina/Jujuy:AR|America/Argentina/La_Rioja:AR|America/Argentina/Mendoza:AR|America/Argentina/Rio_Gallegos:AR|America/Argentina/Salta:AR|America/Argentina/San_Juan:AR|America/Argentina/San_Luis:AR|America/Argentina/Tucuman:AR|America/Argentina/Ushuaia:AR|America/Aruba:AW|America/Asuncion:PY|America/Atikokan:CA|America/Bahia:BR|America/Bahia_Banderas:MX|America/Barbados:BB|America/Belem:BR|America/Belize:BZ|America/Blanc-Sablon:CA|America/Boa_Vista:BR|America/Bogota:CO|America/Boise:US|America/Cambridge_Bay:CA|America/Campo_Grande:BR|America/Cancun:MX|America/Caracas:VE|America/Cayenne:GF|America/Cayman:KY|America/Chicago:US|America/Chihuahua:MX|America/Ciudad_Juarez:MX|America/Costa_Rica:CR|America/Coyhaique:CL|America/Creston:CA|America/Cuiaba:BR|America/Curacao:CW|America/Danmarkshavn:GL|America/Dawson:CA|America/Dawson_Creek:CA|America/Denver:US|America/Detroit:US|America/Dominica:DM|America/Edmonton:CA|America/Eirunepe:BR|America/El_Salvador:SV|America/Fort_Nelson:CA|America/Fortaleza:BR|America/Glace_Bay:CA|America/Goose_Bay:CA|America/Grand_Turk:TC|America/Grenada:GD|America/Guadeloupe:GP|America/Guatemala:GT|America/Guayaquil:EC|America/Guyana:GY|America/Halifax:CA|America/Havana:CU|America/Hermosillo:MX|America/Indiana/Indianapolis:US|America/Indiana/Knox:US|America/Indiana/Marengo:US|America/Indiana/Petersburg:US|America/Indiana/Tell_City:US|America/Indiana/Vevay:US|America/Indiana/Vincennes:US|America/Indiana/Winamac:US|America/Inuvik:CA|America/Iqaluit:CA|America/Jamaica:JM|America/Juneau:US|America/Kentucky/Louisville:US|America/Kentucky/Monticello:US|America/Kralendijk:BQ|America/La_Paz:BO|America/Lima:PE|America/Los_Angeles:US|America/Lower_Princes:SX|America/Maceio:BR|America/Managua:NI|America/Manaus:BR|America/Marigot:MF|America/Martinique:MQ|America/Matamoros:MX|America/Mazatlan:MX|America/Menominee:US|America/Merida:MX|America/Metlakatla:US|America/Mexico_City:MX|America/Miquelon:PM|America/Moncton:CA|America/Monterrey:MX|America/Montevideo:UY|America/Montserrat:MS|America/Nassau:BS|America/New_York:US|America/Nome:US|America/Noronha:BR|America/North_Dakota/Beulah:US|America/North_Dakota/Center:US|America/North_Dakota/New_Salem:US|America/Nuuk:GL|America/Ojinaga:MX|America/Panama:PA|America/Paramaribo:SR|America/Phoenix:US|America/Port-au-Prince:HT|America/Port_of_Spain:TT|America/Porto_Velho:BR|America/Puerto_Rico:PR|America/Punta_Arenas:CL|America/Rankin_Inlet:CA|America/Recife:BR|America/Regina:CA|America/Resolute:CA|America/Rio_Branco:BR|America/Santarem:BR|America/Santiago:CL|America/Santo_Domingo:DO|America/Sao_Paulo:BR|America/Scoresbysund:GL|America/Sitka:US|America/St_Barthelemy:BL|America/St_Johns:CA|America/St_Kitts:KN|America/St_Lucia:LC|America/St_Thomas:VI|America/St_Vincent:VC|America/Swift_Current:CA|America/Tegucigalpa:HN|America/Thule:GL|America/Tijuana:MX|America/Toronto:CA|America/Tortola:VG|America/Vancouver:CA|America/Whitehorse:CA|America/Winnipeg:CA|America/Yakutat:US|Antarctica/Casey:AQ|Antarctica/Davis:AQ|Antarctica/DumontDUrville:AQ|Antarctica/Macquarie:AU|Antarctica/Mawson:AQ|Antarctica/McMurdo:AQ|Antarctica/Palmer:AQ|Antarctica/Rothera:AQ|Antarctica/Syowa:AQ|Antarctica/Troll:AQ|Antarctica/Vostok:AQ|Arctic/Longyearbyen:SJ|Asia/Aden:YE|Asia/Almaty:KZ|Asia/Amman:JO|Asia/Anadyr:RU|Asia/Aqtau:KZ|Asia/Aqtobe:KZ|Asia/Ashgabat:TM|Asia/Atyrau:KZ|Asia/Baghdad:IQ|Asia/Bahrain:BH|Asia/Baku:AZ|Asia/Bangkok:TH|Asia/Barnaul:RU|Asia/Beirut:LB|Asia/Bishkek:KG|Asia/Brunei:BN|Asia/Chita:RU|Asia/Colombo:LK|Asia/Damascus:SY|Asia/Dhaka:BD|Asia/Dili:TL|Asia/Dubai:AE|Asia/Dushanbe:TJ|Asia/Famagusta:CY|Asia/Gaza:PS|Asia/Hebron:PS|Asia/Ho_Chi_Minh:VN|Asia/Hong_Kong:HK|Asia/Hovd:MN|Asia/Irkutsk:RU|Asia/Jakarta:ID|Asia/Jayapura:ID|Asia/Jerusalem:IL|Asia/Kabul:AF|Asia/Kamchatka:RU|Asia/Karachi:PK|Asia/Kathmandu:NP|Asia/Khandyga:RU|Asia/Kolkata:IN|Asia/Krasnoyarsk:RU|Asia/Kuala_Lumpur:MY|Asia/Kuching:MY|Asia/Kuwait:KW|Asia/Macau:MO|Asia/Magadan:RU|Asia/Makassar:ID|Asia/Manila:PH|Asia/Muscat:OM|Asia/Nicosia:CY|Asia/Novokuznetsk:RU|Asia/Novosibirsk:RU|Asia/Omsk:RU|Asia/Oral:KZ|Asia/Phnom_Penh:KH|Asia/Pontianak:ID|Asia/Pyongyang:KP|Asia/Qatar:QA|Asia/Qostanay:KZ|Asia/Qyzylorda:KZ|Asia/Riyadh:SA|Asia/Sakhalin:RU|Asia/Samarkand:UZ|Asia/Seoul:KR|Asia/Shanghai:CN|Asia/Singapore:SG|Asia/Srednekolymsk:RU|Asia/Taipei:TW|Asia/Tashkent:UZ|Asia/Tbilisi:GE|Asia/Tehran:IR|Asia/Thimphu:BT|Asia/Tokyo:JP|Asia/Tomsk:RU|Asia/Ulaanbaatar:MN|Asia/Urumqi:CN|Asia/Ust-Nera:RU|Asia/Vientiane:LA|Asia/Vladivostok:RU|Asia/Yakutsk:RU|Asia/Yangon:MM|Asia/Yekaterinburg:RU|Asia/Yerevan:AM|Atlantic/Azores:PT|Atlantic/Bermuda:BM|Atlantic/Canary:ES|Atlantic/Cape_Verde:CV|Atlantic/Faroe:FO|Atlantic/Madeira:PT|Atlantic/Reykjavik:IS|Atlantic/South_Georgia:GS|Atlantic/St_Helena:SH|Atlantic/Stanley:FK|Australia/Adelaide:AU|Australia/Brisbane:AU|Australia/Broken_Hill:AU|Australia/Darwin:AU|Australia/Eucla:AU|Australia/Hobart:AU|Australia/Lindeman:AU|Australia/Lord_Howe:AU|Australia/Melbourne:AU|Australia/Perth:AU|Australia/Sydney:AU|Europe/Amsterdam:NL|Europe/Andorra:AD|Europe/Astrakhan:RU|Europe/Athens:GR|Europe/Belgrade:RS|Europe/Berlin:DE|Europe/Bratislava:SK|Europe/Brussels:BE|Europe/Bucharest:RO|Europe/Budapest:HU|Europe/Busingen:DE|Europe/Chisinau:MD|Europe/Copenhagen:DK|Europe/Dublin:IE|Europe/Gibraltar:GI|Europe/Guernsey:GG|Europe/Helsinki:FI|Europe/Isle_of_Man:IM|Europe/Istanbul:TR|Europe/Jersey:JE|Europe/Kaliningrad:RU|Europe/Kirov:RU|Europe/Kyiv:UA|Europe/Lisbon:PT|Europe/Ljubljana:SI|Europe/London:GB|Europe/Luxembourg:LU|Europe/Madrid:ES|Europe/Malta:MT|Europe/Mariehamn:AX|Europe/Minsk:BY|Europe/Monaco:MC|Europe/Moscow:RU|Europe/Oslo:NO|Europe/Paris:FR|Europe/Podgorica:ME|Europe/Prague:CZ|Europe/Riga:LV|Europe/Rome:IT|Europe/Samara:RU|Europe/San_Marino:SM|Europe/Sarajevo:BA|Europe/Saratov:RU|Europe/Simferopol:UA|Europe/Skopje:MK|Europe/Sofia:BG|Europe/Stockholm:SE|Europe/Tallinn:EE|Europe/Tirane:AL|Europe/Ulyanovsk:RU|Europe/Vaduz:LI|Europe/Vatican:VA|Europe/Vienna:AT|Europe/Vilnius:LT|Europe/Volgograd:RU|Europe/Warsaw:PL|Europe/Zagreb:HR|Europe/Zurich:CH|Indian/Antananarivo:MG|Indian/Chagos:IO|Indian/Christmas:CX|Indian/Cocos:CC|Indian/Comoro:KM|Indian/Kerguelen:TF|Indian/Mahe:SC|Indian/Maldives:MV|Indian/Mauritius:MU|Indian/Mayotte:YT|Indian/Reunion:RE|Pacific/Apia:WS|Pacific/Auckland:NZ|Pacific/Bougainville:PG|Pacific/Chatham:NZ|Pacific/Chuuk:FM|Pacific/Easter:CL|Pacific/Efate:VU|Pacific/Fakaofo:TK|Pacific/Fiji:FJ|Pacific/Funafuti:TV|Pacific/Galapagos:EC|Pacific/Gambier:PF|Pacific/Guadalcanal:SB|Pacific/Guam:GU|Pacific/Honolulu:US|Pacific/Kanton:KI|Pacific/Kiritimati:KI|Pacific/Kosrae:FM|Pacific/Kwajalein:MH|Pacific/Majuro:MH|Pacific/Marquesas:PF|Pacific/Midway:UM|Pacific/Nauru:NR|Pacific/Niue:NU|Pacific/Norfolk:NF|Pacific/Noumea:NC|Pacific/Pago_Pago:AS|Pacific/Palau:PW|Pacific/Pitcairn:PN|Pacific/Pohnpei:FM|Pacific/Port_Moresby:PG|Pacific/Rarotonga:CK|Pacific/Saipan:MP|Pacific/Tahiti:PF|Pacific/Tarawa:KI|Pacific/Tongatapu:TO|Pacific/Wake:UM|Pacific/Wallis:WF'.split('|').forEach(function (p) { var k = p.split(':'); o[k[0]] = k[1]; }); return o; })();
// the 197 countries (the 193 of the UN, the Vatican, Palestine, Taiwan and Kosovo), each in one region
var REGIONS = [
  ['europe', 'Europe', '🏰', 'AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA'],
  ['north-america', 'North America', '🗽', 'CA US MX'],
  ['central-america', 'Central America', '🌋', 'BZ CR SV GT HN NI PA'],
  ['caribbean', 'The Caribbean', '🏝️', 'AG BS BB CU DM DO GD HT JM KN LC VC TT'],
  ['south-america', 'South America', '🦙', 'AR BO BR CL CO EC GY PY PE SR UY VE'],
  ['africa', 'Africa', '🦁', 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'],
  ['middle-east', 'The Middle East', '🕌', 'BH IR IQ IL JO KW LB OM PS QA SA SY TR AE YE'],
  ['asia', 'Asia', '🏯', 'AF AM AZ BD BT BN KH CN GE IN ID JP KZ KG LA MY MV MN MM NP KP PK PH SG KR LK TW TJ TH TL TM UZ VN'],
  ['oceania', 'Oceania', '🦘', 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU']
].map(function (r) { return { id: r[0], name: r[1], icon: r[2], cc: r[3].split(' ') }; });
// the 53 territories (ISO 3166), each with the region it is listed under; they have stamps but no region badge
var TERRITORIES = { europe: 'AX FO GG GI IM JE SJ', 'north-america': 'BM GL PM', caribbean: 'AI AW BL BQ CW GP KY MF MQ MS PR SX TC VG VI',
  'south-america': 'FK GF', africa: 'EH RE SH YT', asia: 'CC CX HK IO MO', oceania: 'AS CK GU MP NC NF NU PF PN TK UM WF', antarctica: 'AQ BV GS HM TF' };
var TERR_OF = (function () { var o = {}; Object.keys(TERRITORIES).forEach(function (r) { TERRITORIES[r].split(' ').forEach(function (c) { o[c] = r; }); }); return o; })();
var REGION_OF = (function () { var o = {}; REGIONS.forEach(function (r) { r.cc.forEach(function (c) { o[c] = r.id; }); }); return o; })();
/* sights to collect. A sight is seen only when the traveller says so (passport.sites); a trip suggests it when one of
   its days names it (in a country the trip visits) or one of its places is beside it, and the traveller answers.
   The New Seven Wonders, and the UNESCO World Heritage List (heritage.json, from Wikidata: tools/build_heritage.py),
   each country's sites a collection of their own. */
var WONDERS = [
  { id: 'w7-wall', n: 'Great Wall of China', cc: ['CN'], lat: 40.43, lon: 116.57, aka: ['great wall'] },
  { id: 'w7-petra', n: 'Petra', cc: ['JO'], lat: 30.33, lon: 35.44, aka: ['petra'] },
  { id: 'w7-christ', n: 'Christ the Redeemer', cc: ['BR'], lat: -22.95, lon: -43.21, aka: ['christ the redeemer', 'cristo redentor', 'corcovado'] },
  { id: 'w7-machu', n: 'Machu Picchu', cc: ['PE'], lat: -13.16, lon: -72.54, aka: ['machu picchu'] },
  { id: 'w7-chichen', n: 'Chichén Itzá', cc: ['MX'], lat: 20.68, lon: -88.57, aka: ['chichen itza'] },
  { id: 'w7-colosseum', n: 'The Colosseum', cc: ['IT'], lat: 41.89, lon: 12.49, aka: ['colosseum', 'coliseum', 'colosseo'] },
  { id: 'w7-taj', n: 'Taj Mahal', cc: ['IN'], lat: 27.175, lon: 78.042, aka: ['taj mahal'] }];
// named milestones for the places visited on the Wayshelf World List (home included)
var MILESTONES = [[10, 'Wanderer', '🥾'], [25, 'Explorer', '🧭'], [50, 'Voyager', '⛵'], [75, 'Adventurer', '🏔️'], [100, 'Pathfinder', '💯'],
  [150, 'Navigator', '🗺️'], [200, 'Trailblazer', '🔥'], [250, 'Globe Master', '🌐'], [300, 'World Legend', '👑']];
/* the passport's cover, as a real one looks: navy leather, stitched, a spine, gold foil (the crest, PASSPORT, the e-passport
   chip mark), the traveller's name and title, and the badges earned pinned to it (gold first) */
function passportCover(name, rank, pins) {
  var order = { gold: 0, silver: 1, bronze: 2 };
  pins = pins.slice().sort(function (a, b) { return order[a[2]] - order[b[2]]; });
  var shown = pins.slice(0, 8);
  return '<section class="pp-cover"><div class="pp-cover-in">'
    + '<p class="pp-sub">Wayshelf · Your Life Library</p>'
    + '<div class="pp-crest"><img src="icons/symbol-480.png" alt=""></div>'
    + '<p class="pp-word">PASSPORT</p>'
    + '<p class="pp-name">' + h(name || 'Traveller') + '</p>' + (rank ? '<p class="pp-rank">' + rank[2] + ' ' + h(rank[1]) + '</p>' : '')
    + (shown.length ? '<div class="pp-pins" aria-label="Badges earned">' + shown.map(function (p) {
        return '<span class="pp-pin ' + p[2] + '" title="' + h(p[1]) + ' · ' + p[2] + '"><span>' + p[0] + '</span></span>';
      }).join('') + (pins.length > shown.length ? '<span class="pp-pin more">+' + (pins.length - shown.length) + '</span>' : '') + '</div>'
      : '<p class="pp-nopins">Your badges will be pinned here</p>')
    + '<svg class="pp-chip" viewBox="0 0 40 26" aria-hidden="true"><rect x="1.5" y="1.5" width="37" height="23" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>'
    + '<circle cx="20" cy="13" r="6" fill="none" stroke="currentColor" stroke-width="2"/><line x1="1.5" y1="13" x2="14" y2="13" stroke="currentColor" stroke-width="2"/>'
    + '<line x1="26" y1="13" x2="38.5" y2="13" stroke="currentColor" stroke-width="2"/></svg>'
    + '</div></section>';
}
function titleOf(places) { return MILESTONES.filter(function (m) { return places >= m[0]; }).pop() || null; }
/* the Wayshelf World List: every country and territory (ISO 3166: REGIONS and TERRITORIES), and the places counted on
   their own by Wayshelf's own rules (places.json, from tools/build_places.py). A country counts once the traveller has
   been there; a place of its own (the Canary Islands, Alaska) when a trip they have been on to its country names it, or
   when they tick it (passport.places, ids p-<slug>; p-<cc> for a country) */
var PLACES = null;
function worldList() {
  if (PLACES) return Promise.resolve(PLACES);
  return fetch('places.json?v=' + BUILD).then(function (r) { if (!r.ok) throw new Error('places ' + r.status); return r.json(); }).then(function (l) {
    var by = {};
    l.forEach(function (x) { (by[x[0]] = by[x[0]] || []).push({ id: 'p-' + x[1], cc: x[0], n: x[2], main: false, aka: [plain(x[2]).replace(/^the /, '')].concat(x[3] || []) }); });
    var out = [], name = function (a, b) { return a.n.localeCompare(b.n); };
    REGIONS.map(function (r) { return { name: r.name, cc: r.cc.concat((TERRITORIES[r.id] || '').split(' ').filter(Boolean)) }; })
      .concat([{ name: 'Antarctica and the far south', cc: TERRITORIES.antarctica.split(' ') }]).forEach(function (r) {
        r.cc.map(function (cc) { return { id: 'p-' + cc.toLowerCase(), cc: cc, n: landName(cc), main: true, aka: [] }; }).sort(name).forEach(function (c) {
          [c].concat((by[c.cc] || []).sort(name)).forEach(function (p) { p.region = r.name; out.push(p); });
        });
      });
    PLACES = out;
    return PLACES;
  }).catch(function () { return []; });
}
/* ticks from an earlier Wayshelf (passport.tcc, another list): each moved to the same place on the World List. One the
   World List does not have stays in passport.tcc, so nothing the traveller ticked is ever lost; it is not counted */
var OLD_TICKS = { 'hawaiian-islands': 'hawaii', 'ireland-northern': 'northern-ireland', 'cyprus-turkish-fed-state': 'northern-cyprus', 'azores-islands': 'azores',
  'ryukyu-islands-okinawa': 'okinawa-and-the-ryukyu-islands', 'ogasawara-bonin-iwo-jima-volcano-island': 'ogasawara-islands', 'nueva-esparta-margarita-island': 'margarita-island',
  'san-andres-providencia': 'san-andres-and-providencia', 'andaman-nicobar-islands': 'andaman-and-nicobar-islands', 'rodrigues-island': 'rodrigues', 'umm-al-qaiwain': 'umm-al-quwain',
  'zil-elwannyen-sesel-aldabra-amirante-islands-farquhar': 'outer-islands-of-seychelles', 'kalimantan-indonesian-borneo': 'kalimantan', 'papua-irian-jaya': 'western-new-guinea',
  'lesser-sunda-islands-bali-timor-indonesia': '', 'morocco-spanish-ceuta-melilla': '', 'line-phoenix-islands-canton-christmas-enderbury-fanning': '',
  'papua-new-guinea-islands-region-admiralty-islands-bougainville-new-britain-new-ireland': '', 'cyprus-british-sovereign-base-areas-of-akrotiri-dhekelia': '',
  'egypt-in-asia-sinai-peninsula': '', 'russia-in-asia-incl-siberia': '', 'equatorial-guinea-rio-muni': '',
  ascension: 'ascension-island', 'samoa-american': 'as', 'korea-north': 'kp', 'korea-south': 'kr', 'virgin-islands-british-tortola-etc': 'vg',
  'virgin-islands-u-s-st-croix-st-john-st-thomas': 'vi', 'united-states-contiguous': 'us', 'congo-democratic-republic-of-kinshasa': 'cd', 'congo-republic-of-brazzaville': 'cg',
  'gambia-the': 'gm', 'st-kitts': 'kn', 'trinidad-tobago': 'tt', 'sao-tome-principe': 'st', 'macau': 'mo', 'hong-kong': 'hk', 'palestine': 'ps', 'reunion': 're',
  'northern-marianas-saipan-tinian': 'mp', 'egypt-in-africa': 'eg', 'turkey-in-asia-anatolia-ankara-izmir': 'tr', 'spitsbergen-svalbard-bear-island': 'sj',
  'french-antarctica-adelie-kerguelen': 'tf', 'norwegian-dependencies-bouvet-peter-i-island-queen-maud-land': 'bv', 'bonaire': 'bq', 'pitcairn-island': 'pn', 'falkland-islands': 'fk', 'south-georgia-the-south-sandwich-islands': 'gs', 'midway-island': 'um', 'wake-island': 'um',
  'argentine-antarctica-antarctic-peninsula': 'aq', 'australian-antarctic-territory-davis-heard-macquarie-mawson': 'aq', 'chilean-antarctic-territory-antarctic-peninsula': 'aq',
  'british-antarctic-territory-antarctic-peninsula-graham-land-south-orkney-south-shetland': 'aq', 'new-zealand-antarctica-ross-dependency': 'aq', 'czech-republic': 'cz' };
function placeTicks(me, list) {
  if (!(me.tcc || []).length || !list || !list.length) return;
  var ids = {}, names = {}; list.forEach(function (p) { ids[p.id] = 1; names[plain(p.n).replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')] = p.id; });
  var left = []; me.places = me.places || [];
  me.tcc.forEach(function (k) {
    var o = String(k).replace(/^tcc-/, ''), id = '', to = '';
    if (o in OLD_TICKS) id = OLD_TICKS[o] ? 'p-' + OLD_TICKS[o] : '';
    else Object.keys(names).concat(Object.keys(ids).map(function (x) { return x.slice(2); })).forEach(function (n) {        // the same name, or that name and more ("fiji-islands")
      if ((o === n || o.indexOf(n + '-') === 0) && n.length > 2 && n.length > to.length) { to = n; id = names[n] || 'p-' + n; }
    });
    if (ids[id]) { if (me.places.indexOf(id) < 0) me.places.push(id); } else left.push(k);
  });
  me.tcc = left;
}
var HERITAGE = null;
function heritage() {            // the World Heritage List, fetched once (and kept offline with the app)
  if (HERITAGE) return Promise.resolve(HERITAGE);
  return fetch('heritage.json?v=' + BUILD).then(function (r) { return r.ok ? r.json() : []; }).then(function (l) {
    HERITAGE = l.map(function (x) {
      var n = String(x[1] || ''), p = plain(n).replace(/^(the|historic centre of|historic center of|old town of|old city of) /, '');
      // names to find in a trip's text: the site's own, and its heart ("Tikal National Park": tikal), never a word too short
      var core = p.replace(/\b(national park|natural park|nature reserve|archaeological (park|site|sites|zone|area|ruins)( of)?|ruins of|pre-hispanic (city|town) of|historic (centre|center|city|town|area)( of)?|old (town|city)( of)?|ancient (city|town)( of)?|city of|town of)\b/g, '')
        .replace(/\s+/g, ' ').trim();
      var aka = [];
      if (p.length >= 8 && !/ and | of the | sites| route| routes| landscape/.test(p)) aka.push(p);
      if (core !== p && core.length >= 5 && core.split(' ').length <= 3 && !/ and |^(of|the)\b/.test(core)) aka.push(core);
      return { id: 'whs-' + x[0], no: x[0], n: n, cc: x[2] ? x[2].split(' ') : [], lat: x[3], lon: x[4], year: x[5], aka: aka };
    });
    return HERITAGE;
  }).catch(function () { return []; });
}
/* collections: lists of places to collect beyond World Heritage (collections.json, from tools/build_collections.py):
   picture-perfect places, waterfalls, towers, ranges, parks, restaurants, paintings. An item is ticked like a sight
   (passport.sites, id c-<list>-<slug>); a list that asks has its places suggested by trips, like World Heritage; the
   traveller's own additions to a list are passport.extra. The seven continents come from the countries been to. */
var COLS = null;
function collections() {
  if (COLS) return Promise.resolve(COLS);
  return fetch('collections.json?v=' + BUILD).then(function (r) { return r.ok ? r.json() : { lists: [] }; }).then(function (d) {
    COLS = (d.lists || []).map(function (L) {
      L.items = L.items.map(function (x) {
        var aka = (x[5] || []).slice(), p = plain(x[1]).replace(/^the /, '').replace(/ \(.*\)$/, '');
        if (L.ask && p.length >= 6 && aka.indexOf(p) < 0) aka.unshift(p);
        return { id: 'c-' + L.id + '-' + x[0], list: L.id, n: x[1], cc: x[2].split(' '), lat: typeof x[3] === 'number' ? x[3] : undefined, lon: x[4],
          aka: L.ask ? aka : [], at: x[6] || '', r: L.r || 10 };
      });
      return L;
    });
    return COLS;
  }).catch(function () { COLS = []; return COLS; });
}
function colItems(askOnly) { var a = []; (COLS || []).forEach(function (L) { if (!askOnly || L.ask) a = a.concat(L.items); }); return a; }
function colOf(id) { return (COLS || []).filter(function (L) { return L.id === id; })[0] || null; }
/* the traveller's own lists (passport.lists): made, named and filled by them, each a collection with its own badge
   (bronze at half its places ticked, silver at three quarters, gold at all) */
function userLists(me) {
  return ((me && me.lists) || []).map(function (u) {
    var n = (u.items || []).length;
    return { id: u.id, user: true, name: u.name || 'My list', icon: u.icon || '⭐', line: u.line || 'Your own list', unit: 'ticked off', ask: false,
      levels: [Math.max(1, Math.ceil(n * 0.5)), Math.max(1, Math.ceil(n * 0.75)), Math.max(1, n)],
      items: (u.items || []).map(function (it) { return { id: it.id, list: u.id, n: it.n, cc: [], at: it.at || '', aka: [], r: 10 }; }) };
  });
}
function listOf(id, me) { return id.indexOf('u-') === 0 ? userLists(me).filter(function (L) { return L.id === id; })[0] || null : colOf(id); }
var LIST_ICONS = '⭐ 🍺 🍷 ☕ 🍣 🍕 🏰 ⛪ 🕌 🏟️ 🎭 🎢 🏖️ 🏝️ 🌋 🗻 🚂 ✈️ 🚢 🐋 🦁 🦒 🐧 🌸 ⛳ 🎿 🤿 🎨 📚 🎵'.split(' ');
function tierBy(have, lv) { return have >= lv[2] ? 'gold' : have >= lv[1] ? 'silver' : have >= lv[0] ? 'bronze' : ''; }
function tierNextBy(have, lv) {
  var steps = [['Bronze', lv[0]], ['Silver', lv[1]], ['Gold', lv[2]]];
  for (var i = 0; i < steps.length; i++) if (have < steps[i][1]) return (steps[i][1] - have) + ' more for ' + steps[i][0];
  return 'Gold';
}
function colHave(L, pb, me) {      // how many of a list the traveller has: ticked, and their own additions
  return L.items.filter(function (x) { return pb.mine[x.id]; }).length + (me.extra || []).filter(function (x) { return x.list === L.id; }).length;
}
var CONTINENTS = [['Africa', '🦁'], ['Antarctica', '🐧'], ['Asia', '🏯'], ['Europe', '🏰'], ['North America', '🗽'], ['Oceania', '🦘'], ['South America', '🦙']];
var CONTINENT_OF_REGION = { europe: 'Europe', 'north-america': 'North America', 'central-america': 'North America', caribbean: 'North America',
  'south-america': 'South America', africa: 'Africa', 'middle-east': 'Asia', asia: 'Asia', oceania: 'Oceania', antarctica: 'Antarctica' };
function continentsBeen(seen) {    // continent: the countries been to there (home included)
  var o = {};
  Object.keys(seen).forEach(function (cc) { var c = CONTINENT_OF_REGION[REGION_OF[cc] || TERR_OF[cc]]; if (c) (o[c] = o[c] || []).push(cc); });
  return o;
}
function plain(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`]/g, "'"); }
function ccOf(g) { return g ? (g.cc || TZ_CC[g.tz] || '') : ''; }
function suffixCC(s) {           // "The Taj Mahal, India": India, when the place itself could not be found
  var a = String(s || '').split(','); if (a.length < 2) return '';
  var c = countryName(a[a.length - 1]); return c ? regionCodes()[c] || '' : '';
}
function landName(cc) { try { return new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(cc) || cc; } catch (e) { return cc; } }
function flagOf(cc) { return /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint.apply(null, cc.split('').map(function (c) { return 127397 + c.charCodeAt(0); })) : '🏳️'; }
function tierOf(have, of) { var f = of ? have / of : 0; return f >= 1 ? 'gold' : f >= 0.75 ? 'silver' : f >= 0.5 ? 'bronze' : ''; }
function tierNext(have, of) {      // "2 more for Silver"
  var steps = [['Bronze', Math.ceil(of * 0.5)], ['Silver', Math.ceil(of * 0.75)], ['Gold', of]];
  for (var i = 0; i < steps.length; i++) if (have < steps[i][1]) return (steps[i][1] - have) + ' more for ' + steps[i][0];
  return 'All of them: Gold';
}
/* everything the shelf says about where its traveller has been and is going: a visit for each trip and country, and
   for each sight a trip passes or names, when (seen: a day that has been; planned: one to come) */
function travels(trips, sights) {
  var now = today(), visits = {}, days = [], tripCC = {}, been = {};     // been: the places of the days been, plain
  var note = function (cc, date, seen, t) {
    var k = t.id + '|' + cc, v = visits[k] = visits[k] || { key: k, cc: cc, tripId: t.id, trip: t.title, seen: false, date: '', soon: '' };
    if (seen) { v.seen = true; if (date && (!v.date || date < v.date)) v.date = date; }
    else if (date && (!v.soon || date < v.soon)) v.soon = date;
    (tripCC[t.id] = tripCC[t.id] || {})[cc] = 1;
  };
  trips.filter(function (t) { return t.kind !== 'event'; }).forEach(function (t) {
    var st = stage(t), r = routeOf(t);
    (t.days || []).forEach(function (d) {
      var when = d.date || t.start || '', seen = st === 'memories' || (st === 'away' && !!d.date && d.date <= now);
      var names = dayStops(d).stops.filter(function (n) { return !r.travel[n] || r.ends[n]; });   // not airports passed through
      var end = placeOf(t, d); if (end && names.indexOf(end) < 0) names.push(end);
      var gs = names.map(function (n) { return t.places && t.places[n]; }).filter(Boolean);
      gs.forEach(function (g) { var cc = ccOf(g); if (cc) note(cc, when, seen, t); });
      if (seen) {                    // the places of the days been, by name (Dubai, Bali): the World List's places of their own
        dayStops(d).stops.concat([end]).forEach(function (n) { if (n) been[plain(String(n).split(',')[0]).trim()] = 1; });
        gs.forEach(function (g) { if (g.n) been[plain(g.n).trim()] = 1; });
      }
      days.push({ t: t, when: when, seen: seen, places: gs,
        text: ' ' + plain([d.title, d.location, d.description].concat((d.items || []).map(function (it) { return it.title; })).join(' \n ')) + ' ' });
    });
    (t.diary || []).forEach(function (en) {          // the diary: written on the way, so seen ("The Great Wall of China, China")
      var g = en.place && t.places && t.places[en.place], cc = ccOf(g) || suffixCC(en.place); if (cc) note(cc, en.date || t.start || '', true, t);
      if (en.place) been[plain(en.place.split(',')[0]).trim()] = 1;
      days.push({ t: t, when: en.date || t.start || '', seen: true, places: g ? [g] : [], text: ' ' + plain(en.place + ' \n ' + (en.text || '')) + ' ' });
    });
    if (st === 'memories' && t.introduction)          // a memory's story
      days.push({ t: t, when: t.start || '', seen: true, places: [], text: ' ' + plain(t.introduction) + ' ' });
  });
  var found = {};                // sight id: {seen, trip, tripId, planned, ptrip}
  // beside a sight: within its reach (10 km; a park's or a reserve's more, set by its collection)
  var near = function (a, b) { var r = b.r || 10, d = r / 111 + 0.1; return Math.abs(a.lat - b.lat) < d && Math.abs(a.lon - b.lon) < d * 3 && km(a, b) < r; };
  (sights || []).forEach(function (s) {
    var placed = typeof s.lat === 'number', res = null;
    days.forEach(function (dy) {
      var named = s.aka.some(function (a) { return dy.text.indexOf(a) >= 0 && new RegExp('[^a-z]' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^a-z]').test(dy.text); })
        && s.cc.some(function (cc) { return (tripCC[dy.t.id] || {})[cc] || dy.text.indexOf(plain(landName(cc))) >= 0; });   // in a country the trip visits
      var beside = placed && dy.places.some(function (g) { return near(g, s); });
      if (!named && !beside) return;
      res = res || { seen: '', trip: '', tripId: '', planned: '', ptrip: '' };
      if (dy.seen) { if (!res.trip || (dy.when && (!res.seen || dy.when < res.seen))) { res.seen = dy.when; res.trip = dy.t.title; res.tripId = dy.t.id; } }
      else if (!res.ptrip || (dy.when && (!res.planned || dy.when < res.planned))) { res.planned = dy.when; res.ptrip = dy.t.title; }
    });
    if (res) found[s.id] = res;
  });
  return { visits: Object.keys(visits).map(function (k) { return visits[k]; }), found: found, been: been };
}
/* one passport per person per app: the phone's owner's, kept in the database (store "passport", id "me") */
function myPassport() {
  return DB.get('passport', 'me').then(function (p) { PP = p || null; return PP; }).catch(function () { return null; });
}
function savePassport(p) { p.id = 'me'; p.updated = new Date().toISOString(); p.created = p.created || p.updated; PP = p; return DB.put('passport', p).then(function () { refreshAvatar(); }); }
function homeCountry(trips, me) {    // the traveller's choice, else where most of their trips begin
  if (me && me.home) return me.home;
  var count = {};
  trips.forEach(function (t) {
    var d = (t.days || [])[0], n = d && (dayStops(d).stops[0] || placeOf(t, d)), cc = ccOf(n && t.places && t.places[n]);
    if (cc) count[cc] = (count[cc] || 0) + 1;
  });
  var best = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0];
  return best && count[best] > 1 ? best : '';
}
/* the whole passport worked out: every stamp (the trips' and the traveller's own), and each country seen or to come */
function passportBook(trips, me, whs, list) {
  var pb = passportBook0(trips, me, whs);
  placeTicks(me, list);
  // the World List: a country once been there (home too), a place of its own named on a trip been on, or ticked
  pb.world = {};
  (list || []).forEach(function (p) {
    var there = p.cc in pb.seen;
    var why = p.main && there ? 'country' : there && p.aka.some(function (a) { return pb.tv.been[a]; }) ? 'trip' : (me.places || []).indexOf(p.id) >= 0 ? 'me' : '';
    if (why) pb.world[p.id] = why;
  });
  pb.worldCount = Object.keys(pb.world).length;
  return pb;
}
function passportBook0(trips, me, whs) {
  var tv = travels(trips, WONDERS.concat(whs || []).concat(colItems(true))), home = homeCountry(trips, me), hidden = me.hidden || [];
  var dated = me.stampDates || {};        // a date the traveller gave a trip's stamp that has none of its own (a memory with no dates)
  var stamps = tv.visits.filter(function (v) { return hidden.indexOf(v.key) < 0; }).map(function (v) {
    return { key: v.key, cc: v.cc, date: v.seen ? (v.date || dated[v.key] || '') : v.soon, seen: v.seen, trip: v.trip, tripId: v.tripId, mine: false, pics: picsOf(me, 'cc-' + v.cc).length };
  }).concat((me.visits || []).map(function (v) { return { key: 'me|' + v.id, id: v.id, cc: v.cc, date: v.date || '', seen: true, trip: '', note: v.note || '', mine: true, pics: picsOf(me, 'cc-' + v.cc).length }; }));
  var seen = {}, soon = {};
  stamps.forEach(function (s) { if (s.seen) seen[s.cc] = (seen[s.cc] || 0) + 1; });
  stamps.forEach(function (s) { if (!s.seen && !seen[s.cc] && s.cc !== home) soon[s.cc] = s.date; });
  if (home) seen[home] = seen[home] || 0;           // home counts for its region, without a stamp of its own
  // sights: seen only as the traveller says (sites); the trips' others are suggestions until answered (notSites: "no")
  var mine = {}; (me.sites || []).forEach(function (x) { mine[x.id] = x; });
  var no = me.notSites || [], ask = [], soonSights = {};
  Object.keys(tv.found).forEach(function (id) {
    var f = tv.found[id];
    if (mine[id]) return;
    if (f.trip && no.indexOf(id) < 0) ask.push(id);
    else if (!f.trip && f.ptrip) soonSights[id] = f;
  });
  return { tv: tv, home: home, stamps: stamps, seen: seen, soon: soon, mine: mine, ask: ask, soonSights: soonSights };
}
/* the world map in the passport (world.json, from Natural Earth: tools/build_world.py): every country and territory an
   outline (or, too small to see, a dot at where it is), the visited ones coloured in and home in gold */
var WORLD = null;
function worldMap() {
  if (WORLD) return Promise.resolve(WORLD);
  return fetch('world.json?v=' + BUILD).then(function (r) { return r.ok ? r.json() : {}; }).then(function (m) { WORLD = m; return m; }).catch(function () { return {}; });
}
function worldSVG(world, seen, home) {
  var ccs = Object.keys(world || {});
  if (!ccs.length) return '<p class="small">The map could not be loaded.</p>';
  var cls = function (cc) { return cc === home ? 'home' : cc in seen ? 'on' : ''; };
  var shapes = ccs.filter(function (cc) { return world[cc][0]; }).map(function (cc) {
    return '<path d="' + world[cc][0] + '" class="' + cls(cc) + '" data-cc="' + cc + '"><title>' + h(landName(cc)) + '</title></path>';
  }).join('');
  var dots = ccs.filter(function (cc) { return cls(cc) && world[cc][3] < 4; }).map(function (cc) {        // too small to see: a dot
    return '<circle cx="' + world[cc][1] + '" cy="' + world[cc][2] + '" r="3" class="dot ' + cls(cc) + '" data-cc="' + cc + '"><title>' + h(landName(cc)) + '</title></circle>';
  }).join('');
  return '<svg class="pp-world" viewBox="0 0 720 284" role="img" aria-label="A world map with the countries visited coloured in">' + shapes + dots + '</svg>';
}
function siteFinder(whs) {        // a sight by its id: a wonder, a World Heritage site or a place in a collection
  var by = {}; WONDERS.concat(whs || []).concat(colItems()).forEach(function (s) { by[s.id] = s; });
  return function (id) { return by[id] || null; };
}
/* photos on a country ("cc-GT") or a sight ("whs-64", "w7-machu"): passport.pics, the photos kept like a book's */
function picsOf(me, key) { return (me && me.pics && me.pics[key]) || []; }
function passportPhotoIds(me) { var a = []; Object.keys((me && me.pics) || {}).forEach(function (k) { a = a.concat(me.pics[k] || []); }); return a; }
function picsSheet(me, key, title, done) {
  var s = $('#sheet');
  var drawS = function () {
    var ids = picsOf(me, key);
    s.innerHTML = '<div class="sheet-in pp-sheet"><h3>' + title + '</h3>'
      + (ids.length ? '<div class="pp-pics">' + ids.map(function (id) {
          return '<span class="pp-pic"><img data-photo="' + h(id) + '" alt=""><button class="pp-x" data-del="' + h(id) + '" aria-label="Take this photo out">×</button></span>';
        }).join('') + '</div>' : '<p class="small">No photos here yet. Add the ones you took there.</p>')
      + '<button class="btn" id="ppAddPics">📷 Add photos</button> <button class="link" id="ppPicsClose">Close</button></div>';
    s.hidden = false; fillPhotos(s);
    $('#ppAddPics').onclick = function () {
      pickPhotos(true).then(function (got) {
        if (!got || !got.length) return;
        me.pics = me.pics || {}; me.pics[key] = picsOf(me, key).concat(got);
        return savePassport(me).then(function () { toast(got.length === 1 ? 'Photo added' : got.length + ' photos added'); drawS(); });
      });
    };
    $$('[data-del]', s).forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Take this photo out?')) return;
        me.pics[key] = picsOf(me, key).filter(function (x) { return x !== b.dataset.del; });
        DB.del('photos', b.dataset.del); savePassport(me).then(drawS);
      };
    });
    $('#ppPicsClose').onclick = function () { s.hidden = true; if (done) done(); };
  };
  drawS();
}
function tickSite(me, id, on, date) {    // seen, or not after all
  me.sites = (me.sites || []).filter(function (x) { return x.id !== id; });
  me.notSites = (me.notSites || []).filter(function (x) { return x !== id; });
  if (on) me.sites.push({ id: id, date: date || '', note: '' });
}
/* the World Heritage sites by country: {cc: [sites]} (a site across borders is in each of its countries) */
function heritageByCountry(whs) {
  var by = {}; (whs || []).forEach(function (s) { s.cc.forEach(function (cc) { (by[cc] = by[cc] || []).push(s); }); });
  return by;
}
function shortTrip(s) { return String(s || '').split(/:|\s[–—-]\s/)[0].trim(); }
function stampDate(s) {          // "12 MAR 2019", "MAR 2019" or "2019"
  s = String(s || '');
  if (/^\d{4}$/.test(s)) return s;
  if (/^\d{4}-\d{2}$/.test(s)) return new Date(s + '-15T12:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }).toUpperCase();
  if (!validDate(s)) return '';
  return new Date(s + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
}
function cleanVisitDate(s) {     // what the traveller typed: 2019, 2019-03, 2019-03-12, 12/03/2019, March 2019 → a sortable date or ''
  s = String(s || '').trim(); if (!s) return '';
  if (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(s)) return s;
  var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s); if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  var d = new Date('1 ' + s); if (!isNaN(d) && /\d{4}/.test(s)) return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
  m = /(\d{4})/.exec(s); return m ? m[1] : '';
}
var INKS = ['#1f4e9c', '#a3242b', '#2b6e3f', '#6b3fa0', '#0b6e78', '#8a4b0f', '#b0306a', '#3d4b8f'];
function stampHTML(s, i) {
  var k = s.cc.charCodeAt(0) * 7 + s.cc.charCodeAt(1) * 13 + i * 5, shape = ['round', 'rect', 'oval'][k % 3], rot = ((k * 37) % 21) - 10, date = stampDate(s.date);
  return '<button class="stamp ' + shape + (s.seen ? '' : ' st-soon') + '" data-key="' + h(s.key) + '" style="--ink:' + INKS[k % INKS.length] + ';--rot:' + rot + 'deg">'
    + (s.pics ? '<span class="st-cam" title="' + s.pics + ' photos">📷</span>' : '')
    + '<span class="st-flag">' + flagOf(s.cc) + '</span><b' + (landName(s.cc).length > 11 ? ' class="long"' : '') + '>' + h(landName(s.cc).toUpperCase()) + '</b>'
    + '<small>' + (s.seen ? (date ? 'ARRIVED' : 'VISITED') : 'PLANNED') + '</small>' + (date ? '<span class="st-date">' + date + '</span>' : '')
    + (s.trip ? '<small class="st-trip">' + h(shortTrip(s.trip)) + '</small>' : s.note ? '<small class="st-trip">' + h(s.note) + '</small>' : '') + '</button>';
}
function passportView() {
  return Promise.all([DB.all('trips'), myPassport(), heritage(), worldMap(), worldList(), collections()]).then(function (r0) {
    var trips = r0[0].filter(function (t) { return t.kind !== 'event'; }), whs = r0[2], whsBy = heritageByCountry(whs), world = r0[3];
    var fresh = !r0[1], me = r0[1] || { id: 'me', name: owner(), home: '', photo: '', visits: [], hidden: [], sites: [], notSites: [] };
    var draw = function () {
      var pb = passportBook(trips, me, whs, r0[4]), home = pb.home, seenCC = Object.keys(pb.seen), tv = pb.tv;
      var places = r0[4].length ? pb.worldCount : seenCC.length;      // counted on the Wayshelf World List
      var site = siteFinder(whs), nWhs = Object.keys(pb.mine).filter(function (id) { return id.indexOf('whs-') === 0; }).length;
      var wonders = WONDERS.filter(function (w) { return pb.mine[w.id]; }).length;
      var whsCountries = Object.keys(whsBy).map(function (cc) {
        var l = whsBy[cc], have = l.filter(function (s) { return pb.mine[s.id]; }).length, soon = l.filter(function (s) { return pb.soonSights[s.id]; }).length;
        return { cc: cc, of: l.length, have: have, soon: soon, tier: tierOf(have, l.length), then: tierOf(have + soon, l.length) };
      }).filter(function (x) { return x.have || x.soon; }).sort(function (a, b) { return b.have - a.have || b.soon - a.soon || landName(a.cc).localeCompare(landName(b.cc)); });
      var whsTier = nWhs >= 250 ? 'gold' : nWhs >= 100 ? 'silver' : nWhs >= 25 ? 'bronze' : '';
      var abroad = seenCC.filter(function (cc) { return cc !== home; });
      var nCountries = abroad.filter(function (cc) { return !TERR_OF[cc]; }).length, nTerr = abroad.filter(function (cc) { return TERR_OF[cc]; }).length;
      var planned = Object.keys(pb.soon);
      var regions = REGIONS.map(function (r) {
        var have = r.cc.filter(function (cc) { return cc in pb.seen; }).length, soon = r.cc.filter(function (cc) { return cc in pb.soon; }).length;
        return { r: r, have: have, soon: soon, tier: tierOf(have, r.cc.length), then: tierOf(have + soon, r.cc.length) };
      });
      var explored = regions.filter(function (x) { return x.have; }).length;
      var name = me.name || owner();
      var firstYear = pb.stamps.filter(function (s) { return s.seen && s.date; }).map(function (s) { return s.date; }).sort()[0];
      var earned = regions.filter(function (x) { return x.tier; }).length + whsCountries.filter(function (x) { return x.tier; }).length
        + (tierOf(wonders, WONDERS.length) ? 1 : 0) + (whsTier ? 1 : 0) + (nCountries >= 10 ? 1 : 0) + (places >= 100 ? 1 : 0);
      var no = 'WS' + String(Math.abs(Array.prototype.reduce.call(name || 'wayshelf', function (a, ch) { return (a * 31 + ch.charCodeAt(0)) | 0; }, 7)) % 10000000).padStart(7, '0');
      var mrzName = plain(name || 'Traveller').toUpperCase().replace(/[^A-Z ]/g, '').trim().replace(/\s+/g, '<');
      var mrz1 = ('P<WAY' + mrzName + '<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<').slice(0, 44);
      var mrz2 = (no + '<' + String(nCountries).padStart(3, '0') + 'C' + String(nTerr).padStart(2, '0') + 'T' + (home || 'XX') + '<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<').slice(0, 44);
      var initials = (name || '?').split(/\s+|&|and/i).filter(Boolean).map(function (w) { return w[0]; }).join('').slice(0, 3).toUpperCase();
      var codes = REGIONS.reduce(function (a, r) { return a.concat(r.cc); }, []).concat(Object.keys(TERR_OF))
        .sort(function (a, b) { return landName(a).localeCompare(landName(b)); });

      var cover = '<section class="pp-cover"><div class="pp-crest"><img src="icons/symbol-480.png" alt=""></div><p class="pp-word">PASSPORT</p>'
        + '<p class="pp-sub">Wayshelf · Your Life Library</p><p class="pp-name">' + h(name || 'Traveller') + '</p></section>';

      var id = '<section class="pp-page pp-id"><p class="pp-head">Traveller · Voyageur · Viajero</p>'
        + (fresh ? '<p class="pp-welcome">This is <b>your</b> passport, kept on this phone. Check your name and home, and tap the photo to add one. Your trips stamp it by themselves, and you can add the countries you have been to before.</p>' : '')
        + '<div class="pp-idrow"><label class="pp-photo" title="Add your photo">' + (me.photo ? '<img src="' + h(me.photo) + '" alt="">' : '<span>' + h(initials || '?') + '</span>')
        + '<input type="file" accept="image/*" id="ppPhoto" hidden></label><dl>'
        + '<dt>Name</dt><dd><textarea id="ppName" class="pp-in" rows="1" placeholder="Your name" autocomplete="name">' + h(name) + '</textarea></dd>'
        + '<dt>Home</dt><dd><select id="ppHome" aria-label="Home country"><option value="">Choose…</option>' + codes.map(function (c) {
            return '<option value="' + c + '"' + (c === home ? ' selected' : '') + '>' + h(landName(c)) + '</option>'; }).join('') + '</select></dd>'
        + '<dt>Passport no.</dt><dd class="mono">' + no + '</dd>'
        + '<dt>Travelling since</dt><dd>' + (firstYear ? firstYear.slice(0, 4) : '—') + '</dd>'
        + (titleOf(places) ? '<dt>Title</dt><dd>' + titleOf(places)[2] + ' ' + h(titleOf(places)[1]) + '</dd>' : '') + '</dl></div>'
        + '<div class="pp-stats"><span><b>' + nCountries + '</b>countries visited</span>' + (nTerr ? '<span><b>' + nTerr + '</b>' + (nTerr === 1 ? 'territory' : 'territories') + '</span>' : '')
        + '<span class="pp-tap" data-whs-list="1" role="button" tabindex="0"><b>' + nWhs + '</b>World Heritage sites</span><span><b>' + explored + '</b>regions explored</span><span><b>__EARNED__</b>badges earned</span>'
        + (planned.length ? '<span><b>' + planned.length + '</b>still to come</span>' : '') + '</div>'
        + '<p class="pp-mrz">' + h(mrz1) + '<br>' + h(mrz2) + '</p></section>';

      // stamps: every visit, the oldest first, then those undated, then the countries still to come
      // only where the traveller has been: a trip to come stamps nothing until its days have passed
      var list = pb.stamps.filter(function (s) { return s.seen && s.cc !== home; }).sort(function (a, b) { return (b.date || '0') < (a.date || '0') ? -1 : (b.date || '0') > (a.date || '0') ? 1 : 0; });     // the newest first; undated at the end
      var stamps = '<section class="pp-page"><div class="pp-headrow"><p class="pp-head">Visas · Stamps</p><a class="btn small" href="#/passport/countries">＋ Add countries</a></div>'
        + (list.length ? '<p class="small pp-tip">' + list.filter(function (s) { return s.seen; }).length + ' stamps. Tap one to see it, add another visit or take it out.'
          + (list.some(function (s) { return !s.date; }) ? ' <button class="link" id="ppDates">' + list.filter(function (s) { return !s.date; }).length + ' without a date: 📋 dates from a list</button>' : '') + '</p><div class="pp-stamps">' + list.map(stampHTML).join('') + '</div>'
          : '<p class="small">Your stamps appear here as you travel: every country on your trips and memories. Add the countries you have been to before with <b>＋ Add countries</b>.</p>') + '</section>';

      // a badge; with tap (its data-… attribute), a tap opens the places it counts, to tick or untick
      var medal = function (icon, title, tier, line, pct, next, soon, tap) {
        return '<div ' + (tap ? tap + ' role="button" tabindex="0" title="Edit the places for this badge" ' : '') + 'class="' + (tap ? 'pp-tap pp-edit ' : '') + 'medal ' + (tier || 'none') + '"><div class="m-disc"><span>' + icon + '</span>' + (tier ? '<i>' + tier + '</i>' : '') + '</div>'
          + '<div class="m-txt"><b>' + h(title) + '</b><small>' + line + '</small><div class="m-bar"><i style="width:' + Math.min(100, pct).toFixed(0) + '%"></i></div>'
          + '<small class="m-next">' + h(next) + (soon ? ' · ' + soon : '') + '</small></div></div>';
      };
      var Tier = function (t) { return t ? t[0].toUpperCase() + t.slice(1) : ''; };
      var started = regions.filter(function (x) { return x.have || x.soon; }), rest = regions.filter(function (x) { return !x.have && !x.soon; });
      var globe = nCountries >= 50 ? 'gold' : nCountries >= 25 ? 'silver' : nCountries >= 10 ? 'bronze' : '';
      var century = places >= 200 ? 'gold' : places >= 150 ? 'silver' : places >= 100 ? 'bronze' : '';
      var rank = MILESTONES.filter(function (m) { return places >= m[0]; }).pop(), next = MILESTONES.filter(function (m) { return places < m[0]; })[0];
      var badges = '<section class="pp-page"><p class="pp-head">Badges · Regions explored</p><p class="small">Bronze for half of a region\'s countries, silver for three quarters, gold for every one.</p>'
        + medal('🌍', 'Globetrotter', globe, nCountries + (nCountries === 1 ? ' country' : ' countries') + (nTerr ? ' and ' + nTerr + (nTerr === 1 ? ' territory' : ' territories') : ''), Math.min(100, nCountries / 50 * 100),
            nCountries >= 50 ? 'Gold' : (nCountries < 10 ? 10 - nCountries + ' more for Bronze' : nCountries < 25 ? 25 - nCountries + ' more for Silver' : 50 - nCountries + ' more for Gold'), '', 'data-badge="globe"')
        // World 100: 100 places on the Wayshelf World List, home included
        + medal('💯', 'World 100', century, places + ' of 100 places on the World List' + (century ? ' · ' + Tier(century) : ''), Math.min(100, places),
            places >= 200 ? 'Gold' : places < 100 ? 100 - places + ' more for World 100' : places < 150 ? 150 - places + ' more for Silver' : 200 - places + ' more for Gold', '', 'data-badge="century"')
        // the milestones on the way, each with its name: where the traveller has got to, and the next
        + '<div class="pp-miles">' + (!rank ? '<p>Your first title comes at 10 places.</p>'
          : '<p>You are ' + (/^[AEIOU]/.test(rank[1]) ? 'an' : 'a') + ' <b>' + h(rank[1]) + '</b> ' + rank[2] + '</p>')
        + '<ol>' + MILESTONES.map(function (m) {
          return '<li class="' + (places >= m[0] ? 'got' : m === next ? 'next' : '') + '"><span>' + m[2] + '</span><b>' + h(m[1]) + '</b><small>' + m[0]
            + (m === next ? ' · ' + (m[0] - places) + ' to go' : '') + '</small></li>';
        }).join('') + '</ol></div>'
        + '<p class="small pp-note">Counted on the Wayshelf World List: ' + (r0[4].length ? r0[4].length + ' places, ' : '') + 'every country and territory, and the islands and regions '
        + 'that stand on their own (Sicily, Alaska, the Canary Islands). A country you have been to counts; its own places count when a trip names them, or when you tick them.</p>'
        + '<p class="pp-listgo"><a class="btn small" href="#/passport/places">＋ Tick off places</a></p>'
        + started.map(function (x) {
          return medal(x.r.icon, x.r.name, x.tier, x.have + ' of ' + x.r.cc.length + ' countries' + (x.tier ? ' · ' + Tier(x.tier) : ''), x.have / x.r.cc.length * 100,
            tierNext(x.have, x.r.cc.length), x.soon ? '+' + x.soon + ' on trips to come' + (x.then && x.then !== x.tier ? ' (' + Tier(x.then) + ')' : '') : '', 'data-region="' + x.r.id + '"');
        }).join('')
        + (rest.length ? '<p class="small pp-rest">Still to explore: ' + rest.map(function (x) { return '<button class="link" data-region="' + x.r.id + '">' + x.r.icon + ' ' + h(x.r.name) + '</button>'; }).join(' · ') + '</p>' : '')
        + '<p class="small pp-tip">Tap a badge to tick or untick its places.</p></section>';

      // sights: the trips' suggestions to answer, then the World Heritage List, the Seven Wonders and each country's sites
      var askList = pb.ask.map(site).filter(Boolean).sort(function (a, b) { return (pb.tv.found[a.id].seen || '9') < (pb.tv.found[b.id].seen || '9') ? -1 : 1; });
      var ask = askList.length ? '<div class="pp-ask"><p><b>Your trips passed ' + (askList.length === 1 ? 'this' : 'these ' + askList.length) + '. Did you see ' + (askList.length === 1 ? 'it' : 'them') + '?</b></p><ul>'
        + askList.slice(0, 40).map(function (s) {
          var f = pb.tv.found[s.id];
          return '<li><span>' + s.cc.map(flagOf).join('') + ' <b>' + h(s.n) + '</b><small>' + h(shortTrip(f.trip)) + (f.seen ? ' · ' + h(validDate(f.seen) ? niceDate(f.seen, true) : stampDate(f.seen)) : '') + '</small></span>'
            + '<span class="pp-yn"><button class="btn small" data-yes="' + h(s.id) + '">✓ Seen it</button><button class="link small" data-no="' + h(s.id) + '">Not this time</button></span></li>';
        }).join('') + '</ul>' + (askList.length > 40 ? '<p class="small">And ' + (askList.length - 40) + ' more, after these.</p>' : '') + '</div>' : '';
      var soonList = Object.keys(pb.soonSights).map(site).filter(Boolean);
      var cols = '<section class="pp-page"><div class="pp-headrow"><p class="pp-head">Wonders · World Heritage</p><a class="btn small" href="#/passport/sites">＋ Add sites</a></div>' + ask
        + medal('🏛️', 'UNESCO World Heritage', whsTier, nWhs + ' of ' + whs.length + ' sites seen' + (whsTier ? ' · ' + Tier(whsTier) : ''), Math.min(100, nWhs / 250 * 100),
            nWhs >= 250 ? 'Gold' : nWhs < 25 ? 25 - nWhs + ' more for Bronze' : nWhs < 100 ? 100 - nWhs + ' more for Silver' : 250 - nWhs + ' more for Gold',
            soonList.filter(function (s) { return s.no; }).length ? '+' + soonList.filter(function (s) { return s.no; }).length + ' on trips to come' : '', 'data-whs-list="1"')
        + medal('✨', 'The New Seven Wonders', tierOf(wonders, 7), wonders + ' of 7 seen' + (tierOf(wonders, 7) ? ' · ' + Tier(tierOf(wonders, 7)) : ''), wonders / 7 * 100, tierNext(wonders, 7), '', 'data-wonders="1"')
        + '<ul class="pp-sights">' + WONDERS.map(function (w) {
          var on = pb.mine[w.id], soon = pb.soonSights[w.id];
          return '<li class="' + (on ? 'pp-seen' : soon ? 'pp-soon' : '') + '">' + (on ? '✓' : soon ? '◌' : '·') + ' ' + h(w.n) + (soon && !on ? ' <small>on ' + h(shortTrip(soon.ptrip)) + '</small>' : '') + '</li>';
        }).join('') + '</ul>'
        + (whsCountries.length ? '<p class="pp-sub2">World Heritage by country</p>' + whsCountries.map(function (x) {
          return medal(flagOf(x.cc), landName(x.cc), x.tier, x.have + ' of ' + x.of + ' sites' + (x.tier ? ' · ' + Tier(x.tier) : ''), x.have / x.of * 100, tierNext(x.have, x.of),
            x.soon ? '+' + x.soon + ' on trips to come' + (x.then && x.then !== x.tier ? ' (' + Tier(x.then) + ')' : '') : '', 'data-landbadge="' + x.cc + '"');
        }).join('') : '<p class="small">Tick the World Heritage sites you have seen with <b>＋ Add sites</b>: each country\'s sites earn a badge of their own.</p>')
        + '<p class="small pp-tip">Tap a badge to tick or untick its sites.</p></section>';

      // collections: the seven continents (from the countries), then each list of places to collect, with its badge
      var conts = continentsBeen(pb.seen), nCont = Object.keys(conts).length, contTier = tierBy(nCont, [3, 5, 7]);
      var colRows = (r0[5] || []).concat(userLists(me)).map(function (L) { var hv = colHave(L, pb, me); return { L: L, have: hv, tier: tierBy(hv, L.levels) }; });
      var colsPage = '<section class="pp-page"><p class="pp-head">Collections · Places to collect</p>'
        + '<p class="small">More to collect than World Heritage: tap a badge to tick its places, add your photos or share it.</p>'
        + medal('🌐', 'The Seven Continents', contTier, nCont + ' of 7 continents' + (nCont ? ': ' + CONTINENTS.filter(function (c) { return conts[c[0]]; }).map(function (c) { return c[1]; }).join(' ') : ''),
            nCont / 7 * 100, tierNextBy(nCont, [3, 5, 7]), '', 'data-badge="continents"')
        + colRows.map(function (x) {
          return medal(x.L.icon, x.L.name, x.tier, x.have + ' of ' + x.L.items.length + ' ' + h(x.L.unit) + (x.tier ? ' · ' + Tier(x.tier) : ''),
            Math.min(100, x.have / x.L.levels[2] * 100), x.L.items.length ? tierNextBy(x.have, x.L.levels) : 'Nothing on it yet', x.L.user ? 'your own list' : '', 'data-col="' + x.L.id + '"');
        }).join('')
        + '<div class="pp-newlist"><button class="btn ghost" id="ppNewList">＋ Make your own list</button><p class="small">Pubs, castles, golf courses, football grounds: any list you like, with a badge of its own.</p></div></section>';

      var map = '<section class="pp-page"><div class="pp-headrow"><p class="pp-head">Your world</p><button class="btn ghost small" id="ppZoom">Zoom in</button></div>'
        + '<div class="pp-mapwrap" id="ppMap">' + worldSVG(world, pb.seen, home) + '</div>'
        + '<p class="small pp-legend"><i class="on"></i>Visited <i class="home"></i>Home · ' + nCountries + (nCountries === 1 ? ' country' : ' countries') + (nTerr ? ' and ' + nTerr + (nTerr === 1 ? ' territory' : ' territories') : '') + ' coloured in. Tap a country for its World Heritage sites, its places and photos.</p></section>';
      // away now: today's country, and the sights beside today's places, a tap from their photos
      var away = trips.filter(function (t) { return stage(t) === 'away'; })[0], here = null;
      if (away) {
        var dd = (away.days || []).filter(function (d) { return d.date && d.date <= today(); }).pop();
        var gs = dd ? dayStops(dd).stops.concat([placeOf(away, dd)]).map(function (n) { return away.places && away.places[n]; }).filter(Boolean) : [];
        if (gs.length) here = { cc: ccOf(gs[gs.length - 1]), sights: WONDERS.concat(whs).filter(function (s) { return typeof s.lat === 'number' && gs.some(function (g) { return km(g, s) < 25; }); }) };
      }
      var todayCard = here && here.cc ? '<section class="pp-today"><p><b>📷 You are in ' + flagOf(here.cc) + ' ' + h(landName(here.cc)) + ' today.</b> Add your photos as you go.</p><div class="row-btns">'
        + '<button class="btn small" data-tp="cc-' + here.cc + '">Photos of ' + h(landName(here.cc)) + (picsOf(me, 'cc-' + here.cc).length ? ' (' + picsOf(me, 'cc-' + here.cc).length + ')' : '') + '</button>' + newsButton(away)
        + here.sights.slice(0, 6).map(function (s) { return '<button class="btn ghost small" data-tp="' + h(s.id) + '">' + h(s.n) + (picsOf(me, s.id).length ? ' (' + picsOf(me, s.id).length + ')' : '') + '</button>'; }).join('') + '</div></section>' : '';
      // the cover, like a real passport, with the badges earned pinned to it
      var pins = [];
      if (century) pins.push(['💯', 'World 100', century]);
      if (globe) pins.push(['🌍', 'Globetrotter', globe]);
      regions.filter(function (x) { return x.tier; }).forEach(function (x) { pins.push([x.r.icon, x.r.name, x.tier]); });
      if (whsTier) pins.push(['🏛️', 'World Heritage', whsTier]);
      if (tierOf(wonders, 7)) pins.push(['✨', 'The Seven Wonders', tierOf(wonders, 7)]);
      whsCountries.filter(function (x) { return x.tier; }).forEach(function (x) { pins.push([flagOf(x.cc), landName(x.cc) + "'s World Heritage", x.tier]); });
      if (contTier) pins.push(['🌐', 'The Seven Continents', contTier]);
      colRows.filter(function (x) { return x.tier; }).forEach(function (x) { pins.push([x.L.icon, x.L.name, x.tier]); });
      earned += (contTier ? 1 : 0) + colRows.filter(function (x) { return x.tier; }).length;
      var rankNow = titleOf(places);
      cover = passportCover(name, rankNow, pins);
      show(brandbar() + '<main class="passport">' + (away ? nextCardHTML(away) : '') + todayCard + cover + id.replace('__EARNED__', earned) + map + stamps + badges + cols + colsPage + '<p class="small center" id="ppNote"></p>'
        + inviteCard('Invite family and friends to keep their own passport: who has been where, and who will be first to 100 places?') + '</main>', function () {
        tabbar('trips');
        var sel = $('#ppHome'); if (sel) sel.onchange = function () { me.home = sel.value; savePassport(me).then(draw); };
        var nm = $('#ppName');
        if (nm) {                         // the name on as many lines as it needs, never cut off
          var fit = function () { nm.style.height = 'auto'; nm.style.height = nm.scrollHeight + 'px'; };
          fit(); nm.oninput = fit;
          nm.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); nm.blur(); } };
          nm.onchange = function () { me.name = nm.value.replace(/\s+/g, ' ').trim(); savePassport(me).then(draw); };
        }
        var f = $('#ppPhoto'); if (f) f.onchange = function () {
          var file = f.files && f.files[0]; if (!file) return;
          var img = new Image(), url = URL.createObjectURL(file);
          img.onload = function () {        // a small square picture, kept on this phone
            var s = Math.min(img.width, img.height), cv = document.createElement('canvas'); cv.width = cv.height = 360;
            cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 360, 360);
            me.photo = cv.toDataURL('image/jpeg', 0.82); URL.revokeObjectURL(url); savePassport(me).then(draw);
          };
          img.src = url;
        };
        $$('.stamp[data-key]').forEach(function (b) {
          b.onclick = function () { var st = pb.stamps.filter(function (s) { return s.key === b.dataset.key; })[0]; if (st) stampSheet(st, me, draw); };
        });
        if ($('#ppDates')) $('#ppDates').onclick = function () { datesSheet(me, pb.stamps, home, draw); };
        $$('[data-tp]').forEach(function (b) {          // today's photos
          b.onclick = function () { var k = b.dataset.tp, s0 = k.indexOf('cc-') === 0 ? null : site(k);
            picsSheet(me, k, s0 ? h(s0.n) : flagOf(k.slice(3)) + ' ' + h(landName(k.slice(3))), draw); };
        });
        // the map: a country's name when tapped; zoom in twice, then back out
        var mp = $('#ppMap'), z = 1;
        if (mp) mp.onclick = function (ev) { var t = ev.target.closest('[data-cc]'); if (t) countrySheet(t.dataset.cc, me, whs, r0[4], draw); };      // a country, close up
        var zb = $('#ppZoom'); if (zb) zb.onclick = function () {
          z = z >= 3 ? 1 : z + 1; mp.className = 'pp-mapwrap z' + z; zb.textContent = z >= 3 ? 'Zoom out' : 'Zoom in';
          mp.scrollLeft = (mp.scrollWidth - mp.clientWidth) / 2.4; mp.scrollTop = (mp.scrollHeight - mp.clientHeight) / 3;
        };
        // a badge tapped: the places it counts, to tick or untick (the scroll kept, so the badge is still there after)
        var again = function () { var y = window.scrollY; draw(); window.scrollTo(0, y); };
        var tap = function (sel, open) {
          $$(sel).forEach(function (b) { b.onclick = function () { open(b); };
            if (b.tagName !== 'BUTTON') b.onkeydown = function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(b); } }; });
        };
        tap('[data-whs-list]', function () { whsListSheet(me, whs, again); });          // the World Heritage sites seen, by country
        tap('[data-wonders]', function () { wondersSheet(me, again); });
        tap('[data-landbadge]', function (b) { countrySheet(b.dataset.landbadge, me, whs, r0[4], again); });
        tap('[data-region]', function (b) { regionSheet(b.dataset.region, me, again); });
        tap('.medal[data-col]', function (b) { collectionSheet(b.dataset.col, me, again); });
        tap('#ppNewList', function () { listEditSheet(null, me, again); });
        if (OPEN_LIST) { var ol = OPEN_LIST; OPEN_LIST = null; if (listOf(ol, me)) collectionSheet(ol, me, again); }      // a list just added from a link
        tap('.medal[data-badge]', function (b) { badgeSheet(b.dataset.badge, me, again); });
        // the traveller's answer to a suggestion: seen (on the day the trip passed it) or not this time
        $$('[data-yes]').forEach(function (b) { b.onclick = function () { var id = b.dataset.yes; tickSite(me, id, true, (pb.tv.found[id] || {}).seen); keepPlace(draw); }; });
        $$('[data-no]').forEach(function (b) { b.onclick = function () { var id = b.dataset.no; me.notSites = (me.notSites || []).concat([id]); keepPlace(draw); }; });
        function keepPlace(again) { var y = window.scrollY; savePassport(me).then(function () { again(); window.scrollTo(0, y); }); }
      });
    };
    draw();
    if (fresh) savePassport(me);       // opened once: it is this person's now (the shelf stops offering it)
    // trips whose places are not worked out yet (never shown on a map): found now, then the passport is drawn again
    var todo = trips.filter(function (t) { return t.placesV !== PLACES_VERSION || tripPlaces(t).some(function (n) { return !(t.places && n in t.places); }); });
    if (!todo.length || !navigator.onLine) return;
    var left = todo.length, note = function () { var n = $('#ppNote'); if (n) n.textContent = left ? 'Finding the places of ' + left + ' more trip' + (left > 1 ? 's' : '') + '…' : ''; };
    note();
    return todo.reduce(function (p, t) {
      return p.then(function () { if (location.hash !== '#/passport') return; return ensurePlaces(t).catch(function () {}).then(function () { left--; note(); }); });
    }, Promise.resolve()).then(function () { if (location.hash === '#/passport') draw(); });
  });
}
/* a stamp, close up: the traveller's own can be dated, noted or taken out; a trip's can be taken out (a place put in
   the wrong country), and any country can have another visit added */
function stampSheet(st, me, done) {
  var s = $('#sheet'), date = stampDate(st.date);
  var save = function () { return savePassport(me).then(function () { s.hidden = true; done(); }); };
  s.innerHTML = '<div class="sheet-in pp-sheet"><h3>' + flagOf(st.cc) + ' ' + h(landName(st.cc)) + '</h3>'
    + (st.key === 'new' ? '' : st.mine
      ? '<p class="small">Added by you.</p><label class="fld"><span>When (a date, a month or a year)</span><input id="ppvDate" value="' + h(st.date) + '" placeholder="e.g. 2019, 2019-03 or 12/03/2019"></label>'
        + '<label class="fld"><span>A note (optional)</span><input id="ppvNote" value="' + h(st.note || '') + '" placeholder="e.g. Honeymoon"></label>'
        + '<button class="btn" id="ppvSave">Save</button> <button class="link danger" id="ppvDel">Take this stamp out</button>'
      : '<p>' + (st.seen ? 'Arrived ' + (date ? h(validDate(st.date) ? niceDate(st.date, true) : date) + ' ' : '') + 'on' : 'Planned on') + ' <a href="#/trip/' + h(st.tripId) + '">' + h(st.trip) + '</a>.</p>'
        + '<button class="link danger" id="ppvHide">Take this stamp out</button><p class="small">For a place your trip put in the wrong country. The trip itself is not changed.</p>')
    + (st.key === 'new' ? '<p class="small">A visit to ' + h(landName(st.cc)) + ': a stamp with its date.</p>' : '<hr><p class="small">Another visit to ' + h(landName(st.cc)) + '?</p>')
    + '<label class="fld"><span>When (a date, a month or a year; or leave empty)</span><input id="ppvNew" placeholder="e.g. 2015"></label>'
    + '<button class="btn ghost" id="ppvAdd">＋ Add a visit</button> <button class="link" data-act="sheet-close">Close</button>'
    + (st.key === 'new' ? '' : '<hr><button class="btn ghost" id="ppvLand">🏛️ World Heritage and places in ' + h(landName(st.cc)) + '</button> <button class="btn ghost" id="ppvPics">📷 Photos of ' + h(landName(st.cc)) + (picsOf(me, 'cc-' + st.cc).length ? ' (' + picsOf(me, 'cc-' + st.cc).length + ')' : '') + '</button>') + '</div>';
  s.hidden = false;
  var q = function (id) { return document.getElementById(id); };
  if (q('ppvSave')) q('ppvSave').onclick = function () {
    var v = (me.visits || []).filter(function (x) { return x.id === st.id; })[0]; if (!v) return;
    v.date = cleanVisitDate(q('ppvDate').value); v.note = q('ppvNote').value.trim(); save();
  };
  if (q('ppvDel')) q('ppvDel').onclick = function () { me.visits = (me.visits || []).filter(function (x) { return x.id !== st.id; }); save(); };
  if (q('ppvHide')) q('ppvHide').onclick = function () { me.hidden = (me.hidden || []).concat([st.key]); save(); };
  if (q('ppvLand')) q('ppvLand').onclick = function () { countrySheet(st.cc, me, HERITAGE || [], PLACES || [], done); };
  if (q('ppvPics')) q('ppvPics').onclick = function () { picsSheet(me, 'cc-' + st.cc, flagOf(st.cc) + ' ' + h(landName(st.cc)), done); };
  q('ppvAdd').onclick = function () { me.visits = (me.visits || []).concat([{ id: uid(), cc: st.cc, date: cleanVisitDate(q('ppvNew').value), note: '' }]); save(); };
}
/* every country and territory, by region, to tick off the ones the traveller has been to */
function passportCountriesView() {
  return Promise.all([DB.all('trips'), myPassport()]).then(function (r0) {
    var trips = r0[0].filter(function (t) { return t.kind !== 'event'; });
    var me = r0[1] || { id: 'me', name: owner(), home: '', photo: '', visits: [], hidden: [] };
    var draw = function () {
      var pb = passportBook(trips, me), fromTrips = {}, mine = {};
      pb.stamps.forEach(function (s) { if (s.seen && !s.mine) fromTrips[s.cc] = (fromTrips[s.cc] || 0) + 1; if (s.mine) mine[s.cc] = (mine[s.cc] || 0) + 1; });
      var abroad = Object.keys(pb.seen).filter(function (cc) { return cc !== pb.home; });
      var nC = abroad.filter(function (cc) { return !TERR_OF[cc]; }).length, nT = abroad.length - nC;
      var groups = REGIONS.map(function (r) { return { id: r.id, name: r.name, icon: r.icon, cc: r.cc.concat((TERRITORIES[r.id] || '').split(' ').filter(Boolean)) }; })
        .concat([{ id: 'antarctica', name: 'Antarctica', icon: '🐧', cc: TERRITORIES.antarctica.split(' ') }]);
      var row = function (cc) {
        var on = cc in pb.seen, n = mine[cc] || 0, t = fromTrips[cc] || 0;
        return '<li class="pp-c' + (on ? ' on' : '') + '" data-cc="' + cc + '" data-name="' + h(plain(landName(cc))) + '"><label><input type="checkbox"' + (on ? ' checked' : '')
          + (t && !n ? ' disabled' : '') + '><span class="fl">' + flagOf(cc) + '</span><span class="nm">' + h(landName(cc)) + (TERR_OF[cc] ? ' <i>territory</i>' : '') + '</span></label>'
          + '<span class="why">' + (cc === pb.home ? 'home' : [t ? t + ' from trips' : '', n ? n + ' added' : ''].filter(Boolean).join(' · ')) + '</span>'
          + '<button class="link pp-more" title="Add a visit with its date">＋ visit</button></li>';
      };
      show(brandbar() + '<main class="passport"><p class="small"><a href="#/passport">‹ Your passport</a></p><h1 class="page-title">Countries and territories</h1>'
        + '<p class="page-lead">Tick every country you have been to. Each tick is a stamp in your passport; <b>＋ visit</b> adds one with its date. Countries from your trips are ticked already.</p>'
        + '<div class="pp-count"><b>' + nC + '</b> countries · <b>' + nT + '</b> ' + (nT === 1 ? 'territory' : 'territories') + '</div>'
        + '<p><button class="btn ghost small" id="ppDates">📋 Dates from a list</button></p>'
        + '<input id="ppFind" class="pp-find" type="search" placeholder="Find a country or territory" autocomplete="off">'
        + groups.map(function (g) {
          var have = g.cc.filter(function (cc) { return cc in pb.seen; }).length;
          return '<section class="pp-group"><h2>' + g.icon + ' ' + h(g.name) + ' <small>' + have + ' of ' + g.cc.length + '</small></h2><ul>'
            + g.cc.slice().sort(function (a, b) { return landName(a).localeCompare(landName(b)); }).map(row).join('') + '</ul></section>';
        }).join('') + '</main>', function () {
        tabbar('trips');
        $('#ppDates').onclick = function () { datesSheet(me, pb.stamps, pb.home, draw); };
        var find = $('#ppFind');
        find.oninput = function () {
          var q = plain(find.value.trim());
          $$('.pp-c').forEach(function (li) { li.hidden = !!q && li.dataset.name.indexOf(q) < 0; });
          $$('.pp-group').forEach(function (g) { g.hidden = !$$('.pp-c', g).some(function (li) { return !li.hidden; }); });
        };
        $$('.pp-c').forEach(function (li) {
          var cc = li.dataset.cc, box = $('input', li);
          box.onchange = function () {
            var mineHere = (me.visits || []).filter(function (v) { return v.cc === cc; });
            if (box.checked) me.visits = (me.visits || []).concat([{ id: uid(), cc: cc, date: '', note: '' }]);       // been there: a stamp with no date
            else {
              if (mineHere.some(function (v) { return v.date; }) && !confirm('Take out your ' + mineHere.length + ' stamp' + (mineHere.length > 1 ? 's' : '') + ' for ' + landName(cc) + '?')) { box.checked = true; return; }
              me.visits = (me.visits || []).filter(function (v) { return v.cc !== cc; });
            }
            var y = window.scrollY; savePassport(me).then(function () { draw(); window.scrollTo(0, y); var f = $('#ppFind'); if (f && find.value) { f.value = find.value; f.oninput(); } });
          };
          $('.pp-more', li).onclick = function () { stampSheet({ key: 'new', cc: cc }, me, draw); };
        });
      });
    };
    draw();
  });
}
/* dates from a list: the traveller's own notes of where they went and when (a table, a CSV, lines of text; from their
   notes or their social media), to date the stamps that have none: those they added, and a trip's or memory's with no
   dates of its own (kept in the passport, stampDates, the book unchanged). Only a stamp with no date is given one,
   and only after the traveller sees what each would get; stamps with a date, and the trips', stay as they are. A
   table's rows are read one country to a row (its first cell), so a country named in passing elsewhere in a row, or
   in notes below the table, dates nothing. A date still to come is left out. */
var DATE_MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
var LAND_AKA = { 'turkey': 'TR', 'czech republic': 'CZ', 'swaziland': 'SZ', 'macedonia': 'MK', 'burma': 'MM', 'myanmar': 'MM', 'hong kong': 'HK', 'macau': 'MO', 'macao': 'MO',
  'usa': 'US', 'u.s.a.': 'US', 'united states of america': 'US', 'america': 'US', 'uk': 'GB', 'u.k.': 'GB', 'great britain': 'GB', 'britain': 'GB', 'england': 'GB', 'scotland': 'GB', 'wales': 'GB',
  'northern ireland': 'GB', 'holland': 'NL', 'the netherlands': 'NL', 'korea': 'KR', 'republic of korea': 'KR', 'north korea': 'KP', 'ivory coast': 'CI', 'east timor': 'TL', 'vatican': 'VA', 'holy see': 'VA',
  'palestine': 'PS', 'the gambia': 'GM', 'the bahamas': 'BS', 'uae': 'AE', 'cape verde': 'CV', 'cabo verde': 'CV', 'dr congo': 'CD', 'democratic republic of the congo': 'CD',
  'republic of the congo': 'CG', 'congo': 'CG', 'taiwan': 'TW', 'st lucia': 'LC', 'saint lucia': 'LC', 'st kitts and nevis': 'KN', 'saint kitts and nevis': 'KN', 'st vincent': 'VC',
  'saint vincent and the grenadines': 'VC', 'bosnia': 'BA', 'bosnia and herzegovina': 'BA', 'trinidad': 'TT', 'tobago': 'TT', 'antigua': 'AG', 'falklands': 'FK', 'tahiti': 'PF', 'bali': 'ID',
  'czechia': 'CZ', 'russian federation': 'RU', 'viet nam': 'VN', 'lao': 'LA', 'brunei darussalam': 'BN', 'micronesia': 'FM', 'sao tome': 'ST', 'curacao': 'CW', 'st maarten': 'SX', 'sint maarten': 'SX',
  'st martin': 'MF', 'saint martin': 'MF', 'st barts': 'BL', 'st barths': 'BL', 'us virgin islands': 'VI', 'british virgin islands': 'VG', 'canary islands': 'ES', 'madeira': 'PT', 'azores': 'PT',
  'greenland': 'GL', 'puerto rico': 'PR', 'easter island': 'CL', 'galapagos': 'EC', 'zanzibar': 'TZ', 'kosovo': 'XK', 'turkiye': 'TR' };
var LAND_NAMES = null;
function landNames() {          // every country's and territory's name (and the usual other names), the longest first
  if (LAND_NAMES) return LAND_NAMES;
  var all = {}, add = function (n, cc) { n = plain(n).replace(/\s+/g, ' ').trim(); if (n && !(n in all)) all[n] = cc; };
  REGIONS.forEach(function (r) { r.cc.forEach(function (cc) { add(landName(cc), cc); }); });
  Object.keys(TERRITORIES).forEach(function (k) { TERRITORIES[k].split(' ').filter(Boolean).forEach(function (cc) { add(landName(cc), cc); }); });
  Object.keys(LAND_AKA).forEach(function (n) { add(n, LAND_AKA[n]); });
  Object.keys(all).forEach(function (n) {            // "Hong Kong SAR China", "Myanmar (Burma)", "Congo - Kinshasa": their first part too
    var short = n.replace(/\s*\(.*\)$/, '').replace(/\s+sar china$/, '').trim(); if (short !== n) add(short, all[n]);
  });
  LAND_NAMES = Object.keys(all).sort(function (a, b) { return b.length - a.length; }).map(function (n) { return { n: n, cc: all[n] }; });
  return LAND_NAMES;
}
function landIn(text) {         // the country named first in some text, and where its name ends: {cc, end} or null
  var t = plain(text), best = null;
  landNames().forEach(function (x) {
    var i = -1;
    while ((i = t.indexOf(x.n, i + 1)) >= 0) {
      if (/[a-z]/.test(t.charAt(i - 1) || ' ') || /[a-z]/.test(t.charAt(i + x.n.length) || ' ')) continue;
      if (!best || i < best.at || (i === best.at && x.n.length > best.len)) best = { cc: x.cc, at: i, len: x.n.length, end: i + x.n.length };
      break;
    }
  });
  return best;
}
function datesIn(text) {        // every date in some text, as Wayshelf keeps them (2019-03-12, 2019-03 or 2019), in the order written
  var mon = function (s) { return ('0' + (['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(s.slice(0, 3).toLowerCase()) + 1)).slice(-2); };
  var two = function (n) { return ('0' + n).slice(-2); };
  var re = new RegExp('\\b(\\d{1,2})(?:\\s*[–—-]\\s*\\d{1,2})?(?:st|nd|rd|th)?\\s+(' + DATE_MON + ')\\b\\.?(?:\\s*[–—-]\\s*(?:\\d{1,2}\\s+)?(?:' + DATE_MON + ')\\b\\.?)?,?\\s+(\\d{4})\\b'
    + '|\\b(' + DATE_MON + ')\\b\\.?(?:\\s*[–—-]\\s*(?:' + DATE_MON + ')\\b\\.?)?,?\\s+(\\d{4})\\b'
    + '|\\b(\\d{4})-(\\d{2})(?:-(\\d{2}))?\\b'
    + '|\\b(\\d{1,2})[\\/.](\\d{1,2})[\\/.](\\d{4})\\b', 'gi');
  var out = [], m;
  while ((m = re.exec(text))) {
    if (m[3]) out.push(m[3] + '-' + mon(m[2]) + '-' + two(m[1]));
    else if (m[5]) out.push(m[5] + '-' + mon(m[4]));
    else if (m[6]) out.push(m[6] + '-' + m[7] + (m[8] ? '-' + m[8] : ''));
    else if (m[11]) out.push(m[11] + '-' + two(m[10]) + '-' + two(m[9]));
  }
  if (!out.length) { var y = /\b((?:19|20)\d{2})\b/.exec(text); if (y) out.push(y[1]); }      // a year alone, where nothing more is written
  return out.filter(function (d) { var p = d.split('-'); return +p[0] > 1900 && (!p[1] || (+p[1] >= 1 && +p[1] <= 12)) && (!p[2] || (+p[2] >= 1 && +p[2] <= 31)); });
}
function datesFromList(text) {  // {cc: [dates]}, from the rows of a table, or else line by line: each row's first date first
  var lines = String(text || '').split(/\r?\n/), rows = lines.filter(function (l) { return /^\s*\|/.test(l); });
  var today = new Date(), now = today.getFullYear() + '-' + two2(today.getMonth() + 1) + '-' + two2(today.getDate()), by = {};
  function two2(n) { return ('0' + n).slice(-2); }
  (rows.length ? rows : lines).forEach(function (l) {
    var head, rest;
    if (rows.length) { var c = l.replace(/^\s*\|/, '').split('|'); head = c[0]; rest = c.slice(1).join(' | '); }
    else { var f = landIn(l); if (!f) return; head = plain(l).slice(0, f.end); rest = l.slice(f.end); }
    var land = landIn(head); if (!land) return;
    var ds = datesIn(rest).filter(function (d) { return d <= now.slice(0, d.length); });      // not one still to come
    if (!ds.length) return;
    var a = by[land.cc] = by[land.cc] || { first: [], more: [] };
    a.first.push(ds[0]); a.more = a.more.concat(ds.slice(1));       // the row's first date is its own; the others, other visits or notes
  });
  Object.keys(by).forEach(function (cc) {
    var f = by[cc].first.sort(), m = by[cc].more.sort();
    var all = f.concat(m);
    by[cc] = all.filter(function (d, i) { return all.indexOf(d) === i && !all.some(function (x) { return x.length > d.length && x.indexOf(d + '-') === 0; }); });   // a month or year with its day elsewhere: the day
  });
  return by;
}
/* for each stamp the traveller added with no date, the date the list gives it: the one its row gives that country, or
   for a second stamp with no date the next, never in a month that already has a stamp there; home has no stamp */
function undatedStamps(stamps, home) { return stamps.filter(function (s) { return s.seen && !s.date && s.cc !== home; }); }
function datesToFill(me, stamps, by, home) {
  var taken = {}, out = [];
  stamps.forEach(function (s) { if (s.date) (taken[s.cc] = taken[s.cc] || []).push(s.date.slice(0, 7)); });
  undatedStamps(stamps, home).forEach(function (v) {        // the traveller's own, and a trip's with no dates of its own
    if (!by[v.cc]) return;
    var d = by[v.cc].filter(function (x) { return (taken[v.cc] || []).indexOf(x.slice(0, 7)) < 0; })[0];
    if (!d) return;
    (taken[v.cc] = taken[v.cc] || []).push(d.slice(0, 7));
    out.push({ ref: v.mine ? v.id : v.key, mine: v.mine, cc: v.cc, date: d });
  });
  return out;
}
function datesSheet(me, stamps, home, done) {      // stamps: the passport's, as passportBook has them
  var s = $('#sheet');
  var undated = undatedStamps(stamps, home);
  var ask = function () {
    s.innerHTML = '<div class="sheet-in pp-sheet"><h3>📋 Dates from a list</h3>'
      + '<p class="small">Have a list of where you have been and when, in your notes, a spreadsheet or from your social media? Paste it here or choose the file, and Wayshelf dates your stamps that have none. You see each date before anything changes, and stamps that have a date stay as they are.</p>'
      + '<p class="small"><b>' + undated.length + '</b> of your stamps ' + (undated.length === 1 ? 'has' : 'have') + ' no date.</p>'
      + '<label class="fld"><span>Your list</span><textarea id="pdText" rows="7" placeholder="e.g.&#10;Italy, 13 Oct 2018&#10;Peru 23 May 2018&#10;Japan 2025-05-08"></textarea></label>'
      + '<p><label class="btn ghost small">📄 Choose a file<input type="file" id="pdFile" hidden></label></p>'
      + '<button class="btn" id="pdFind">Find the dates</button> <button class="link" data-act="sheet-close">Close</button><p class="small" id="pdMsg"></p></div>';
    s.hidden = false;
    $('#pdFile').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      f.text().then(function (t) { $('#pdText').value = t; $('#pdFind').click(); });
    };
    $('#pdFind').onclick = function () {
      var by = datesFromList($('#pdText').value), fill = datesToFill(me, stamps, by, home);
      if (!Object.keys(by).length) { $('#pdMsg').textContent = 'No countries with dates found in that. Put each country with its date, one to a line.'; return; }
      if (!fill.length) { $('#pdMsg').textContent = 'The list has ' + Object.keys(by).length + ' countries with dates, but none for a stamp without one. Nothing to change.'; return; }
      offer(fill, by);
    };
  };
  var offer = function (fill, by) {
    var left = undated.filter(function (v) { return !fill.some(function (x) { return x.ref === (v.mine ? v.id : v.key); }); }).map(function (v) { return landName(v.cc); });
    left = left.filter(function (n, i) { return left.indexOf(n) === i; }).sort();
    s.innerHTML = '<div class="sheet-in pp-sheet"><h3>📋 Dates from a list</h3>'
      + '<p class="small">Dates for <b>' + fill.length + '</b> of your ' + undated.length + ' stamps without one. Untick any to leave as it is.</p>'
      + '<ul class="pp-ticks pd-list">' + fill.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).map(function (x) {
        return '<li><label><input type="checkbox" data-id="' + h(x.ref) + '" checked> ' + flagOf(x.cc) + ' ' + h(landName(x.cc)) + ' <small>' + h(stampDate(x.date)) + '</small></label></li>';
      }).join('') + '</ul>'
      + (left.length ? '<p class="small">Not in the list, so still without a date: ' + h(left.join(', ')) + '.</p>' : '')
      + '<button class="btn" id="pdSave">Fill in these dates</button> <button class="link" id="pdBack">Back</button></div>';
    s.hidden = false;
    $('#pdBack').onclick = ask;
    $('#pdSave').onclick = function () {
      var on = {}; $$('[data-id]', s).forEach(function (b) { if (b.checked) on[b.dataset.id] = 1; });
      var n = 0;
      fill.forEach(function (x) {
        if (!on[x.ref]) return;
        if (!x.mine) { me.stampDates = me.stampDates || {}; if (!me.stampDates[x.ref]) { me.stampDates[x.ref] = x.date; n++; } return; }
        var v = (me.visits || []).filter(function (y) { return y.id === x.ref && !y.date; })[0]; if (v) { v.date = x.date; n++; }
      });
      if (!n) { s.hidden = true; return; }
      savePassport(me).then(function () { s.hidden = true; if (done) done(); toast(n + ' stamp' + (n === 1 ? '' : 's') + ' dated'); });
    };
  };
  ask();
}
/* the sights to tick off: the Seven Wonders, then every country's World Heritage sites (a site across borders under
   each of its countries, counted once), with a search across sites and countries */
function passportSitesView() {
  return Promise.all([DB.all('trips'), myPassport(), heritage()]).then(function (r0) {
    var trips = r0[0].filter(function (t) { return t.kind !== 'event'; }), whs = r0[2], by = heritageByCountry(whs);
    var me = r0[1] || { id: 'me', name: owner(), home: '', photo: '', visits: [], hidden: [], sites: [], notSites: [] };
    var open = {};                 // the countries opened, kept open as sites are ticked
    var draw = function () {
      var pb = passportBook(trips, me, whs);
      var nWhs = Object.keys(pb.mine).filter(function (id) { return id.indexOf('whs-') === 0; }).length;
      var row = function (s) {
        var on = !!pb.mine[s.id], f = pb.tv.found[s.id];
        return '<li class="pp-c' + (on ? ' on' : '') + '" data-id="' + h(s.id) + '" data-name="' + h(plain(s.n)) + '"><label><input type="checkbox"' + (on ? ' checked' : '') + '>'
          + '<span class="nm">' + h(s.n) + (s.year ? ' <i>' + s.year + '</i>' : '') + (s.cc.length > 1 ? ' <i>' + s.cc.map(flagOf).join('') + '</i>' : '') + '</span></label>'
          + (f && f.trip ? '<span class="why">on ' + h(shortTrip(f.trip)) + '</span>' : f && f.ptrip ? '<span class="why">to come</span>' : '')
          + '<button class="link pp-cam" data-pics="' + h(s.id) + '" title="Photos">📷' + (picsOf(me, s.id).length ? ' ' + picsOf(me, s.id).length : '') + '</button></li>';
      };
      var countries = Object.keys(by).sort(function (a, b) { return landName(a).localeCompare(landName(b)); });
      show(brandbar() + '<main class="passport"><p class="small"><a href="#/passport">‹ Your passport</a></p><h1 class="page-title">Wonders and World Heritage</h1>'
        + '<p class="page-lead">Tick the sites you have seen, by your own rules. Sites your trips passed say so; they count only once you tick them.</p>'
        + '<div class="pp-count"><b>' + nWhs + '</b> of ' + whs.length + ' World Heritage sites</div>'
        + '<input id="ppFind" class="pp-find" type="search" placeholder="Find a site or a country" autocomplete="off">'
        + '<section class="pp-group" data-name="seven wonders"><h2>✨ The New Seven Wonders <small>' + WONDERS.filter(function (w) { return pb.mine[w.id]; }).length + ' of 7</small></h2><ul>'
        + WONDERS.map(row).join('') + '</ul></section>'
        + countries.map(function (cc) {
          var l = by[cc], have = l.filter(function (s) { return pb.mine[s.id]; }).length, hint = l.some(function (s) { return pb.tv.found[s.id] && !pb.mine[s.id]; });
          return '<details class="pp-group pp-land" data-cc="' + cc + '" data-name="' + h(plain(landName(cc))) + '"' + (open[cc] ? ' open' : '') + '><summary>'
            + flagOf(cc) + ' ' + h(landName(cc)) + (hint ? ' <i class="dot" title="Your trips passed some">•</i>' : '') + ' <small>' + have + ' of ' + l.length + '</small></summary><ul>'
            + l.slice().sort(function (a, b) { return a.n.localeCompare(b.n); }).map(row).join('') + '</ul></details>';
        }).join('') + '</main>', function () {
        tabbar('trips');
        var find = $('#ppFind');
        find.oninput = function () {
          var q = plain(find.value.trim());
          $$('.pp-group').forEach(function (g) {
            var land = q && (g.dataset.name || '').indexOf(q) >= 0, any = false;
            $$('.pp-c', g).forEach(function (li) { li.hidden = !!q && !land && li.dataset.name.indexOf(q) < 0; any = any || !li.hidden; });
            g.hidden = !!q && !any;
            if (g.tagName === 'DETAILS') g.open = q ? any : !!open[g.dataset.cc];
          });
        };
        $$('details.pp-land').forEach(function (d) { d.ontoggle = function () { if (!$('#ppFind').value) open[d.dataset.cc] = d.open; }; });
        var all = siteFinder(whs);
        $$('[data-pics]').forEach(function (b) {          // photos of a site
          b.onclick = function () { var st = all(b.dataset.pics); if (!st) return; var y = window.scrollY, q = find.value;
            picsSheet(me, st.id, h(st.n), function () { draw(); window.scrollTo(0, y); var f2 = $('#ppFind'); if (q) { f2.value = q; f2.oninput(); } }); };
        });
        $$('.pp-c').forEach(function (li) {
          $('input', li).onchange = function () {
            var id = li.dataset.id, f = pb.tv.found[id];
            tickSite(me, id, this.checked, f && f.seen);
            var y = window.scrollY, q = find.value;
            savePassport(me).then(function () { draw(); window.scrollTo(0, y); var f2 = $('#ppFind'); if (q) { f2.value = q; f2.oninput(); } });
          };
        });
      });
    };
    draw();
  });
}
/* the Wayshelf World List to tick off, by region, each country with its places of their own under it, with a search; the
   ones the trips give are ticked already (a country once been there, a place of its own named on a trip) */
function passportPlacesView() {
  return Promise.all([DB.all('trips'), myPassport(), worldList()]).then(function (r0) {
    var trips = r0[0].filter(function (t) { return t.kind !== 'event'; }), list = r0[2];
    var me = r0[1] || { id: 'me', name: owner(), home: '', photo: '', visits: [], hidden: [], sites: [], notSites: [] };
    var draw = function () {
      var pb = passportBook(trips, me, null, list), regions = [];
      list.forEach(function (p) { if (regions.indexOf(p.region) < 0) regions.push(p.region); });
      var row = function (p) {
        var why = pb.world[p.id];
        return '<li class="pp-c' + (why ? ' on' : '') + (p.main ? '' : ' part') + '" data-id="' + h(p.id) + '" data-name="' + h(plain([p.n, landName(p.cc)].concat(p.aka).join(' '))) + '"><label><input type="checkbox"' + (why ? ' checked' : '')
          + (why && why !== 'me' ? ' disabled' : '') + '><span class="fl">' + flagOf(p.cc) + '</span><span class="nm">' + h(p.n) + '</span></label>'
          + (why === 'country' ? '<span class="why">been to ' + h(landName(p.cc)) + '</span>' : why === 'trip' ? '<span class="why">on a trip</span>' : '') + '</li>';
      };
      show(brandbar() + '<main class="passport"><p class="small"><a href="#/passport">‹ Your passport</a></p><h1 class="page-title">The Wayshelf World List</h1>'
        + '<p class="page-lead">Countries you have been to are ticked already, and the places in them your trips name. Tick the others you have been to; a country is ticked by adding a visit, or here.</p>'
        + '<div class="pp-count"><b>' + pb.worldCount + '</b> of ' + list.length + ' places' + (titleOf(pb.worldCount) ? ' · ' + titleOf(pb.worldCount)[2] + ' ' + h(titleOf(pb.worldCount)[1]) : '') + '</div>'
        + '<input id="ppFind" class="pp-find" type="search" placeholder="Find a place or a country" autocomplete="off">'
        + regions.map(function (r) {
          var mine = list.filter(function (p) { return p.region === r; }), have = mine.filter(function (p) { return pb.world[p.id]; }).length;
          return '<section class="pp-group"><h2>' + h(r) + ' <small>' + have + ' of ' + mine.length + '</small></h2><ul>' + mine.map(row).join('') + '</ul></section>';
        }).join('') + '<p class="small">Every country and territory in the international standard (ISO 3166) and Kosovo, with the places Wayshelf counts on their own: nations and emirates within a country, larger or far-off islands, regions cut off from the rest of their country, and places that govern themselves. It is a traveller\'s list: it says nothing about who a place belongs to.</p></main>', function () {
        tabbar('trips');
        var find = $('#ppFind');
        find.oninput = function () {
          var q = plain(find.value.trim());
          $$('.pp-c').forEach(function (li) { li.hidden = !!q && li.dataset.name.indexOf(q) < 0; });
          $$('.pp-group').forEach(function (g) { g.hidden = !$$('.pp-c', g).some(function (li) { return !li.hidden; }); });
        };
        $$('.pp-c input').forEach(function (box) {
          box.onchange = function () {
            var id = box.closest('.pp-c').dataset.id;
            me.places = (me.places || []).filter(function (x) { return x !== id; }); if (box.checked) me.places.push(id);
            var y = window.scrollY, q = find.value;
            savePassport(me).then(function () { draw(); window.scrollTo(0, y); var f = $('#ppFind'); if (q) { f.value = q; f.oninput(); } });
          };
        });
      });
    };
    draw();
  });
}
/* the World Heritage sites the traveller has seen, by country (a site across borders under each of its countries):
   each country with how many of its sites, a tap to that country to tick more */
function whsListSheet(me, whs, done) {
  var s = $('#sheet'), seen = {}; (me.sites || []).forEach(function (x) { seen[x.id] = x; });
  var by = {};
  (whs || []).forEach(function (x) { x.cc.forEach(function (cc) { (by[cc] = by[cc] || { all: 0, mine: [] }).all++; if (seen[x.id]) by[cc].mine.push(x); }); });
  var ccs = Object.keys(by).filter(function (cc) { return by[cc].mine.length; }).sort(function (a, b) { return landName(a).localeCompare(landName(b)); });
  var n = (whs || []).filter(function (x) { return seen[x.id]; }).length;
  s.innerHTML = '<div class="sheet-in pp-sheet whs-list"><h3>🏛️ Your World Heritage sites</h3>'
    + '<p class="small">' + n + ' of ' + (whs || []).length + ' seen, in ' + ccs.length + (ccs.length === 1 ? ' country' : ' countries') + '.</p>'
    + (ccs.length ? ccs.map(function (cc) {
        var g = by[cc];
        return '<section><h4><button class="link" data-land="' + cc + '">' + flagOf(cc) + ' ' + h(landName(cc)) + '</button><small>' + g.mine.length + ' of ' + g.all + '</small></h4><ul>'
          + g.mine.sort(function (a, b) { return a.n.localeCompare(b.n); }).map(function (x) {
            var d = seen[x.id].date;
            return '<li><label><input type="checkbox" data-site="' + h(x.id) + '" checked> ' + h(x.n) + '</label>' + (d ? ' <small>' + h(validDate(d) ? niceDate(d) : stampDate(d)) + '</small>' : '')
              + (picsOf(me, x.id).length ? ' <small>📷 ' + picsOf(me, x.id).length + '</small>' : '') + '</li>';
          }).join('') + '</ul></section>';
      }).join('') : '<p>None ticked yet. Tick the sites you have seen with <b>＋ Add sites</b>, or tap a country on your map.</p>')
    + (ccs.length ? '<p class="small">Untick a site you did not see after all; tap a country to tick more of its sites.</p>' : '')
    + '<p><a class="btn ghost" href="#/passport/sites">＋ Add sites</a></p>' + badgeFoot('whs', me) + '<button class="link" id="whsClose">Close</button></div>';
  s.hidden = false;
  wireBadgeFoot(s, me, function () { whsListSheet(me, whs, done); });
  // unticked sites stay in the list (ticked again in a moment if by mistake) until the list is closed
  $$('[data-site]', s).forEach(function (b) {
    b.onchange = function () { var x = seen[b.dataset.site]; tickSite(me, b.dataset.site, b.checked, x && x.date); savePassport(me); };
  });
  $$('[data-land]', s).forEach(function (b) { b.onclick = function () { countrySheet(b.dataset.land, me, whs, PLACES || [], done); }; });
  $('#whsClose').onclick = function () { s.hidden = true; if (done) done(); };
  var go = $('a[href="#/passport/sites"]', s); if (go) go.onclick = function () { s.hidden = true; };
}
/* a region's badge, close up: its countries (and territories) to tick; a country from the traveller's trips stays ticked
   (its stamp is taken out from the stamp itself), a country ticked here comes out with its stamps */
function regionSheet(rid, me, done) {
  var s = $('#sheet'), r = REGIONS.filter(function (x) { return x.id === rid; })[0]; if (!r) return;
  var terr = (TERRITORIES[rid] || '').split(' ').filter(Boolean);
  var drawS = function (keep) {
    return DB.all('trips').then(function (all) {
      var pb = passportBook(all.filter(function (t) { return t.kind !== 'event'; }), me), fromTrips = {}, y = keep ? sheetScroll(s) : null;
      pb.stamps.forEach(function (st) { if (st.seen && !st.mine) fromTrips[st.cc] = 1; });
      var have = r.cc.filter(function (cc) { return cc in pb.seen; }).length;
      var row = function (cc) {
        var on = cc in pb.seen, trip = fromTrips[cc] && !(me.visits || []).some(function (v) { return v.cc === cc; });
        return '<li><label><input type="checkbox" data-cc="' + cc + '"' + (on ? ' checked' : '') + (trip ? ' disabled' : '') + '> ' + flagOf(cc) + ' ' + h(landName(cc)) + '</label>'
          + (cc === pb.home ? ' <small>home</small>' : trip ? ' <small>from a trip</small>' : '') + '</li>';
      };
      var byName = function (a, b) { return landName(a).localeCompare(landName(b)); };
      s.innerHTML = '<div class="sheet-in pp-sheet pp-land-sheet"><h3>' + r.icon + ' ' + h(r.name) + '</h3>'
        + '<p class="small">' + have + ' of ' + r.cc.length + ' countries. Tick the ones you have been to: each is a stamp in your passport.</p>'
        + '<ul class="pp-ticks">' + r.cc.slice().sort(byName).map(row).join('') + '</ul>'
        + (terr.length ? '<p class="pp-sub2">Territories <small>(not counted for the badge)</small></p><ul class="pp-ticks">' + terr.sort(byName).map(row).join('') + '</ul>' : '')
        + badgeFoot('region-' + rid, me) + '<button class="link" id="pprClose">Close</button></div>';
      s.hidden = false; if (y) sheetRestore(s, y);          // a tick keeps the place in the list
      $$('[data-cc]', s).forEach(function (b) {
        b.onchange = function () {
          var cc = b.dataset.cc, mineHere = (me.visits || []).filter(function (v) { return v.cc === cc; });
          if (b.checked) me.visits = (me.visits || []).concat([{ id: uid(), cc: cc, date: '', note: '' }]);
          else {
            if (mineHere.some(function (v) { return v.date; }) && !confirm('Take out your ' + mineHere.length + ' stamp' + (mineHere.length > 1 ? 's' : '') + ' for ' + landName(cc) + '?')) { b.checked = true; return; }
            me.visits = (me.visits || []).filter(function (v) { return v.cc !== cc; });
          }
          savePassport(me).then(function () { drawS(true); });
        };
      });
      $('#pprClose').onclick = function () { s.hidden = true; if (done) done(); };
      wireBadgeFoot(s, me, function () { regionSheet(rid, me, done); });
    });
  };
  drawS();
}
/* the Seven Wonders' badge, close up: the seven to tick */
function wondersSheet(me, done) {
  var s = $('#sheet');
  var drawS = function (keep) {
    var seen = {}, y = keep ? sheetScroll(s) : null; (me.sites || []).forEach(function (x) { seen[x.id] = 1; });
    s.innerHTML = '<div class="sheet-in pp-sheet pp-land-sheet"><h3>✨ The New Seven Wonders</h3>'
      + '<p class="small">' + WONDERS.filter(function (w) { return seen[w.id]; }).length + ' of 7 seen.</p><ul class="pp-ticks">'
      + WONDERS.map(function (w) { return '<li><label><input type="checkbox" data-site="' + w.id + '"' + (seen[w.id] ? ' checked' : '') + '> ' + w.cc.map(flagOf).join('') + ' ' + h(w.n) + '</label></li>'; }).join('')
      + '</ul>' + badgeFoot('w7', me) + '<button class="link" id="ppwClose">Close</button></div>';
    s.hidden = false; if (y) sheetRestore(s, y);
    $$('[data-site]', s).forEach(function (b) { b.onchange = function () { tickSite(me, b.dataset.site, b.checked); savePassport(me).then(function () { drawS(true); }); }; });
    $('#ppwClose').onclick = function () { s.hidden = true; if (done) done(); };
    wireBadgeFoot(s, me, function () { wondersSheet(me, done); });
  };
  drawS();
}
/* where a sheet is scrolled to (the sheet, and each list of ticks in it, which scrolls on its own), to put back after
   it is drawn again for a tick */
function sheetScroll(s) { return [$('.sheet-in', s)].concat($$('.pp-ticks', s)).map(function (e) { return e ? e.scrollTop : 0; }); }
function sheetRestore(s, a) { [$('.sheet-in', s)].concat($$('.pp-ticks', s)).forEach(function (e, i) { if (e && a[i]) e.scrollTop = a[i]; }); }
/* a collection, close up: its places to tick (by country, with a search for a long list), a photo button on each, the
   trips' hints, the traveller's own additions ("＋ Add one not on the list"), and the badge's photos and card */
function collectionSheet(lid, me, done) {
  var s = $('#sheet'), L = listOf(lid, me); if (!L) return;
  var q = '', open = function () { collectionSheet(lid, me, done); };
  var drawS = function (keep) {
    return DB.all('trips').then(function (all) {
      L = listOf(lid, me); if (!L) { s.hidden = true; if (done) done(); return; }     // the traveller's own list, as it is now
      var pb = passportBook(all.filter(function (t) { return t.kind !== 'event'; }), me, HERITAGE || []);
      var y = keep ? sheetScroll(s) : null;
      var mineU = L.user ? (me.lists || []).filter(function (x) { return x.id === lid; })[0] : null;
      var mineX = (me.extra || []).filter(function (x) { return x.list === lid; }), have = colHave(L, pb, me), tier = tierBy(have, L.levels);
      var row = function (x) {
        var f = pb.tv.found[x.id], n = picsOf(me, x.id).length;
        return '<li class="col-it" data-name="' + h(plain(x.n + ' ' + x.at + ' ' + x.cc.map(landName).join(' '))) + '"><label><input type="checkbox" data-site="' + h(x.id) + '"' + (pb.mine[x.id] ? ' checked' : '') + '> '
          + h(x.n) + (x.at ? ' <small>' + h(x.at) + '</small>' : '') + (f && f.trip && !pb.mine[x.id] ? ' <small class="hint">on ' + h(shortTrip(f.trip)) + '</small>' : '') + '</label>'
          + '<button class="link pp-cam" data-ipics="' + h(x.id) + '" title="Photos">📷' + (n ? ' ' + n : '') + '</button></li>';
      };
      // by country, unless the whole list is in one (the US parks); a place across borders under its first
      var by = {}, ccs = [];
      L.items.forEach(function (x) { var c = x.cc[0]; if (!by[c]) { by[c] = []; ccs.push(c); } by[c].push(x); });
      ccs.sort(function (a, b) { return landName(a).localeCompare(landName(b)); });
      var list = ccs.length > 1 && !(lid === 'usparks')
        ? ccs.map(function (c) { return '<li class="col-cc" data-cc="' + c + '">' + flagOf(c) + ' ' + h(landName(c)) + ' <small>' + by[c].filter(function (x) { return pb.mine[x.id]; }).length + ' of ' + by[c].length + '</small></li>' + by[c].map(row).join(''); }).join('')
        : L.items.map(row).join('');
      s.innerHTML = '<div class="sheet-in pp-sheet pp-land-sheet pp-col"><h3>' + L.icon + ' ' + h(L.name) + '</h3>'
        + '<p class="small">' + h(L.line) + '. <b>' + have + ' of ' + L.items.length + '</b>' + (tier ? ' · ' + tier[0].toUpperCase() + tier.slice(1) : '') + (L.items.length ? ' · ' + h(tierNextBy(have, L.levels)) : '') + '.</p>'
        + (L.items.length > 15 ? '<input id="colFind" class="pp-find" type="search" placeholder="Find one" autocomplete="off" value="' + h(q) + '">' : '')
        + (L.items.length ? '<ul class="pp-ticks col-list">' + list + '</ul>' : '<p class="small">Nothing on it yet: add the first below.</p>')
        + (L.user   // the traveller's own list: what they add goes on the list itself, ticked if they have done it
          ? '<p class="pp-sub2">Add to this list</p><div class="col-add"><input id="colNew" placeholder="A name, and where, e.g. The Old Inn, Widecombe" autocomplete="off"><button class="btn ghost small" id="colAdd">＋ Add</button></div>'
            + '<label class="col-done"><input type="checkbox" id="colDone" checked> Done it: tick it as I add it</label>'
            + '<p class="row-btns"><button class="btn ghost small" id="colEdit">✎ Edit this list</button> <button class="btn ghost small" id="colSend">💌 Send the list to family and friends</button></p>'
            + (mineU && mineU.from ? '<p class="small">Shared with you by ' + h(mineU.from) + '.</p>' : '')
          : '<p class="pp-sub2">Your own additions</p>'
            + (mineX.length ? '<ul class="pp-ticks">' + mineX.map(function (x) { return '<li>✓ ' + h(x.n) + (x.note ? ' <small>' + h(x.note) + '</small>' : '') + ' <button class="link danger" data-xdel="' + h(x.id) + '" aria-label="Take it out">×</button></li>'; }).join('') + '</ul>' : '')
            + '<div class="col-add"><input id="colNew" placeholder="One not on the list, e.g. its name and town" autocomplete="off"><button class="btn ghost small" id="colAdd">＋ Add</button></div>')
        + badgeFoot('col-' + lid, me) + '<button class="link" id="colClose">Close</button></div>';
      s.hidden = false;
      var find = $('#colFind');
      var filter = function () {
        var w = plain((find && find.value || '').trim());
        $$('.col-it', s).forEach(function (li) { li.hidden = !!w && li.dataset.name.indexOf(w) < 0; });
        $$('.col-cc', s).forEach(function (hd) { var n = hd.nextElementSibling, any = false; while (n && n.classList.contains('col-it')) { any = any || !n.hidden; n = n.nextElementSibling; } hd.hidden = !any; });
      };
      if (find) { find.oninput = function () { q = find.value; filter(); }; filter(); }
      if (y) sheetRestore(s, y);               // a tick keeps the place in the list
      $$('[data-site]', s).forEach(function (b) {
        b.onchange = function () { var f = pb.tv.found[b.dataset.site]; tickSite(me, b.dataset.site, b.checked, f && f.seen); savePassport(me).then(function () { drawS(true); }); };
      });
      $$('[data-ipics]', s).forEach(function (b) {
        b.onclick = function () { var x = L.items.filter(function (o) { return o.id === b.dataset.ipics; })[0]; if (x) picsSheet(me, x.id, L.icon + ' ' + h(x.n), open); };
      });
      $$('[data-xdel]', s).forEach(function (b) {
        b.onclick = function () { me.extra = (me.extra || []).filter(function (x) { return x.id !== b.dataset.xdel; }); savePassport(me).then(function () { drawS(true); }); };
      });
      var add = function () {
        var v = $('#colNew').value.replace(/\s+/g, ' ').trim(); if (!v) return;
        if (L.user) {
          var u = (me.lists || []).filter(function (x) { return x.id === lid; })[0]; if (!u) return;
          var it = { id: 'u-' + uid(), n: v.slice(0, 120) }; u.items = (u.items || []).concat([it]);
          if ($('#colDone').checked) tickSite(me, it.id, true);
        } else me.extra = (me.extra || []).concat([{ id: 'x-' + uid(), list: lid, n: v.slice(0, 120), date: '', note: '' }]);
        savePassport(me).then(function () { toast('Added to ' + L.name); drawS(true).then(function () { var b = $('#colNew'); if (b) b.focus(); }); });
      };
      if ($('#colEdit')) $('#colEdit').onclick = function () { listEditSheet(lid, me, done); };
      if ($('#colSend')) $('#colSend').onclick = function () { shareListSheet(lid, me, open); };
      $('#colAdd').onclick = add;
      $('#colNew').onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); add(); } };
      $('#colClose').onclick = function () { s.hidden = true; if (done) done(); };
      wireBadgeFoot(s, me, open);
    });
  };
  drawS();
}
/* the traveller's own list: made (lid null) or changed: its name, its badge's icon, a line saying what it is, and the
   places on it to take off; or the whole list deleted, with its ticks and photos */
function listEditSheet(lid, me, done) {
  var s = $('#sheet'), u = lid ? (me.lists || []).filter(function (x) { return x.id === lid; })[0] : null;
  var back = function () { if (u) collectionSheet(u.id, me, done); else { s.hidden = true; if (done) done(); } };
  var dropPics = function (keys) {           // photos on the places (and the badge) of what is taken out
    keys.forEach(function (k) { picsOf(me, k).forEach(function (p) { DB.del('photos', p); }); if (me.pics) delete me.pics[k]; });
  };
  var draw = function () {
    var icon = (u && u.icon) || '⭐';
    s.innerHTML = '<div class="sheet-in pp-sheet pp-listedit"><h3>' + (u ? 'Edit your list' : 'Make your own list') + '</h3>'
      + '<label class="fld"><span>Its name</span><input id="leName" maxlength="60" value="' + h(u ? u.name : '') + '" placeholder="e.g. Cornish pubs, Football grounds, Castles of Wales"></label>'
      + '<p class="pp-sub2">Its badge</p><div class="le-icons">' + LIST_ICONS.map(function (i) {
          return '<button type="button" class="le-ic' + (i === icon ? ' on' : '') + '" data-ic="' + i + '" aria-label="' + i + '">' + i + '</button>'; }).join('') + '</div>'
      + '<label class="fld"><span>Or type your own (an emoji)</span><input id="leIcon" maxlength="8" value="' + h(icon) + '"></label>'
      + '<label class="fld"><span>What it is (optional)</span><input id="leLine" maxlength="120" value="' + h(u ? u.line || '' : '') + '" placeholder="e.g. Every pub on the South West Coast Path"></label>'
      + (u && (u.items || []).length ? '<p class="pp-sub2">On the list</p><ul class="pp-ticks">' + u.items.map(function (it) {
          return '<li class="col-it"><span style="flex:1">' + h(it.n) + '</span><button class="link danger" data-irm="' + h(it.id) + '" aria-label="Take it off the list">×</button></li>'; }).join('') + '</ul>' : '')
      + '<p><button class="btn" id="leSave">' + (u ? 'Save' : 'Make the list') + '</button> <button class="link" id="leCancel">Cancel</button></p>'
      + (u ? '<hr><button class="link danger" id="leDel">Delete this list</button>' : '') + '</div>';
    s.hidden = false;
    $$('.le-ic', s).forEach(function (b) { b.onclick = function () { $$('.le-ic', s).forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); $('#leIcon').value = b.dataset.ic; }; });
    $$('[data-irm]', s).forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.irm; u.items = u.items.filter(function (it) { return it.id !== id; });
        tickSite(me, id, false); me.notSites = (me.notSites || []).filter(function (x) { return x !== id; }); dropPics([id]);
        savePassport(me).then(draw);
      };
    });
    $('#leSave').onclick = function () {
      var name = $('#leName').value.replace(/\s+/g, ' ').trim();
      if (!name) { toast('Give your list a name'); $('#leName').focus(); return; }
      var ic = Array.from($('#leIcon').value.trim()).slice(0, 2).join('') || '⭐', line = $('#leLine').value.replace(/\s+/g, ' ').trim();
      if (!u) { u = { id: 'u-' + uid(), name: name, icon: ic, line: line, items: [], created: new Date().toISOString() }; me.lists = (me.lists || []).concat([u]); }
      else { u.name = name; u.icon = ic; u.line = line; }
      savePassport(me).then(function () { collectionSheet(u.id, me, done); });
    };
    $('#leCancel').onclick = back;
    if ($('#leDel')) $('#leDel').onclick = function () {
      var n = (u.items || []).length;
      if (!confirm('Delete your list "' + u.name + '"' + (n ? ' and the ' + n + ' place' + (n > 1 ? 's' : '') + ' on it' : '') + '? Its photos go too.')) return;
      var ids = (u.items || []).map(function (it) { return it.id; });
      me.sites = (me.sites || []).filter(function (x) { return ids.indexOf(x.id) < 0; });
      dropPics(ids.concat([badgeKey('col-' + u.id)]));
      me.lists = (me.lists || []).filter(function (x) { return x.id !== u.id; });
      savePassport(me).then(function () { toast('List deleted'); s.hidden = true; if (done) done(); });
    };
  };
  draw();
  if (!u) setTimeout(function () { var n = $('#leName'); if (n) n.focus(); }, 50);
}
/* a list sent to family and friends: the whole list (its name, picture, line and places, and who sent it, never their
   ticks or photos) inside the link itself, after the #, which browsers never send to a website: nothing is kept on
   ours, and the link never runs out. Squeezed (deflate) where the phone can, then written in URL-safe base64. */
function b64url(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64url(t) { var s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
function squeeze(bytes, how) {     // deflate or inflate with the browser's own, as bytes
  var st = new Blob([bytes]).stream().pipeThrough(how === 'in' ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'));
  return new Response(st).arrayBuffer().then(function (b) { return new Uint8Array(b); });
}
function listLink(u) {
  var who = (PP && PP.name) || owner() || '';
  var body = new TextEncoder().encode(JSON.stringify({ v: 1, id: u.id, n: u.name, i: u.icon, l: u.line || '', f: who, it: (u.items || []).map(function (it) { return it.n; }) }));
  var plainOne = function () { return 'j' + b64url(body); };
  var packed = window.CompressionStream ? Promise.resolve().then(function () { return squeeze(body); }).then(function (z) { return 'z' + b64url(z); }, plainOne) : Promise.resolve(plainOne());
  return packed.then(function (d) { return APP_URL + '#/list/' + d; });
}
function readListLink(d) {
  var raw = unb64url(d.slice(1));
  return (d[0] === 'z' ? squeeze(raw, 'in') : Promise.resolve(raw)).then(function (b) {
    var o = JSON.parse(new TextDecoder().decode(b));
    if (!o || o.v !== 1 || !/^u-[\w-]{1,40}$/.test(o.id || '') || !Array.isArray(o.it)) throw new Error('not a list');
    return { id: o.id, name: String(o.n || 'A list').slice(0, 60), icon: Array.from(String(o.i || '⭐')).slice(0, 2).join(''), line: String(o.l || '').slice(0, 120),
      from: String(o.f || '').slice(0, 60), items: o.it.slice(0, 1000).map(function (n) { return String(n).replace(/\s+/g, ' ').trim().slice(0, 120); }).filter(Boolean) };
  });
}
function shareListSheet(lid, me, back) {
  var s = $('#sheet'), u = (me.lists || []).filter(function (x) { return x.id === lid; })[0]; if (!u) return;
  s.innerHTML = '<div class="sheet-in invite-sheet"><h3>↗ Share this list</h3><p class="small">Making the link…</p></div>'; s.hidden = false;
  listLink(u).then(function (url) {
    var who = (PP && PP.name) || owner(), n = (u.items || []).length;
    var words = (who ? who.split(/\s+/)[0] + ' has shared a list with you' : 'A list for you') + ' on Wayshelf: ' + u.icon + ' ' + u.name + ' (' + n + (n === 1 ? ' place' : ' places') + '). '
      + 'Open it to add it to your own traveller\'s passport and tick off the ones you have done: ';
    var all = words + url;
    s.innerHTML = '<div class="sheet-in invite-sheet"><h3>↗ Share ' + h(u.icon + ' ' + u.name) + '</h3>'
      + '<p class="small">Family and friends get the list with its ' + n + (n === 1 ? ' place' : ' places') + ', to tick off in their own passport (they need Wayshelf, which the link opens). Your ticks and photos stay on your phone. If you add more places, share it again: theirs gains the new ones.</p>'
      + '<div class="invite-btns">' + (navigator.share ? '<button class="btn" id="lsShare">Share…</button>' : '')
      + '<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(all) + '">WhatsApp</a>'
      + '<a class="btn ghost" href="mailto:?subject=' + encodeURIComponent('A list for your Wayshelf passport: ' + u.name) + '&body=' + encodeURIComponent(all) + '">Email</a>'
      + '<button class="btn ghost" id="lsCopy">Copy link</button></div>'
      + (url.length <= 1800 ? '<p class="small center">Or show them this to scan with their phone\'s camera:</p><div class="invite-qr" id="lsQR"></div>' : '')
      + '<button class="link" id="lsBack">Back</button></div>';
    if ($('#lsShare')) $('#lsShare').onclick = function () { navigator.share({ title: u.name, text: words, url: url }).catch(function () {}); };
    $('#lsCopy').onclick = function () {
      if (navigator.clipboard) navigator.clipboard.writeText(all).then(function () { toast('Copied: paste it in a message'); }, function () { toast('The link could not be copied'); });
      else toast('The link could not be copied');
    };
    $('#lsBack').onclick = function () { if (back) back(); else s.hidden = true; };
    if ($('#lsQR')) loadQR().then(function () {
      var q = qrcode(0, 'L'); q.addData(url); q.make();
      var box = $('#lsQR'); if (box) box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    }).catch(function () { var box = $('#lsQR'); if (box) box.remove(); });
  }).catch(function () { s.innerHTML = '<div class="sheet-in"><p>The link could not be made on this phone.</p><button class="link" data-act="sheet-close">Close</button></div>'; });
}
/* a list someone sent (#/list/<the list>): what it is and who sent it, then added to this phone's passport, a copy of
   its own to tick; a list already here (sent again, with more places) gains the places it lacks, by name */
var OPEN_LIST = null;              // the list to open once the passport is drawn
function listGetView(d) {
  return Promise.all([readListLink(d || ''), myPassport()]).then(function (r) {
    var l = r[0], me = r[1], have = me && (me.lists || []).filter(function (x) { return x.id === l.id; })[0];
    var known = {}; ((have && have.items) || []).forEach(function (it) { known[plain(it.n)] = 1; });
    var fresh = l.items.filter(function (n) { return !known[plain(n)]; });
    show(brandbar() + '<main class="editor"><h1 class="page-title">📩 A list for your passport</h1>'
      + '<p class="page-lead">' + (l.from ? h(l.from) + ' has shared this list with you.' : 'Someone has shared this list with you.') + '</p>'
      + '<div class="card list-get"><h2>' + h(l.icon) + ' ' + h(l.name) + '</h2>' + (l.line ? '<p class="small">' + h(l.line) + '</p>' : '')
      + '<ul>' + l.items.slice(0, 60).map(function (n) { return '<li>' + h(n) + (have && !known[plain(n)] ? ' <small>new</small>' : '') + '</li>'; }).join('')
      + (l.items.length > 60 ? '<li><small>and ' + (l.items.length - 60) + ' more</small></li>' : '') + '</ul></div>'
      + (have ? '<p>You have this list already. ' + (fresh.length ? 'Adding it brings in the ' + fresh.length + (fresh.length === 1 ? ' place' : ' places') + ' you do not have yet.' : 'It has nothing new for you.') + '</p>'
        : '<p class="small">It goes into your own traveller\'s passport, under Collections, with a badge of its own: tick the places you have been to. Nothing of yours is sent back.</p>')
      + '<p><button class="btn" id="lgAdd"' + (have && !fresh.length ? ' disabled' : '') + '>' + (have ? 'Add the new places' : 'Add it to my passport') + '</button> <a class="link" href="#/passport">Not now</a></p></main>', function () {
      tabbar('trips');
      history.replaceState(null, '', location.pathname + '#/list');      // the list out of the address, once read
      $('#lgAdd').onclick = function () {
        me = me || { id: 'me', name: owner(), home: '', photo: '', visits: [], hidden: [], sites: [], notSites: [] };
        me.lists = me.lists || [];
        var u = have || { id: l.id, name: l.name, icon: l.icon, line: l.line, items: [], from: l.from, created: new Date().toISOString() };
        if (!have) me.lists.push(u);
        u.items = (u.items || []).concat(fresh.map(function (n) { return { id: 'u-' + uid(), n: n }; }));
        savePassport(me).then(function () { toast(have ? 'New places added' : 'Added to your passport'); OPEN_LIST = l.id; location.hash = '#/passport'; });
      };
    });
  }).catch(function () {
    show(brandbar() + '<main class="editor"><div class="card"><p>This link to a list could not be read. Ask for it to be sent again, whole.</p><a class="btn" href="#/passport">Your passport</a></div></main>', function () { tabbar('trips'); });
  });
}
/* ---------- a badge's photos, and its card to share ----------
   badge ids: globe, century, region-<id>, whs, w7, land-<CC> (a country's World Heritage); a badge's own photos are kept
   in the passport's pics under badge-<id> (a country's badge uses the country's, cc-<CC>) */
function badgeKey(id) { return id.indexOf('land-') === 0 ? 'cc-' + id.slice(5) : 'badge-' + id; }
function badgeFoot(id, me) {
  var n = picsOf(me, badgeKey(id)).length;
  return '<div class="pp-badgefoot">' + (id.indexOf('land-') === 0 ? '' : '<button class="btn ghost" data-bpics="' + id + '">📷 Photos' + (n ? ' (' + n + ')' : '') + '</button> ')
    + '<button class="btn" data-bshare="' + id + '">↗ Share this badge</button></div>';
}
function wireBadgeFoot(s, me, reopen) {
  $$('[data-bpics]', s).forEach(function (b) {
    b.onclick = function () { var id = b.dataset.bpics; badgeNow(id, me).then(function (x) { picsSheet(me, badgeKey(id), x.icon + ' ' + h(x.title), reopen); }); };
  });
  $$('[data-bshare]', s).forEach(function (b) { b.onclick = function () { shareBadgeSheet(b.dataset.bshare, me, reopen); }; });
}
/* the badge as it stands now (worked out again, so a tick a moment ago counts): its icon, title, tier, line, and the
   places whose photos can go on its card when it has none of its own */
function badgeNow(id, me) {
  return Promise.all([DB.all('trips'), heritage(), worldList(), collections()]).then(function (r) {
    var whs = r[1], list = r[2], pb = passportBook(r[0].filter(function (t) { return t.kind !== 'event'; }), me, whs, list);
    var seen = Object.keys(pb.seen), cc = function (l) { return l.map(function (c) { return 'cc-' + c; }); };
    var mineWhs = Object.keys(pb.mine).filter(function (k) { return k.indexOf('whs-') === 0; });
    var x = { id: id, key: badgeKey(id), name: me.name || owner() || 'A traveller', more: [] };
    if (id === 'globe') {
      var n = seen.filter(function (c) { return c !== pb.home && !TERR_OF[c]; }).length;
      x.icon = '🌍'; x.title = 'Globetrotter'; x.tier = n >= 50 ? 'gold' : n >= 25 ? 'silver' : n >= 10 ? 'bronze' : ''; x.line = n + (n === 1 ? ' country' : ' countries') + ' visited'; x.more = cc(seen);
    } else if (id === 'century') {
      var p = list.length ? pb.worldCount : seen.length, t = titleOf(p);
      x.icon = '💯'; x.title = 'World 100'; x.tier = p >= 200 ? 'gold' : p >= 150 ? 'silver' : p >= 100 ? 'bronze' : '';
      x.line = p + ' places on the Wayshelf World List' + (t ? ' · ' + t[1] : ''); x.more = cc(seen);
    } else if (id.indexOf('region-') === 0) {
      var rg = REGIONS.filter(function (g) { return g.id === id.slice(7); })[0] || { icon: '🌐', name: 'A region', cc: [] };
      var have = rg.cc.filter(function (c) { return c in pb.seen; }).length;
      x.icon = rg.icon; x.title = rg.name; x.tier = tierOf(have, rg.cc.length); x.line = have + ' of ' + rg.cc.length + ' countries explored'; x.more = cc(rg.cc);
    } else if (id === 'whs') {
      var w = mineWhs.length;
      x.icon = '🏛️'; x.title = 'UNESCO World Heritage'; x.tier = w >= 250 ? 'gold' : w >= 100 ? 'silver' : w >= 25 ? 'bronze' : ''; x.line = w + ' World Heritage sites seen'; x.more = mineWhs;
    } else if (id === 'continents') {
      var ct = continentsBeen(pb.seen), nc = Object.keys(ct).length;
      x.icon = '🌐'; x.title = 'The Seven Continents'; x.tier = tierBy(nc, [3, 5, 7]); x.line = nc + ' of 7 continents'; x.more = cc(seen);
      x.detail = '<ul class="pp-ticks">' + CONTINENTS.map(function (c) {
        var l = ct[c[0]] || [];
        return '<li>' + (l.length ? '✓' : '·') + ' ' + c[1] + ' <b>' + c[0] + '</b>' + (l.length ? ' <small>' + l.length + (l.length === 1 ? ' country: ' : ' countries: ') + l.slice(0, 6).map(flagOf).join('') + (l.length > 6 ? '…' : '') + '</small>' : ' <small>not yet</small>') + '</li>';
      }).join('') + '</ul><p class="small">A continent counts once you have been to one of its countries (or, for Antarctica, its territories).</p>';
    } else if (id.indexOf('col-') === 0) {
      var L = listOf(id.slice(4), me) || { icon: '⭐', name: 'A collection', unit: 'places', levels: [1, 2, 3], items: [], id: '' };
      var hvc = colHave(L, pb, me);
      x.icon = L.icon; x.title = L.name; x.tier = tierBy(hvc, L.levels); x.line = hvc + ' of ' + L.items.length + ' ' + L.unit;
      x.more = L.items.filter(function (o) { return pb.mine[o.id]; }).map(function (o) { return o.id; });
    } else if (id === 'w7') {
      var s7 = WONDERS.filter(function (o) { return pb.mine[o.id]; });
      x.icon = '✨'; x.title = 'The New Seven Wonders'; x.tier = tierOf(s7.length, 7); x.line = s7.length + ' of the 7 seen'; x.more = s7.map(function (o) { return o.id; });
    } else {
      var c0 = id.slice(5), l = whs.filter(function (o) { return o.cc.indexOf(c0) >= 0; }), hv = l.filter(function (o) { return pb.mine[o.id]; });
      x.icon = flagOf(c0); x.title = landName(c0) + '\'s World Heritage'; x.tier = tierOf(hv.length, l.length); x.line = hv.length + ' of ' + l.length + ' World Heritage sites seen';
      x.more = hv.map(function (o) { return o.id; });
    }
    var ids = picsOf(me, x.key); x.more.forEach(function (k) { ids = ids.concat(picsOf(me, k)); });
    x.photos = ids.filter(function (v, i) { return ids.indexOf(v) === i; }).slice(0, 4);
    return x;
  });
}
/* a badge on its own (Globetrotter, World 100): its photos, its card, and the list it counts */
function badgeSheet(id, me, done) {
  var s = $('#sheet'), go = id === 'century' ? ['#/passport/places', 'Tick off places'] : ['#/passport/countries', 'Tick off countries'];
  badgeNow(id, me).then(function (x) {
    s.innerHTML = '<div class="sheet-in pp-sheet pp-land-sheet"><h3>' + x.icon + ' ' + h(x.title) + '</h3>'
      + '<p class="small">' + h(x.line) + (x.tier ? ' · ' + x.tier[0].toUpperCase() + x.tier.slice(1) : '') + '</p>' + (x.detail || '')
      + '<p><a class="btn ghost" href="' + go[0] + '" id="ppbGo">＋ ' + go[1] + '</a></p>' + badgeFoot(id, me)
      + '<button class="link" id="ppbClose">Close</button></div>';
    s.hidden = false;
    $('#ppbGo').onclick = function () { s.hidden = true; };
    $('#ppbClose').onclick = function () { s.hidden = true; if (done) done(); };
    wireBadgeFoot(s, me, function () { badgeSheet(id, me, done); });
  });
}
var TIER_COL = { gold: ['#F6E08E', '#C9962E', 'GOLD'], silver: ['#F2F4F6', '#9AA4AD', 'SILVER'], bronze: ['#F0B887', '#A8652F', 'BRONZE'], '': ['#C9D3DB', '#6B7B88', 'ON THE WAY'] };
/* the badge's card: a picture (1080 wide) of the badge, the traveller's name and up to four of the photos */
function badgeCard(x) {
  var W = 1080, P = x.photos.length, H = P ? 1350 : 860, c = document.createElement('canvas'); c.width = W; c.height = H;
  var g = c.getContext('2d'), col = TIER_COL[x.tier || ''], head = "'Montserrat', Arial, sans-serif";
  var rr = function (X, Y, w, hh, r) { g.beginPath(); g.moveTo(X + r, Y); g.arcTo(X + w, Y, X + w, Y + hh, r); g.arcTo(X + w, Y + hh, X, Y + hh, r); g.arcTo(X, Y + hh, X, Y, r); g.arcTo(X, Y, X + w, Y, r); g.closePath(); };
  var fit = function (txt, size, weight, max) { do { g.font = weight + ' ' + size + 'px ' + head; size -= 2; } while (g.measureText(txt).width > max && size > 20); };
  return (document.fonts && document.fonts.load ? Promise.all([document.fonts.load("700 60px 'Montserrat'"), document.fonts.load("500 30px 'Montserrat'")]).catch(function () {}) : Promise.resolve())
    .then(function () {
      return Promise.all(x.photos.map(function (id) {
        return DB.get('photos', id).then(function (p) { return p && p.blob && window.createImageBitmap ? createImageBitmap(p.blob).catch(function () { return null; }) : null; });
      }));
    }).then(function (imgs) {
      imgs = imgs.filter(Boolean);
      var bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0B2D4A'); bg.addColorStop(1, '#06192A'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(218,169,77,.55)'; g.lineWidth = 4; rr(28, 28, W - 56, H - 56, 28); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#DAA94D'; g.font = '600 30px ' + head; g.fillText('W A Y S H E L F   ·   T R A V E L L E R ’ S   P A S S P O R T', W / 2, 96);
      // the disc, in its metal
      var cx = W / 2, cy = 300, R = 150, m = g.createRadialGradient(cx - 50, cy - 60, 20, cx, cy, R); m.addColorStop(0, col[0]); m.addColorStop(1, col[1]);
      g.beginPath(); g.arc(cx, cy, R + 14, 0, 7); g.fillStyle = 'rgba(255,255,255,.12)'; g.fill();
      g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = m; g.fill(); g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.55)'; g.stroke();
      g.font = '150px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.fillStyle = '#fff'; g.fillText(x.icon, cx, cy + 8);
      g.font = '700 28px ' + head; var tw = g.measureText(col[2]).width + 56; rr(cx - tw / 2, cy + R - 22, tw, 50, 25); g.fillStyle = col[1]; g.fill();
      g.fillStyle = '#fff'; g.fillText(col[2], cx, cy + R + 4);
      fit(x.title, 66, '700', W - 140); g.fillStyle = '#fff'; g.fillText(x.title, cx, 560);
      fit(x.line, 36, '500', W - 160); g.fillStyle = '#9FE3DE'; g.fillText(x.line, cx, 628);
      fit(x.name, 34, '600', W - 160); g.fillStyle = '#DAA94D'; g.fillText(x.name, cx, 688);
      // the photos: one large, two side by side, one beside two, or four
      if (imgs.length) {
        var X0 = 70, Y0 = 740, AW = W - 140, AH = H - 140 - Y0, gp = 14, boxes = [];
        if (imgs.length === 1) boxes = [[X0, Y0, AW, AH]];
        else if (imgs.length === 2) boxes = [[X0, Y0, (AW - gp) / 2, AH], [X0 + (AW + gp) / 2, Y0, (AW - gp) / 2, AH]];
        else if (imgs.length === 3) boxes = [[X0, Y0, (AW - gp) * 0.58, AH], [X0 + (AW - gp) * 0.58 + gp, Y0, (AW - gp) * 0.42, (AH - gp) / 2], [X0 + (AW - gp) * 0.58 + gp, Y0 + (AH + gp) / 2, (AW - gp) * 0.42, (AH - gp) / 2]];
        else boxes = [[X0, Y0, (AW - gp) / 2, (AH - gp) / 2], [X0 + (AW + gp) / 2, Y0, (AW - gp) / 2, (AH - gp) / 2], [X0, Y0 + (AH + gp) / 2, (AW - gp) / 2, (AH - gp) / 2], [X0 + (AW + gp) / 2, Y0 + (AH + gp) / 2, (AW - gp) / 2, (AH - gp) / 2]];
        imgs.forEach(function (im, i) {
          var b = boxes[i], k = Math.max(b[2] / im.width, b[3] / im.height), sw = b[2] / k, sh = b[3] / k;
          g.save(); rr(b[0], b[1], b[2], b[3], 18); g.clip(); g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, b[0], b[1], b[2], b[3]); g.restore();
        });
      }
      g.font = '600 28px ' + head; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText('Wayshelf · Your Life Library', cx, H - 92);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.9); });
    });
}
/* the card, shown first; then shared (the phone's share sheet, with the picture) or saved */
function shareBadgeSheet(id, me, back) {
  var s = $('#sheet');
  s.innerHTML = '<div class="sheet-in pp-sheet"><h3>Share this badge</h3><p class="small">Making your card…</p></div>'; s.hidden = false;
  badgeNow(id, me).then(function (x) {
    return badgeCard(x).then(function (blob) {
      var url = URL.createObjectURL(blob), file = new File([blob], 'wayshelf-' + fileName(x.title).toLowerCase() + '.jpg', { type: 'image/jpeg' });
      var words = (x.tier ? x.tier[0].toUpperCase() + x.tier.slice(1) + ' for ' : 'On the way to ') + x.title + ': ' + x.line + '. My traveller\'s passport on Wayshelf: ' + APP_URL;
      var canFile = navigator.canShare && navigator.canShare({ files: [file] });
      s.innerHTML = '<div class="sheet-in pp-sheet pp-card"><h3>Share this badge</h3><img class="pp-cardimg" src="' + url + '" alt="Your badge card">'
        + '<p class="small">' + (x.photos.length ? 'With ' + x.photos.length + ' of your photos' + (picsOf(me, x.key).length ? '' : ' from its places') + '. ' : 'No photos yet: add some to this badge and they go on its card. ')
        + 'Add photos to the badge to choose the ones it shows: its own come first.</p>'
        + '<div class="row-btns">' + (canFile ? '<button class="btn" id="ppcShare">↗ Share…</button>' : '') + '<button class="btn ' + (canFile ? 'ghost' : '') + '" id="ppcSave">⤓ Save the picture</button>'
        + '<button class="link" id="ppcBack">Back</button></div></div>';
      var save = function () { var a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); toast('Saved to your Downloads'); };
      if ($('#ppcShare')) $('#ppcShare').onclick = function () { navigator.share({ files: [file], title: x.title, text: words }).catch(function (e) { if (e && e.name !== 'AbortError') save(); }); };
      $('#ppcSave').onclick = save;
      $('#ppcBack').onclick = function () { URL.revokeObjectURL(url); if (back) back(); else s.hidden = true; };
    });
  }).catch(function () { s.innerHTML = '<div class="sheet-in pp-sheet"><p>The card could not be made on this phone.</p><button class="link" data-act="sheet-close">Close</button></div>'; });
}
/* a country, close up (tapped on the map, or from a stamp): its World Heritage sites and its places on the World List to tick,
   and its photos */
function countrySheet(cc, me, whs, list, done) {
  var s = $('#sheet');
  var drawS = function (keep) {
    return DB.all('trips').then(function (all) {
      var pb = passportBook(all.filter(function (t) { return t.kind !== 'event'; }), me, whs, list);
      var sites = (whs || []).filter(function (x) { return x.cc.indexOf(cc) >= 0; }).sort(function (a, b) { return a.n.localeCompare(b.n); });
      var own = (list || []).filter(function (p) { return p.cc === cc && !p.main; });
      var been = cc in pb.seen, y = keep ? sheetScroll(s) : null;
      s.innerHTML ='<div class="sheet-in pp-sheet pp-land-sheet"><h3>' + flagOf(cc) + ' ' + h(landName(cc)) + '</h3>'
        + '<p class="small">' + (cc === pb.home ? 'Home.' : been ? 'You have been here.' : 'Not been yet: tick a site or a place here, or add a visit from Countries and territories.') + '</p>'
        + (sites.length ? '<p class="pp-sub2">World Heritage · ' + sites.filter(function (x) { return pb.mine[x.id]; }).length + ' of ' + sites.length + ' seen</p><ul class="pp-ticks">'
          + sites.map(function (x) {
            var f = pb.tv.found[x.id];
            return '<li><label><input type="checkbox" data-site="' + h(x.id) + '"' + (pb.mine[x.id] ? ' checked' : '') + '> ' + h(x.n) + '</label>' + (f && f.trip && !pb.mine[x.id] ? ' <small>on ' + h(shortTrip(f.trip)) + '</small>' : '') + '</li>';
          }).join('') + '</ul>' : '<p class="small">No World Heritage sites here.</p>')
        + (own.length ? '<p class="pp-sub2">Places on the World List</p><ul class="pp-ticks">' + own.map(function (p) {
            var why = pb.world[p.id];
            return '<li><label><input type="checkbox" data-place="' + h(p.id) + '"' + (why ? ' checked' : '') + (why && why !== 'me' ? ' disabled' : '') + '> ' + h(p.n) + '</label>'
              + (why === 'country' ? ' <small>been to ' + h(landName(cc)) + '</small>' : why === 'trip' ? ' <small>on a trip</small>' : '') + '</li>';
          }).join('') + '</ul>' : '')
        + '<div class="pp-badgefoot"><button class="btn ghost" id="ppcPics">📷 Photos of ' + h(landName(cc)) + (picsOf(me, 'cc-' + cc).length ? ' (' + picsOf(me, 'cc-' + cc).length + ')' : '') + '</button> '
        + (sites.length ? '<button class="btn" data-bshare="land-' + cc + '">↗ Share this badge</button>' : '') + '</div>'
        + '<button class="link" id="ppcClose">Close</button></div>';
      s.hidden = false; if (y) sheetRestore(s, y);          // a tick keeps the place in the list
      var again = function () { drawS(true); };
      wireBadgeFoot(s, me, function () { countrySheet(cc, me, whs, list, done); });
      $$('[data-site]', s).forEach(function (b) {
        b.onchange = function () { var f = pb.tv.found[b.dataset.site]; tickSite(me, b.dataset.site, b.checked, f && f.seen); savePassport(me).then(again); };
      });
      $$('[data-place]', s).forEach(function (b) {
        b.onchange = function () { var id = b.dataset.place; me.places = (me.places || []).filter(function (x) { return x !== id; }); if (b.checked) me.places.push(id); savePassport(me).then(again); };
      });
      $('#ppcPics').onclick = function () { picsSheet(me, 'cc-' + cc, flagOf(cc) + ' ' + h(landName(cc)), function () { countrySheet(cc, me, whs, list, done); }); };
      $('#ppcClose').onclick = function () { s.hidden = true; if (done) done(); };
    });
  };
  drawS();
}
function itemHTML(it) {
  var ic = icon(TYPE_ICON[String(it.type || '').toLowerCase()] || 'star', 'ic type');
  var facts = (it.facts || []).map(function (f) { return '<p class="fact">' + (f[0] ? '<strong>' + h(f[0]) + ':</strong> ' : '') + h(f[1]) + '</p>'; }).join('');
  var link = safeUrl(it.link) ? '<p class="fact"><a href="' + h(safeUrl(it.link)) + '" target="_blank" rel="noopener">' + h(it.link_text || 'More details') + '</a></p>' : '';
  var fno = String(it.type || '').toLowerCase() === 'flight' ? flightNumber(it) : '';
  if (fno) link += '<p class="fact"><a href="' + h(liveLink(fno)) + '" target="_blank" rel="noopener">✈️ Live status of ' + h(fno) + '</a></p>';
  var typeName = (TYPES.filter(function (x) { return x[0] === it.type; })[0] || [0, it.type || ''])[1];
  var st = it.status && it.status.length > 1 ? '<span class="chip ' + h(it.status[0]) + '">' + h(it.status[1]) + '</span>' : '';
  facts += (it.legs || []).map(function (l) {        // a flight's legs, airport to airport (FORMAT.md, "Flight legs")
    var bits = [l.date ? niceDate(l.date, true) : '', l.times, l.flight, l.duration, l.cabin].filter(Boolean);
    return (l.connection ? '<p class="fact small">' + h(l.connection) + '</p>' : '')
      + '<p class="fact"><strong>' + h((l.from && l.from.name) || '') + ' → ' + h((l.to && l.to.name) || '') + '</strong>'
      + (bits.length ? '<br>' + bits.map(h).join(' · ') : '') + '</p>';
  }).join('');
  return '<article class="item' + (it.photo ? ' has-side' : '') + '">' + (it.photo ? '<div class="side"><img data-photo="' + h(it.photo) + '" alt=""></div>' : '')
    + '<div class="main"><header><h4>' + ic + '<span>' + h(it.title || typeName) + '</span></h4><span class="kind">' + h(typeName) + '</span>' + st + '</header>'
    + (it.when ? '<p class="meta">' + h(it.when) + '</p>' : '') + facts + link + (it.description ? '<div class="desc">' + paras(it.description) + '</div>' : '') + '</div></article>';
}

function bookView(id, jump) {
  return DB.get('trips', id).then(function (t) {
    if (!t) { location.hash = '#/'; return; }
    var st = stage(t), brand = (t.source && t.source.brand && t.source.brand.name) ? t.source.brand : null;
    var ev = isEvent(t) ? eventOf(t) : null, mem = ev && ev[0] === 'memoriam', legacy = ev && ev[0] === 'legacy';
    var kick = ev ? (ev[0] === 'other' ? t.event_label || 'A moment' : ev[4].kick) : st === 'memories' ? 'Memory' : st === 'planning' ? 'Holiday plan' : 'Itinerary';
    var when = [dateRange(t), nights(t)].filter(Boolean).join(' · ');
    var storyName = mem ? 'Their life' : legacy ? 'My life' : ev || st === 'memories' ? 'The story' : 'Your journey';
    var nav = [], sec = [];
    if (t.introduction || (t.highlights || []).length) {
      nav.push(['journey', storyName]);
      var hl = (t.highlights || []).filter(function (x) { return x.photo; }).map(function (x) { return '<figure class="hl"><img data-photo="' + h(x.photo) + '" alt="">' + (x.caption ? '<figcaption>' + h(x.caption) + '</figcaption>' : '') + '</figure>'; }).join('');
      sec.push('<section id="journey"><p class="kicker">' + storyName + '</p><h2>' + h(mem && t.person ? t.person : t.title || 'Our trip') + '</h2><div class="prose">' + paras(t.introduction) + '</div>'
        + (hl ? '<h3 class="kicker">Highlights</h3><div class="hl-grid">' + hl + '</div>' : '') + '</section>');
    }
    if ((t.days || []).length) {
      nav.push(['days', ev ? 'The programme' : 'Day by day']);
      var tabs = t.days.map(function (d, i) { return '<a href="#day-' + (i + 1) + '" data-iso="' + h(d.date || '') + '">Day ' + (i + 1) + '</a>'; }).join('');
      var days = t.days.map(function (d, i) {
        return '<article class="day" id="day-' + (i + 1) + '" data-iso="' + h(d.date || '') + '"><div class="dayhead"><span class="daynum">Day ' + (i + 1) + '</span><div><h3>' + h(d.title || placeOf(t, d) || 'Day ' + (i + 1)) + '</h3>'
          + '<p class="meta">' + [niceDate(d.date, true), d.location].filter(Boolean).map(h).join(' · ') + '</p></div></div>'
          + (d.photo ? '<figure class="daypic"><img data-photo="' + h(d.photo) + '" alt=""></figure>' : '') + '<div class="prose">' + paras(d.description) + '</div>'
          + (d.items || []).map(itemHTML).join('') + '</article>';
      }).join('');
      sec.push('<section id="days"><p class="kicker">' + (ev ? 'The programme' : 'Day by day') + '</p><h2>' + (ev ? 'How the day unfolds' : st === 'memories' ? 'How it went, day by day' : 'Your journey, day by day') + '</h2>'
        + (t.days.length > 1 ? '<nav class="daytabs">' + tabs + '</nav>' : '') + days + '</section>');
    }
    if ((t.whole_trip || []).length) {
      nav.push(['whole', 'Whole trip']);
      sec.push('<section id="whole"><p class="kicker">Whole-trip items</p><h2>Arrangements for the whole journey</h2>' + t.whole_trip.map(itemHTML).join('') + '</section>');
    }
    if ((t.diary || []).length) {
      nav.push(['diary', ev ? 'Moments' : 'Travel diary']);
      var entries = t.diary.slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); }).map(function (en) {
        var pics = (en.photos || []).map(function (p) { return '<img data-photo="' + h(p) + '" alt="" loading="lazy">'; }).join('');
        return '<article class="entry"><p class="meta">' + [niceDate(en.date, true), en.place].filter(Boolean).map(h).join(' · ') + (en.by ? ' <span class="by">Added by ' + h(en.by) + '</span>' : '') + '</p><div class="prose">' + paras(en.text) + '</div>' + voiceList(en.voice) + (pics ? '<div class="gallery n' + Math.min((en.photos || []).length, 3) + '">' + pics + '</div>' : '') + '</article>';
      }).join('');
      sec.push('<section id="diary"><p class="kicker">' + (ev ? 'Moments' : 'Travel diary') + '</p><h2>' + (mem ? 'Remembered by those who loved them' : ev ? 'Moments to remember' : 'In our own words') + '</h2>' + entries + '</section>');
    }
    var gal = (t.photos || []).concat(t.myPhotos || []);
    if (gal.length) {
      nav.push(['photos', 'Photos']);
      sec.push('<section id="photos"><p class="kicker">Photos</p><h2>' + gal.length + (gal.length === 1 ? ' photo' : ' photos') + '</h2><div class="gallery">'
        + gal.map(function (p) { return '<img data-photo="' + h(p) + '" alt="" loading="lazy" data-act="big">'; }).join('') + '</div></section>');
    }
    if (brand) {
      var c = [];
      if (brand.email) c.push('<a class="btn" href="mailto:' + h(brand.email) + '">' + icon('mail') + h(brand.email) + '</a>');
      if (brand.telephone) c.push('<a class="btn ghost" href="tel:' + h(String(brand.telephone).replace(/[^0-9+]/g, '')) + '">' + icon('phone') + h(brand.telephone) + '</a>');
      if (brand.website) c.push('<a class="btn ghost" href="' + h(/^https?:/.test(brand.website) ? brand.website : 'https://' + brand.website) + '" target="_blank" rel="noopener">' + icon('globe') + h(brand.website) + '</a>');
      sec.push('<section id="contact" class="cta"><p class="kicker">Your travel adviser</p><h2>' + h(brand.name || 'Your adviser') + '</h2><div class="btns">' + c.join('') + '</div></section>');
    }
    if (!sec.length) sec.push('<section class="emptybook"><p>This book is still empty.</p><a class="btn" href="#/edit/' + h(t.id) + '">' + icon('edit') + 'Start writing it</a></section>');
    var back = t.back || {};
    var backHtml = (back.photo || back.text) ? '<section class="backcover' + (back.photo ? ' has-img' : '') + '"' + (back.photo ? ' data-bg="' + h(back.photo) + '"' : '') + '>' + (back.text ? '<div class="shade"><p>' + h(back.text) + '</p></div>' : '') + '</section>' : '';
    var c0 = coverOf(t);
    show('<div class="topbar"><div class="in"><a class="pill" href="' + (isEvent(t) ? '#/occasions">‹ Occasions' : '#/trips">‹ Trips') + '</a><span class="tb-title">' + h(brand && brand.name ? brand.name : 'Wayshelf') + '</span>'
      + (t.kind !== 'event' ? '<a class="pill" href="#/maps/' + h(t.id) + '">🗺️ Map</a>' : '')       // this trip's route on its own
      + '<button class="pill" data-act="share" data-id="' + h(t.id) + '">' + icon('share') + 'Share</button><a class="pill" href="#/edit/' + h(t.id) + '">' + icon('edit') + 'Edit</a></div></div>'
      + '<header class="bookhead' + (mem ? ' memoriam' : '') + '"><div class="hero' + (c0 ? '' : ' plain') + '"' + (c0 ? ' data-bg="' + h(c0) + '"' : '') + '></div><div class="titleband"><div class="in"><div class="kick">' + h(kick) + '</div><h1>' + h(t.title || 'Untitled') + '</h1>'
      + (t.destination || (ev && t.person && !mem) ? '<div class="sub">' + h([ev && !mem ? t.person : '', t.destination].filter(Boolean).join(' · ')) + '</div>' : '')
      + '<div class="row2">' + (when ? '<span>' + h(when) + '</span>' : '') + (t.travellers ? '<strong>' + h(t.travellers) + '</strong>' : '') + '</div>'
      + sharedBar(t)
      + (nav.length > 1 ? '<nav class="secnav">' + nav.map(function (n) { return '<a href="#' + n[0] + '">' + h(n[1]) + '</a>'; }).join('') + '</nav>' : '')
      + '<div class="wx" hidden id="bookwx"></div></div></div></header><main class="book-main">' + sec.join('') + '</main>' + backHtml
      + '<footer class="bookfoot">' + (brand ? 'Prepared by ' + h(brand.name || 'your adviser') + (fromAdviser(t) && t.source.synced ? ' · updated ' + h(new Date(t.source.synced).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '') + '<br>' : '')
      + 'Kept on this phone by Wayshelf' + (ED.pdfFooter ? ' · ' + ED.pdfFooter : '') + '</footer>', function () {
      window.scrollTo(0, 0);
      countWaiting(t);
      if (t.kind !== 'event' && st !== 'memories') guidesSection(t).then(function (html) { var m = $('.book-main'); if (html && m && !$('#guides')) { var d = $('#days') || $('#journey'); if (d) d.insertAdjacentHTML('afterend', html); else m.insertAdjacentHTML('afterbegin', html); } });
      if (st === 'away') {
        var box = $('#bookwx'); drawWeather(box, t); ensurePlaces(t).then(function (ch) { if (ch) drawWeather(box, t); });
        var now = today(), todayEl = $$('.day[data-iso]').filter(function (d) { return d.getAttribute('data-iso') === now; })[0];
        $$('.daytabs a').forEach(function (a) { if (a.getAttribute('data-iso') === now) a.classList.add('today'); });
        if (jump && todayEl) setTimeout(function () { todayEl.scrollIntoView({ behavior: 'smooth' }); }, 150);
      }
    });
  });
}

/* ---------- editing a trip ---------- */
var editing = null, saveTimer = null;
function field(label, path, value, opts) {
  opts = opts || {};
  var attrs = ' data-f="' + h(path) + '"' + (opts.kind ? ' data-kind="' + opts.kind + '"' : '');
  var input = opts.area ? '<textarea rows="' + (opts.rows || 4) + '"' + attrs + ' placeholder="' + h(opts.ph || '') + '">' + h(value) + '</textarea>'
    : opts.select ? '<select' + attrs + '>' + opts.select.map(function (o) { return '<option value="' + h(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + h(o[1]) + '</option>'; }).join('') + '</select>'
      : '<input type="' + (opts.type || 'text') + '"' + attrs + ' value="' + h(value) + '" placeholder="' + h(opts.ph || '') + '"' + (opts.list ? ' list="' + opts.list + '"' : '') + '>';
  return '<label class="fld' + (opts.half ? ' half' : '') + '"><span>' + h(label) + '</span>' + input + (opts.help ? '<small>' + h(opts.help) + '</small>' : '') + '</label>';
}
function photoSlot(path, id, label) {
  return '<div class="pslot"><span class="plabel">' + h(label) + '</span>' + (id ? '<img data-photo="' + h(id) + '" alt=""><div class="prow"><button data-act="photo-set" data-path="' + h(path) + '">Change</button><button data-act="photo-clear" data-path="' + h(path) + '">Remove</button></div>'
    : '<button class="padd" data-act="photo-set" data-path="' + h(path) + '">＋ Add a photo</button>') + '</div>';
}
function factsText(f) { return (f || []).map(function (x) { return x[0] ? x[0] + ': ' + x[1] : x[1]; }).join('\n'); }
function parseFacts(s) {
  return String(s || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
    var m = l.match(/^([^:]{1,30}):\s*(.+)$/); return m && !/^https?$/i.test(m[1]) ? [m[1].trim(), m[2].trim()] : ['', l];
  });
}
function getPath(o, p) { return p.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
function setPath(o, p, v) {
  var ks = p.split('.'), last = ks.pop(), tgt = ks.reduce(function (a, k) { if (a[k] == null) a[k] = {}; return a[k]; }, o); tgt[last] = v;
}
function queueSave() {
  var s = $('#saved'); if (s) s.textContent = 'Saving…';
  if (editing && canEdit(editing)) editing.collab.dirty = true;     // "Update for everyone" then appears on the book
  clearTimeout(saveTimer);
  saveTimer = setTimeout(function () { saveTrip(editing).then(function () { var s2 = $('#saved'); if (s2) s2.textContent = 'Saved on this phone'; }); }, 400);
}
function flushSave() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; return saveTrip(editing); } return Promise.resolve(); }

function fromAdviser(t) { return !!(t && t.source && t.source.by === 'tailorway'); }

/* a trip from a travel adviser: the adviser keeps it up to date, so only the traveller's own photos and diary are theirs to add */
function editAdviserTrip(t) {
  var brand = (t.source.brand || {}).name || 'your travel adviser';
  var diary = (t.diary || []).map(function (en, i) {
    if (!en.mine) return '';                         // the adviser's own diary entries are theirs
    var p = 'diary.' + i;
    return '<div class="card entry-ed">' + field('Date', p + '.date', en.date, { type: 'date', half: true }) + field('Place', p + '.place', en.place, { half: true, ph: 'Where you were' })
      + field('What happened', p + '.text', en.text, { area: true, rows: 5, ph: 'Write it the way you would tell a friend' })
      + '<div class="thumbs">' + (en.photos || []).map(function (ph, k) { return '<span class="th"><img data-photo="' + h(ph) + '" alt=""><button data-act="diary-photo-del" data-i="' + i + '" data-k="' + k + '" aria-label="Remove">×</button></span>'; }).join('')
      + '<button class="padd sm" data-act="diary-photos" data-i="' + i + '">＋ Photos</button></div><button class="link danger" data-act="diary-del" data-i="' + i + '">Remove this entry</button></div>';
  }).join('');
  var gallery = (t.myPhotos || []).map(function (p, k) {
    return '<span class="th' + (t.myCover === p ? ' is-cover' : '') + '"><img data-photo="' + h(p) + '" alt=""><button data-act="gal-del" data-k="' + k + '" aria-label="Remove">×</button><button class="star" data-act="gal-cover" data-k="' + k + '" aria-label="Use as the cover">★</button></span>';
  }).join('');
  show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ Done</a><span class="tb-title" id="saved">Saved on this phone</span></div></div>'
    + '<main class="editor"><h1>' + h(t.title || 'Your trip') + '</h1>'
    + '<div class="card note"><p><b>From ' + h(brand) + '.</b> They keep the itinerary up to date, and any changes they make arrive here by themselves. Add your own photos and travel diary below: they stay yours.</p></div>'
    + '<h2>My photos</h2><div class="card"><div class="thumbs">' + gallery + '<button class="padd sm" data-act="gal-add">＋ Add photos</button></div><small class="help">Tap ★ on one of your photos to make it the cover.</small></div>'
    + '<h2>My travel diary</h2>' + diary + '<div class="card"><button class="btn ghost" data-act="diary-add">＋ Add a diary entry</button></div>'
    + '<div class="card"><button class="link danger" data-act="trip-del">Remove this trip from my shelf</button></div></main>');
}

function editView(id, dayIndex) {
  return DB.get('trips', id).then(function (t) {
    if (!t) { location.hash = '#/'; return; }
    editing = t;
    if (fromAdviser(t)) return editAdviserTrip(t);
    if (t.collab && !canEdit(t)) {                    // a shared book is changed by its owner and editors; others add to it
      return show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ Back</a></div></div><main class="editor"><h1>' + h(t.title || 'Shared book') + '</h1>'
        + '<div class="card note"><p><b>This is a shared book.</b> Its owner and editors look after it, and their changes arrive here by themselves.'
        + (t.collab.role === 'add' ? ' You can add your own photos and stories for them to approve.</p><a class="btn" href="#/contribute/' + h(t.id) + '">＋ Add to this book</a>' : '</p>')
        + '</div><div class="card"><button class="link danger" data-act="trip-del">Remove this book from my shelf</button></div></main>');
    }
    if (dayIndex != null) return editDay(t, +dayIndex);
    if (isEvent(t)) return editEvent(t);
    var isMem = t.kind === 'memory';
    var kindSel = KIND_OPTIONS, kindNow = isMem ? 'memory' : t.planning ? 'planning' : 'trip';
    var days = (t.days || []).map(function (d, i) {
      return '<a class="dayrow" href="#/edit/' + h(t.id) + '/day/' + i + '"><span class="daynum">Day ' + (i + 1) + '</span><span><b>' + h(d.title || d.location || 'Untitled day') + '</b><br><small>' + h([niceDate(d.date), (d.items || []).length ? (d.items.length + (d.items.length === 1 ? ' booking or plan' : ' bookings and plans')) : ''].filter(Boolean).join(' · ')) + '</small></span><span class="go">›</span></a>';
    }).join('');
    var canMake = !(t.days || []).length;
    var diary = (t.diary || []).map(function (en, i) {
      var p = 'diary.' + i;
      return '<div class="card entry-ed">' + field('Date', p + '.date', en.date, { type: 'date', half: true }) + field('Place', p + '.place', en.place, { half: true, ph: 'Where you were' })
        + field('What happened', p + '.text', en.text, { area: true, rows: 5, ph: 'Write it the way you would tell a friend' })
        + '<div class="thumbs">' + (en.photos || []).map(function (ph, k) { return '<span class="th"><img data-photo="' + h(ph) + '" alt=""><button data-act="diary-photo-del" data-i="' + i + '" data-k="' + k + '" aria-label="Remove">×</button></span>'; }).join('')
        + '<button class="padd sm" data-act="diary-photos" data-i="' + i + '">＋ Photos</button></div><button class="link danger" data-act="diary-del" data-i="' + i + '">Remove this entry</button></div>';
    }).join('');
    var gallery = (t.photos || []).map(function (p, k) {
      return '<span class="th' + (t.cover === p ? ' is-cover' : '') + '"><img data-photo="' + h(p) + '" alt=""><button data-act="gal-del" data-k="' + k + '" aria-label="Remove">×</button><button class="star" data-act="gal-cover" data-k="' + k + '" aria-label="Use as the cover">★</button></span>';
    }).join('');
    show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ Done</a><span class="tb-title" id="saved">Saved on this phone</span></div></div>'
      + '<main class="editor"><h1>' + (t.title ? 'Edit ' + h(t.title) : isMem ? 'A new memory' : 'A new trip') + '</h1>'
      + '<div class="card">' + field('What kind of book is it?', '_kind', kindNow, { select: kindSel })
      + field('Title', 'title', t.title, { ph: isMem ? 'e.g. Our Guatemala adventure' : 'e.g. Costa Rica in March' })
      + field('Where', 'destination', t.destination, { ph: 'e.g. Costa Rica', help: 'Country or main place. Used for the weather and local time while you are away.' })
      + field('First day', 'start', t.start, { type: 'date', half: true }) + field('Last day', 'end', t.end, { type: 'date', half: true })
      + (isMem ? field('Or roughly when', 'when', t.when, { ph: 'e.g. Summer 2019', help: 'If you do not remember the exact dates.' }) : '')
      + field('Who is going', 'travellers', t.travellers, { ph: 'e.g. James and Emma' }) + '</div>'
      + '<h2>Cover</h2><div class="card">' + photoSlot('cover', t.cover, 'Cover photo (the front of the book)') + '<small class="help">Without one, the first photo in the book is used.</small></div>'
      + '<h2>' + (isMem ? 'The story' : 'About the trip') + '</h2><div class="card">' + field(isMem ? 'Tell the story' : 'Introduction', 'introduction', t.introduction, { area: true, rows: 6, ph: isMem ? 'How it came about, the best bits, what you would tell a friend' : 'What the trip is about' }) + '</div>'
      + '<h2>Day by day</h2><div class="card">' + (days || '<p class="small">No days yet.</p>') + '<div class="row-btns">' + (canMake ? '<button class="btn" data-act="make-days">Make a day for each date</button>' : '') + '<button class="btn ghost" data-act="day-add">＋ Add a day</button></div></div>'
      + '<h2>Photos</h2><div class="card"><div class="thumbs">' + gallery + '<button class="padd sm" data-act="gal-add">＋ Add photos</button></div><small class="help">Tap ★ on a photo to make it the cover.</small></div>'
      + '<h2>Travel diary</h2>' + diary + '<div class="card"><button class="btn ghost" data-act="diary-add">＋ Add a diary entry</button></div>'
      + '<h2>Back cover</h2><div class="card">' + field('Closing words', 'back.text', (t.back || {}).text, { ph: 'e.g. Pura vida!' }) + photoSlot('back.photo', (t.back || {}).photo, 'Back cover photo') + '</div>'
      + '<div class="card"><button class="btn ghost" data-act="share" data-id="' + h(t.id) + '">' + icon('share') + 'Send this trip to someone</button><button class="link danger" data-act="trip-del">Delete this book</button></div>'
      + '</main>');
  });
}

var KIND_OPTIONS = [['trip', '🧳 A trip (coming up or under way)'], ['planning', '🗺️ A trip I am still planning'], ['memory', '📸 A travel memory']]
  .concat(EVENTS.map(function (e) { return ['event:' + e[0], e[3] + ' ' + e[2]]; }));

function diaryEditor(t, placePh) {
  return (t.diary || []).map(function (en, i) {
    var p = 'diary.' + i;
    return '<div class="card entry-ed">' + field('Date', p + '.date', en.date, { type: 'date', half: true }) + field('Place', p + '.place', en.place, { half: true, ph: placePh || 'Where you were' })
      + field('What happened', p + '.text', en.text, { area: true, rows: 5, ph: 'Write it the way you would tell a friend' })
      + '<div class="thumbs">' + (en.photos || []).map(function (ph, k) { return '<span class="th"><img data-photo="' + h(ph) + '" alt=""><button data-act="diary-photo-del" data-i="' + i + '" data-k="' + k + '" aria-label="Remove">×</button></span>'; }).join('')
      + '<button class="padd sm" data-act="diary-photos" data-i="' + i + '">＋ Photos</button></div>'
      + voiceList(en.voice, 'diary-voice-del', ' data-i="' + i + '"') + '<button class="btn ghost small" data-act="diary-voice" data-i="' + i + '">🎙 Record a voice note</button>'
      + '<button class="link danger" data-act="diary-del" data-i="' + i + '">Remove this entry</button></div>';
  }).join('');
}
function galleryEditor(t) {
  return (t.photos || []).map(function (p, k) {
    return '<span class="th' + (t.cover === p ? ' is-cover' : '') + '"><img data-photo="' + h(p) + '" alt=""><button data-act="gal-del" data-k="' + k + '" aria-label="Remove">×</button><button class="star" data-act="gal-cover" data-k="' + k + '" aria-label="Use as the cover">★</button></span>';
  }).join('');
}

/* a life event: the words follow its kind (a birth, a wedding, someone remembered...) */
function editEvent(t) {
  var e = eventOf(t), w = e[4], mem = e[0] === 'memoriam';
  var days = (t.days || []).map(function (d, i) {
    return '<a class="dayrow" href="#/edit/' + h(t.id) + '/day/' + i + '"><span class="daynum">' + (t.days.length > 1 ? 'Day ' + (i + 1) : 'The day') + '</span><span><b>' + h(d.title || 'The programme') + '</b><br><small>' + h([niceDate(d.date), (d.items || []).length ? d.items.length + ' planned' : ''].filter(Boolean).join(' · ')) + '</small></span><span class="go">›</span></a>';
  }).join('');
  show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ Done</a><span class="tb-title" id="saved">Saved on this phone</span></div></div>'
    + '<main class="editor"><h1>' + (t.title ? 'Edit ' + h(t.title) : e[3] + ' ' + h(e[2])) + '</h1>'
    + '<div class="card">' + field('What kind of book is it?', '_kind', 'event:' + e[0], { select: KIND_OPTIONS })
    + (e[0] === 'other' ? field('What kind of moment', 'event_label', t.event_label, { ph: 'e.g. Retirements, New homes, Christenings', help: 'Books with the same name share a shelf.' }) : '')
    + field('Title', 'title', t.title, { ph: w.ph })
    + field(w.person, 'person', t.person, { ph: mem ? 'e.g. Arthur Bell' : '' })
    + field(w.date, 'start', t.start, { type: 'date', half: true }) + (w.end ? field(w.end, 'end', t.end, { type: 'date', half: true }) : '')
    + field('Or roughly when', 'when', t.when, { ph: 'e.g. Spring 1975', help: 'If you do not know the exact date.' })
    + field('Where', 'destination', t.destination, { ph: mem ? 'e.g. Whitby, England' : 'e.g. St Mary\'s Church, Whitby', help: 'Town, country puts it on the map.' })
    + field(mem ? 'Family' : 'Who was there', 'travellers', t.travellers, { ph: mem ? 'e.g. Mary and the children' : 'e.g. Family and friends' })
    + '<label class="check"><input type="checkbox" data-f="yearly"' + (t.yearly ? ' checked' : '') + '><span>' + (mem ? 'Remember the day each year' : 'Show it coming round each year') + '</span></label></div>'
    + '<h2>Cover</h2><div class="card">' + photoSlot('cover', t.cover, 'Cover photo (the front of the book)') + '<small class="help">Without one, the first photo in the book is used.</small></div>'
    + '<h2>' + (mem ? 'Their life' : 'The story') + '</h2><div class="card">' + field(mem ? 'Their life, in your words' : 'Tell the story', 'introduction', t.introduction, { area: true, rows: 7, ph: mem ? 'Who they were, what they loved, what we will always remember' : 'How it came about, who was there, what made it special' }) + '</div>'
    + '<h2>Photos</h2><div class="card"><div class="thumbs">' + galleryEditor(t) + '<button class="padd sm" data-act="gal-add">＋ Add photos</button></div><small class="help">Tap ★ on a photo to make it the cover. Certificates and orders of service can go here too.</small></div>'
    + '<h2>Moments</h2>' + diaryEditor(t, 'Where it happened') + '<div class="card"><button class="btn ghost" data-act="diary-add">＋ Add a moment</button></div>'
    + '<h2>The programme</h2><div class="card">' + (days || '<p class="small">For a wedding day or a weekend: what happens, when and where.</p>') + '<div class="row-btns"><button class="btn ghost" data-act="day-add">＋ Add ' + ((t.days || []).length ? 'a day' : 'the programme') + '</button></div></div>'
    + '<h2>Back cover</h2><div class="card">' + field('Closing words', 'back.text', (t.back || {}).text, { ph: mem ? 'e.g. Forever in our hearts' : 'e.g. The best day of our lives' }) + photoSlot('back.photo', (t.back || {}).photo, 'Back cover photo') + '</div>'
    + '<div class="card"><button class="btn ghost" data-act="share" data-id="' + h(t.id) + '">' + icon('share') + 'Send this book to someone</button><button class="link danger" data-act="trip-del">Delete this book</button></div>'
    + '</main>');
}

function itemEditor(path, it, i) {
  return '<div class="card item-ed"><div class="item-top">' + field('Type', path + '.type', it.type || 'other', { select: TYPES.map(function (x) { return [x[0], x[1]]; }), half: true })
    + '<div class="mv"><button data-act="item-up" data-i="' + i + '" aria-label="Move up">↑</button><button data-act="item-del" data-i="' + i + '" aria-label="Remove">×</button></div></div>'
    + field('Name', path + '.title', it.title, { ph: 'e.g. BA2156 to San José, or Hotel Casa Santo Domingo' })
    + field('When', path + '.when', it.when, { ph: 'e.g. 10:40, check in from 3pm' })
    + field('Details', path + '.facts', factsText(it.facts), { area: true, rows: 3, kind: 'facts', ph: 'One per line, e.g.\nBooking reference: ABC123\nAddress: 4a Calle Oriente\nPhone: +502 7820 1220' })
    + field('Notes', path + '.description', it.description, { area: true, rows: 2 }) + field('Link', path + '.link', it.link, { type: 'url', ph: 'https://' }) + '</div>';
}
function editDay(t, i) {
  var d = t.days[i]; if (!d) { location.hash = '#/edit/' + t.id; return; }
  var p = 'days.' + i;
  show('<div class="topbar"><div class="in"><a class="pill" href="#/edit/' + h(t.id) + '">‹ Back</a><span class="tb-title" id="saved">Saved on this phone</span></div></div>'
    + '<main class="editor"><h1>Day ' + (i + 1) + '</h1><div class="card">' + field('Date', p + '.date', d.date, { type: 'date', half: true }) + field('Where', p + '.location', d.location, { half: true, ph: 'e.g. Antigua, Guatemala' })
    + field('Title', p + '.title', d.title, { ph: 'e.g. Volcanoes and coffee' }) + field('The day', p + '.description', d.description, { area: true, rows: 6, ph: 'What you will do, or what you did' })
    + photoSlot(p + '.photo', d.photo, 'Photo of the day') + '</div>'
    + '<h2>Bookings and plans</h2>' + (d.items || []).map(function (it, k) { return itemEditor(p + '.items.' + k, it, k); }).join('')
    + '<div class="card"><button class="btn ghost" data-act="item-add">＋ Add a flight, hotel or plan</button></div>'
    + '<div class="card row-btns">' + (i > 0 ? '<a class="btn ghost" href="#/edit/' + h(t.id) + '/day/' + (i - 1) + '">‹ Day ' + i + '</a>' : '') + (i < t.days.length - 1 ? '<a class="btn ghost" href="#/edit/' + h(t.id) + '/day/' + (i + 1) + '">Day ' + (i + 2) + ' ›</a>' : '')
    + '<button class="link danger" data-act="day-del" data-i="' + i + '">Remove this day</button></div></main>');
  view.setAttribute('data-day', i);
}

/* ---------- my documents ---------- */
function docsView() {
  return DB.all('docs').then(function (docs) {
    var groups = DOC_KINDS.map(function (k) {
      var mine = docs.filter(function (d) { return d.kind === k[0]; });
      if (!mine.length) return '';
      return '<h2>' + k[2] + ' ' + h(k[1]) + '</h2><div class="doc-grid">' + mine.map(function (d) {
        var exp = validDate(d.expires) ? (d.expires < today() ? '<small class="bad">Expired ' + h(niceDate(d.expires)) + '</small>' : '<small>Expires ' + h(niceDate(d.expires)) + '</small>') : '';
        var pic = d.type && d.type.indexOf('image/') === 0 ? '<img data-doc="' + h(d.id) + '" alt="">' : '<span class="doc-pdf">📄 ' + h((d.type || '').split('/').pop().toUpperCase() || 'File') + '</span>';
        return '<figure class="doc-tile"><a href="#" data-act="doc-open" data-id="' + h(d.id) + '">' + pic + '</a><figcaption><span class="cap">' + h(d.who || d.name || 'Document') + '</span>' + exp + '<button class="link danger" data-act="doc-del" data-id="' + h(d.id) + '">Remove</button></figcaption></figure>';
      }).join('') + '</div>';
    }).join('');
    show(brandbar() + '<main class="editor"><h1 class="page-title">My documents</h1>' + (groups || '<div class="card"><p>Nothing here yet. Add a photo of each passport, your visas or ESTAs, your insurance and your certificates, and they are always to hand, even with no signal.</p></div>')
      + '<h2>Add a document</h2><div class="card">' + field('What is it?', '_dkind', 'passport', { select: DOC_KINDS.map(function (k) { return [k[0], k[1]]; }) })
      + field('Whose', '_dwho', '', { ph: 'e.g. James' }) + field('Expires', '_dexp', '', { type: 'date', help: 'Wayshelf shows when it has run out.' })
      + '<button class="btn" data-act="doc-add">Choose a photo or PDF</button></div><p class="small center">Documents stay on this phone only.</p></main>', function () {
      tabbar('more');
      $$('[data-doc]').forEach(function (img) {
        var d = docs.filter(function (x) { return x.id === img.getAttribute('data-doc'); })[0];
        if (d) img.src = urls['d' + d.id] || (urls['d' + d.id] = URL.createObjectURL(d.blob));
      });
    });
  });
}

/* ---------- backup and settings ---------- */
/* help and questions: the website's own guides and questions (help.json, made from them by tools/build_help.py), kept
   on the phone, with a search across them that shows the questions and the parts of guides that match */
var HELP = null;
function helpData() {
  if (HELP) return Promise.resolve(HELP);
  return fetch('help.json?v=' + BUILD).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    HELP = d && d.topics ? d : null;
    if (HELP && ED.help) Object.keys(ED.help).forEach(function (k) { HELP[k] = ED.help[k]; });      // the edition's contact and site
    return HELP;
  }, function () { return null; });
}
function helpView(id) {
  return helpData().then(function (d) {
    if (!d) { show(brandbar() + '<main class="editor help"><h1 class="page-title">Help</h1><p>The help could not be opened just now. Try again with a signal.</p></main>', function () { tabbar('more'); }); return; }
    var t = id && d.topics.filter(function (x) { return x.id === id; })[0];
    var foot = '<div class="card help-foot">' + (!d.contact ? '' : '<p><b>Still stuck?</b> Email <a href="mailto:' + h(d.contact) + '">' + h(d.contact) + '</a> and say what you were trying to do and what happened.</p>')
      + (d.site ? '<p class="small">The same help is on <a href="' + h(d.site) + 'help/index.html" target="_blank" rel="noopener">the Wayshelf website</a>, with pictures.</p>' : '')
      + ((d.privacy || d.site) ? '<p class="small"><a href="' + h(d.privacy || (d.site + 'privacy.html')) + '" target="_blank" rel="noopener">Privacy policy</a>.</p>' : '') + '</div>';
    if (t) {
      show(brandbar() + '<main class="editor help"><p class="small"><a href="#/help">‹ Help</a></p><h1 class="page-title">' + t.icon + ' ' + h(t.title) + '</h1>'
        + (t.lead ? '<p class="page-lead">' + t.lead + '</p>' : '') + '<article class="prose help-prose">' + t.html + '</article>' + foot + '</main>', function () { tabbar('more'); window.scrollTo(0, 0); });
      return;
    }
    var faq = d.topics.filter(function (x) { return x.id === 'faq'; })[0], guides = d.topics.filter(function (x) { return x.id !== 'faq'; });
    show(brandbar() + '<main class="editor help"><h1 class="page-title">Help and questions</h1>'
      + '<p class="page-lead">How everything in Wayshelf works, and the things people ask most.</p>'
      + '<input id="helpFind" class="pp-find" type="search" placeholder="Search the help, e.g. backup, badge, map" autocomplete="off">'
      + '<div id="helpHits" hidden></div><div id="helpHome">'
      + (faq ? '<div class="card menu help-faq"><a href="#/help/faq"><span class="big">' + faq.icon + '</span><span><b>Questions</b><small>' + h(faq.line) + '</small></span><span class="go">›</span></a></div>' : '')
      + '<h2>Guides</h2><div class="card menu">' + guides.map(function (x) {
        return '<a href="#/help/' + h(x.id) + '"><span class="big">' + x.icon + '</span><span><b>' + h(x.title) + '</b><small>' + h(x.line) + '</small></span><span class="go">›</span></a>';
      }).join('') + '</div></div>' + foot + '</main>', function () {
      tabbar('more');
      // the search: each question, and each part of a guide (a heading with what follows), that has every word looked for
      var parts = [];
      d.topics.forEach(function (x) {
        var box = document.createElement('div'); box.innerHTML = x.html;
        if (x.id === 'faq') { $$('details', box).forEach(function (q) { parts.push({ t: x, q: true, html: q.outerHTML, text: plain(q.textContent) }); }); return; }
        var cur = { t: x, head: '', html: '' };
        Array.prototype.forEach.call(box.children, function (el) {
          if (el.tagName === 'H2') { if (cur.html) parts.push(cur); cur = { t: x, head: el.textContent, html: '' }; }
          else cur.html += el.outerHTML;
        });
        if (cur.html) parts.push(cur);
        parts.forEach(function (p) { if (!p.text) p.text = plain(p.t.title + ' ' + (p.head || '') + ' ' + p.html.replace(/<[^>]+>/g, ' ')); });
      });
      var find = $('#helpFind'), hits = $('#helpHits'), home = $('#helpHome');
      find.oninput = function () {
        var q = plain(find.value.trim()).split(/\s+/).filter(function (w) { return w.length > 1; });
        home.hidden = !!q.length; hits.hidden = !q.length; if (!q.length) return;
        var got = parts.filter(function (p) { return q.every(function (w) { return p.text.indexOf(w) >= 0; }); })
          .sort(function (a, b) { return (b.q ? 1 : 0) - (a.q ? 1 : 0); }).slice(0, 12);
        hits.innerHTML = got.length ? '<p class="small">' + got.length + (got.length === 1 ? ' answer' : ' answers') + '</p>' + got.map(function (p) {
          return p.q ? '<div class="card help-hit">' + p.html.replace('<details class="q">', '<details class="q" open>') + '</div>'
            : '<div class="card help-hit"><p class="small"><a href="#/help/' + h(p.t.id) + '">' + p.t.icon + ' ' + h(p.t.title) + ' ›</a></p>' + (p.head ? '<h3>' + h(p.head) + '</h3>' : '') + '<div class="prose help-prose">' + p.html + '</div></div>';
        }).join('') : '<p>Nothing found for that. Try other words' + (d.contact ? ', or email <a href="mailto:' + h(d.contact) + '">' + h(d.contact) + '</a>' : '') + '.</p>';
      };
    });
  });
}
function moreView() {
  var est = navigator.storage && navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve(null);
  return Promise.all([est, DB.all('trips'), navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(null)]).then(function (r) {
    var used = r[0] && r[0].usage ? (r[0].usage / 1048576).toFixed(1) + ' MB' : '';
    var fs = feeds().filter(function (f) { return f.brand && f.brand.name; });
    show(brandbar() + '<main class="editor"><h1 class="page-title">More</h1>'
      + '<div class="card menu"><a href="#" data-act="invite-app"><span class="big">💌</span><span><b>Invite family and friends</b><small>Share Wayshelf by WhatsApp, email, a link or a QR code</small></span><span class="go">›</span></a>'
      + '<a href="#/passport"><span class="big">📘</span><span><b>Your traveller\'s passport</b><small>Country stamps, region badges and the wonders you have seen</small></span><span class="go">›</span></a>'
      + '<a href="#/docs"><span class="big">🛂</span><span><b>My documents</b><small>Passports, visas, insurance and certificates</small></span><span class="go">›</span></a>'
      + '<a href="#" data-act="share-books"><span class="big">🔗</span><span><b>Share books</b><small>' + (hasServer() ? 'Send books to family and friends by link, with a PIN if you like' : 'Send books to family and friends as a file or a PDF') + '</small></span><span class="go">›</span></a>'
      + '<a href="#" data-act="add"><span class="big">＋</span><span><b>Add a book</b><small>A trip or a life moment, or open a file someone sent you</small></span><span class="go">›</span></a>'
      + '<a href="#/help"><span class="big">❓</span><span><b>Help and questions</b><small>How everything works, and answers to what people ask most</small></span><span class="go">›</span></a></div>'
      + (shares().length ? '<h2>Books you are sharing</h2><div class="card">' + shares().map(function (s) {
        return '<div class="sharerow"><span><b>' + h(s.titles.slice(0, 2).join(', ') + (s.titles.length > 2 ? ' and ' + (s.titles.length - 2) + ' more' : '')) + '</b><br><small>' + (s.pin ? '🔒 With a PIN · ' : '') + 'until '
          + h(new Date(s.expires * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + '</small></span><button class="link" data-act="share-copy" data-url="' + h(s.url) + '">Copy link</button><button class="link danger" data-act="stop-share" data-id="' + h(s.id) + '">Stop</button></div>';
      }).join('') + '</div>' : '')
      + (fs.length ? '<h2>Your travel advisers</h2><div class="card">' + fs.map(function (f) { return '<p><b>' + h(f.brand.name) + '</b><br><span class="small">Their trips update by themselves' + (f.checked ? ' · last checked ' + h(new Date(f.checked).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : '') + '</span></p>'; }).join('')
        + '<button class="btn ghost" data-act="check-now">Check for changes now</button></div>' : '')
      + guideSettingsHTML() + connectionsHTML()
      + '<h2>Your name</h2><div class="card">' + field('Shown on your shelf', '_owner', owner(), { ph: 'e.g. James and Emma' }) + '</div>'
      + '<h2>Backup</h2><div class="card"><p>Your trips, documents and passport live only on this phone. Save a backup now and then, and keep it somewhere safe, such as your Google Drive.</p>'
      + '<button class="btn" data-act="backup">Save a backup</button> <button class="btn ghost" data-act="import">Restore or open a file</button>'
      + '<p class="small">' + r[1].length + (r[1].length === 1 ? ' book' : ' books') + (used ? ' · ' + used + ' used on this phone' : '') + (r[2] === true ? ' · kept safe by the phone' : '') + '</p></div>'
      + '<h2>About</h2><div class="card"><p><b>Wayshelf</b>, your life\'s library. Every holiday and every celebration is a book on your shelf. Everything you add stays on this phone; nothing is sent anywhere. Weather and local times come from Open-Meteo, maps from OpenStreetMap.</p><p class="small">Version ' + h(BUILD) + '</p></div>'
      + credits() + '</main>', function () { tabbar('more'); var again = function (sel) { return function () { moreView().then(function () { var c = $(sel); if (c) c.scrollIntoView(); }); }; }; wireConnections(again('.conns')); wireGuideSettings(again('.gd-set')); });
  });
}

/* ---------- trip files: share, backup, open ---------- */
function blobToData(b) { return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.readAsDataURL(b); }); }
function dataToBlob(s) {
  var m = String(s).match(/^data:([^;,]+)?(;base64)?,(.*)$/); if (!m) return null;
  var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), a = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: m[1] || 'application/octet-stream' });
}
function packTrips(trips, withDocs) {
  var ids = []; trips.forEach(function (t) { ids = ids.concat(tripPhotos(t)); });
  var files = {};
  // a backup keeps the passport's photos too (on countries and sights)
  return (withDocs ? myPassport() : Promise.resolve(null)).then(function (me) { ids = ids.concat(passportPhotoIds(me)); }).then(function () {
    return ids.reduce(function (p, id) {
    return p.then(function () { return DB.get('photos', id).then(function (ph) { if (ph) return blobToData(ph.blob).then(function (d) { files[id] = d; }); }); });
  }, Promise.resolve()).then(function () {
    if (!withDocs) return [];
    return DB.all('docs').then(function (docs) {
      return Promise.all(docs.map(function (d) { return blobToData(d.blob).then(function (data) { var c = Object.assign({}, d); delete c.blob; c.data = data; return c; }); }));
    });
  }).then(function (docs) {
    return (withDocs ? myPassport() : Promise.resolve(null)).then(function (me) {       // a backup keeps the passport too
      var ver = Math.max.apply(null, [1].concat(trips.map(function (t) { return +t.version || 1; })));   // a life event makes it format 2
      var out = { format: trips.length === 1 && !withDocs ? FORMAT : 'wayshelf-backup', version: ver, saved: new Date().toISOString(), files: files };
      if (out.format === FORMAT) Object.assign(out, plainCopy(trips[0]), { files: files, format: FORMAT });      // never a shared book's keys
      else { out.trips = trips; out.docs = docs; out.owner = owner(); if (me) out.passport = me; }
      return new Blob([JSON.stringify(out)], { type: 'application/json' });
    });
  });
  });
}
/* a passport from a backup: the whole of it on a phone with none; on a phone with one, its stamps added to this one's
   (nothing taken away), after asking when it is someone else's. Resolves true when anything came back. */
function restorePassport(p) {
  if (!p || typeof p !== 'object') return Promise.resolve(false);
  return myPassport().then(function (me) {
    if (!me) { var c = Object.assign({}, p); return savePassport(c).then(function () { return true; }); }
    if (p.name && me.name && plain(p.name) !== plain(me.name)
      && !confirm('This backup has ' + p.name + '\'s passport, and this phone has ' + me.name + '\'s. Add ' + p.name + '\'s stamps to ' + me.name + '\'s passport?')) return false;
    var ids = (me.visits || []).map(function (v) { return v.id; });
    me.visits = (me.visits || []).concat((p.visits || []).filter(function (v) { return v && v.cc && ids.indexOf(v.id) < 0; }));
    me.hidden = (me.hidden || []).concat((p.hidden || []).filter(function (k) { return (me.hidden || []).indexOf(k) < 0; }));
    var have = {}; (me.sites || []).forEach(function (x) { have[x.id] = 1; });
    me.sites = (me.sites || []).concat((p.sites || []).filter(function (x) { return x && x.id && !have[x.id]; }));
    me.notSites = (me.notSites || []).concat((p.notSites || []).filter(function (k) { return (me.notSites || []).indexOf(k) < 0; }));
    me.stampDates = me.stampDates || {};
    Object.keys(p.stampDates || {}).forEach(function (k) { if (!me.stampDates[k]) me.stampDates[k] = p.stampDates[k]; });
    me.pics = me.pics || {};
    Object.keys(p.pics || {}).forEach(function (k) { me.pics[k] = (me.pics[k] || []).concat((p.pics[k] || []).filter(function (id) { return (me.pics[k] || []).indexOf(id) < 0; })); });
    ['places', 'tcc'].forEach(function (f) { me[f] = (me[f] || []).concat((p[f] || []).filter(function (k) { return (me[f] || []).indexOf(k) < 0; })); });   // tcc: an earlier Wayshelf's ticks
    var hasX = {}; (me.extra || []).forEach(function (x) { hasX[x.id] = 1; });
    me.extra = (me.extra || []).concat((p.extra || []).filter(function (x) { return x && x.id && x.list && !hasX[x.id]; }));
    // the traveller's own lists: a list new to this passport comes whole; one it has gains the places it lacks
    me.lists = me.lists || [];
    (p.lists || []).forEach(function (l) {
      if (!l || !l.id) return;
      var mineL = me.lists.filter(function (x) { return x.id === l.id; })[0];
      if (!mineL) { me.lists.push(l); return; }
      var hasI = {}; (mineL.items || []).forEach(function (it) { hasI[it.id] = 1; });
      mineL.items = (mineL.items || []).concat((l.items || []).filter(function (it) { return it && it.id && !hasI[it.id]; }));
    });
    ['name', 'home', 'photo'].forEach(function (k) { if (!me[k] && p[k]) me[k] = p[k]; });
    return savePassport(me).then(function () { return true; });
  });
}
function fileName(s) { return String(s || 'trip').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'trip'; }
function hand(blob, name, title) {
  var file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    return navigator.share({ files: [file], title: title }).catch(function (e) { if (e && e.name !== 'AbortError') download(); });
  }
  download(); return Promise.resolve();
  function download() {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast('Saved to your Downloads');
  }
}
/* ---------- a book as a PDF, for someone who has no Wayshelf (sent by WhatsApp, email…) ----------
   Made on the phone with no signal: each page is drawn on a canvas, A4 at 150 dots an inch, and kept as a JPEG; the PDF
   holds those pictures, one to a page. Maps, weather and voice notes stay in Wayshelf. */
var PDF_W = 1240, PDF_H = 1754;
var PRIVATE_FACT = /ref|booking|confirm|locator|pnr|ticket|voucher|code|\bpin\b|passport|policy|account|member|password/i;

function bookPdf(t, opts, progress) {
  opts = opts || {};
  var HEAD = 'Montserrat, Arial, sans-serif', BODY = '"Open Sans", Arial, sans-serif';
  var NAVY = '#0B2D4A', TURQ = '#008F9B', GOLD = '#DAA94D', TEXT = '#1f3346', MUTED = '#5A6A74', LINE = '#e1e8ed';
  var W = PDF_W, H = PDF_H, M = 104, CW = W - 2 * M, BOTTOM = H - 150;
  var c = document.createElement('canvas'); c.width = W; c.height = H;
  var g = c.getContext('2d'), pages = [], y = 0, open = false, footer = false, steps = [];
  var ev = isEvent(t) ? eventOf(t) : null, mem = ev && ev[0] === 'memoriam', legacy = ev && ev[0] === 'legacy', st = stage(t);
  var brand = (t.source && t.source.brand && t.source.brand.name) ? t.source.brand : null;
  var title = t.title || 'Untitled';

  function S(fn) { steps.push(fn); }
  function clean(s) { return String(s == null ? '' : s).replace(/\r/g, '').replace(/\*\*/g, ''); }
  function font(w, size, fam) { g.font = w + ' ' + size + 'px ' + (fam || BODY); }
  function spacing(px) { if ('letterSpacing' in g) g.letterSpacing = px + 'px'; }
  function wrap(text, maxW) {           // one line of text, broken to fit; a word too long for a line is cut
    var out = [], cur = '';
    String(text).split(' ').forEach(function (wd) {
      var next = cur ? cur + ' ' + wd : wd;
      if (!cur || g.measureText(next).width <= maxW) cur = next; else { out.push(cur); cur = wd; }
      while (cur.length > 1 && g.measureText(cur).width > maxW) {
        var k = cur.length - 1; while (k > 1 && g.measureText(cur.slice(0, k)).width > maxW) k--;
        out.push(cur.slice(0, k)); cur = cur.slice(k);
      }
    });
    if (cur) out.push(cur);
    return out;
  }
  function finish() {
    if (!open) return;
    if (footer) {
      g.fillStyle = LINE; g.fillRect(M, H - 104, CW, 2);
      font('400', 19); g.fillStyle = MUTED; g.textAlign = 'left';
      var label = wrap(title, CW - 120)[0]; g.fillText(label, M, H - 66);
      g.textAlign = 'right'; g.fillText(String(pages.length + 1), W - M, H - 66); g.textAlign = 'left';
    }
    // the canvas is copied when asked, so the next page can be drawn on it straight away
    pages.push(new Promise(function (ok, fail) { c.toBlob(function (b) { if (b) ok(b); else fail(new Error('A page could not be drawn')); }, 'image/jpeg', 0.8); }));
    open = false;
  }
  function newPage(withFooter) {
    finish();
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    y = M; open = true; footer = withFooter !== false;
  }
  function ensure(hh) { if (!open || y + hh > BOTTOM) newPage(); }
  function lines(text, o) {             // paragraphs, kept apart by an empty line, as in the book
    o = o || {};
    var size = o.size || 24, lh = o.lh || Math.round(size * 1.5), x = o.x || M, w = o.w || (W - M - x);
    font(o.weight || '400', size, o.fam); spacing(0);
    clean(text).split(/\n\s*\n/).forEach(function (para, pi) {
      var ls = [];
      para.split('\n').forEach(function (l) { l = l.replace(/[ \t]+/g, ' ').trim(); if (l) ls = ls.concat(wrap(l, w)); });
      if (!ls.length) return;
      if (pi && o.gap !== 0) y += Math.round(lh * 0.45);
      ls.forEach(function (l) {
        ensure(lh); font(o.weight || '400', size, o.fam);
        if (o.rule) { g.fillStyle = o.rule; g.fillRect(M, y, 5, lh); }
        g.fillStyle = o.color || TEXT; g.fillText(l, x, y + Math.round(lh * 0.72)); y += lh;
      });
    });
  }
  function kicker(text, color) {
    font('700', 20, HEAD); spacing(3); g.fillStyle = color || TURQ;
    g.fillText(String(text).toUpperCase(), M, y + 20); spacing(0); y += 40;
  }
  function section(kick, head) {
    S(function () {
      newPage(); kicker(kick);
      lines(head, { size: 46, lh: 56, weight: '700', fam: HEAD, color: NAVY });
      y += 14; g.fillStyle = GOLD; g.fillRect(M, y, 84, 6); y += 44;
    });
  }
  function photo(id) {
    return photoUrl(id).then(function (u) {
      if (!u) return null;
      return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = u; });
    });
  }
  function rounded(x, yy, w, hh, r) {
    g.beginPath(); g.moveTo(x + r, yy); g.arcTo(x + w, yy, x + w, yy + hh, r); g.arcTo(x + w, yy + hh, x, yy + hh, r);
    g.arcTo(x, yy + hh, x, yy, r); g.arcTo(x, yy, x + w, yy, r); g.closePath();
  }
  function cover(im, x, yy, w, hh, r) {  // fills the box, trimming the edges that do not fit
    var k = Math.max(w / im.naturalWidth, hh / im.naturalHeight), sw = w / k, sh = hh / k;
    g.save(); if (r) { rounded(x, yy, w, hh, r); g.clip(); }
    g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, x, yy, w, hh); g.restore();
  }
  function fit(im, maxH) { var k = Math.min(CW / im.naturalWidth, Math.min(maxH, BOTTOM - M - 200) / im.naturalHeight); return [Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k)]; }
  function drawPicture(im, maxH) { var s = fit(im, maxH); ensure(s[1] + 10); cover(im, M + (CW - s[0]) / 2, y, s[0], s[1], 12); y += s[1] + 28; }
  function picture(id, maxH) {          // one photo across the page, whole
    S(function () { return photo(id).then(function (im) { if (im) drawPicture(im, maxH); }); });
  }
  function grid(items, cols, cellH) {   // photos side by side, a row at a time; items are [photo id, caption]
    for (var i = 0; i < items.length; i += cols) (function (row) {
      S(function () {
        return Promise.all(row.map(function (x) { return photo(x[0]); })).then(function (ims) {
          var gap = 24, cw = (CW - gap * (cols - 1)) / cols, capH = row.some(function (x) { return x[1]; }) ? 40 : 0;
          ensure(cellH + capH + 10);
          ims.forEach(function (im, k) {
            var x = M + k * (cw + gap);
            if (im) cover(im, x, y, cw, cellH, 12); else { g.fillStyle = '#eef4f7'; rounded(x, y, cw, cellH, 12); g.fill(); }
            if (row[k][1]) { font('400', 20); g.fillStyle = MUTED; g.fillText(wrap(clean(row[k][1]), cw)[0], x, y + cellH + 30); }
          });
          y += cellH + capH + 24;
        });
      });
    })(items.slice(i, i + cols));
  }
  function item(it) {
    S(function () {
      var typeName = (TYPES.filter(function (x) { return x[0] === it.type; })[0] || [0, it.type || ''])[1];
      var facts = (it.facts || []).filter(function (f) { return !(opts.hidePrivate && f[0] && PRIVATE_FACT.test(f[0])); });
      ensure(120); y += 6;
      lines(it.title || typeName, { size: 27, lh: 38, weight: '700', fam: HEAD, color: NAVY, x: M + 30, rule: TURQ });
      var meta = [it.title ? typeName : '', it.status && it.status.length > 1 ? it.status[1] : '', it.when].filter(Boolean).join(' · ');
      if (meta) lines(meta, { size: 21, lh: 32, color: MUTED, x: M + 30, rule: TURQ });
      facts.forEach(function (f) { lines((f[0] ? f[0] + ': ' : '') + f[1], { size: 22, lh: 33, x: M + 30, rule: TURQ, gap: 0 }); });
      (it.legs || []).forEach(function (l) {
        if (l.connection) lines(l.connection, { size: 20, lh: 30, color: MUTED, x: M + 30, rule: TURQ });
        lines(((l.from && l.from.name) || '') + ' → ' + ((l.to && l.to.name) || ''), { size: 22, lh: 33, weight: '600', x: M + 30, rule: TURQ });
        var bits = [l.date ? niceDate(l.date, true) : '', l.times, l.flight, l.duration, l.cabin].filter(Boolean).join(' · ');
        if (bits) lines(bits, { size: 21, lh: 32, color: MUTED, x: M + 30, rule: TURQ });
      });
      if (it.description) lines(it.description, { size: 22, lh: 34, x: M + 30, rule: TURQ });
      y += 26;
    });
  }

  /* the cover: its photo above, the title on navy below */
  S(function () {
    return photo(coverOf(t)).then(function (im) {
      newPage(false);
      var kick = ev ? (ev[0] === 'other' ? t.event_label || 'A moment' : ev[4].kick) : st === 'memories' ? 'Memory' : st === 'planning' ? 'Holiday plan' : 'Itinerary';
      var sub = [ev && !mem ? t.person : '', t.destination].filter(Boolean).join(' · ');
      var when = [dateRange(t), nights(t)].filter(Boolean).join(' · ');
      var size = 80; font('700', size, HEAD);
      while (size > 50 && wrap(title, CW).length > 3) { size -= 8; font('700', size, HEAD); }
      var tl = wrap(title, CW), th = 46 + tl.length * Math.round(size * 1.12) + (sub ? 52 : 0) + (when ? 46 : 0) + (t.travellers ? 46 : 0);
      var band = Math.max(Math.round(H * 0.36), th + 230), top = H - band;
      g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
      if (im) cover(im, 0, 0, W, top, 0);
      g.fillStyle = GOLD; g.fillRect(0, top, W, 8);
      y = top + 90;
      font('700', 24, HEAD); spacing(4); g.fillStyle = GOLD; g.fillText(String(kick).toUpperCase(), M, y); spacing(0); y += 22;
      font('700', size, HEAD); g.fillStyle = '#fff';
      tl.forEach(function (l) { y += Math.round(size * 1.12); g.fillText(l, M, y - Math.round(size * 0.18)); });
      if (sub) { y += 52; font('600', 32); g.fillStyle = '#9FE3DE'; g.fillText(wrap(sub, CW)[0], M, y); }
      if (when) { y += 46; font('400', 28); g.fillStyle = '#fff'; g.fillText(when, M, y); }
      if (t.travellers) { y += 46; font('600', 28); g.fillStyle = GOLD; g.fillText(wrap(clean(t.travellers), CW)[0], M, y); }
      font('400', 20); g.fillStyle = 'rgba(255,255,255,.6)';
      g.fillText(brand ? 'Prepared by ' + brand.name : 'A book from Wayshelf', M, H - 70);
    });
  });

  /* the story and its highlights */
  if (t.introduction || (t.highlights || []).length) {
    section(mem ? 'Their life' : legacy ? 'My life' : ev || st === 'memories' ? 'The story' : 'Your journey', mem && t.person ? t.person : title);
    if (t.introduction) S(function () { lines(t.introduction, { size: 25, lh: 40 }); y += 20; });
    var hl = (t.highlights || []).filter(function (x) { return x.photo; }).map(function (x) { return [x.photo, x.caption]; });
    if (hl.length) { S(function () { ensure(420); kicker('Highlights'); }); grid(hl, 2, 360); }
  }
  /* day by day */
  if ((t.days || []).length) {
    section(ev ? 'The programme' : 'Day by day', ev ? 'How the day unfolds' : st === 'memories' ? 'How it went, day by day' : 'Your journey, day by day');
    t.days.forEach(function (d, i) {
      S(function () { return photo(d.photo).then(function (im) {
        font('700', 34, HEAD);
        var head = 64 + 44 * wrap(d.title || placeOf(t, d) || 'Day 1', CW).length + 50;      // the day's heading stays with its photo
        ensure(head + (im ? fit(im, 640)[1] + 10 : 140)); if (y > M + 160) y += 20;
        font('700', 21, HEAD); spacing(2);
        var label = 'DAY ' + (i + 1), bw = g.measureText(label).width + 40;
        g.fillStyle = TURQ; rounded(M, y, bw, 44, 22); g.fill(); g.fillStyle = '#fff'; g.fillText(label, M + 20, y + 30); spacing(0); y += 64;
        lines(d.title || placeOf(t, d) || 'Day ' + (i + 1), { size: 34, lh: 44, weight: '700', fam: HEAD, color: NAVY });
        var meta = [niceDate(d.date, true), d.location].filter(Boolean).join(' · ');
        if (meta) lines(meta, { size: 22, lh: 34, color: MUTED });
        y += 16;
        if (im) drawPicture(im, 640);
      }); });
      if (d.description) S(function () { lines(d.description, { size: 24, lh: 38 }); y += 18; });
      (d.items || []).forEach(item);
      S(function () { y += 18; });
    });
  }
  if ((t.whole_trip || []).length) {
    section('Whole-trip items', 'Arrangements for the whole journey');
    t.whole_trip.forEach(item);
  }
  /* the diary */
  if ((t.diary || []).length) {
    section(ev ? 'Moments' : 'Travel diary', mem ? 'Remembered by those who loved them' : ev ? 'Moments to remember' : 'In our own words');
    t.diary.slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); }).forEach(function (en) {
      S(function () {
        ensure(160);
        var meta = [niceDate(en.date, true), en.place].filter(Boolean).join(' · ') + (en.by ? (en.date || en.place ? ' · ' : '') + 'Added by ' + en.by : '');
        if (meta) lines(meta, { size: 22, lh: 34, weight: '600', color: TURQ });
        if (en.text) lines(en.text, { size: 24, lh: 38 });
        y += 14;
      });
      var ph = (en.photos || []).map(function (p) { return [p, '']; });
      if (ph.length === 1) picture(ph[0][0], 620); else if (ph.length) grid(ph, ph.length === 2 || ph.length === 4 ? 2 : 3, ph.length === 2 || ph.length === 4 ? 360 : 260);
      S(function () { y += 22; });
    });
  }
  /* all the photos */
  var gal = (t.photos || []).concat(t.myPhotos || []);
  if (gal.length && opts.photos !== false) {
    section('Photos', gal.length + (gal.length === 1 ? ' photo' : ' photos'));
    grid(gal.map(function (p) { return [p, '']; }), 2, 400);
  }
  /* the travel adviser */
  if (brand) S(function () {
    ensure(320); y += 30; g.fillStyle = LINE; g.fillRect(M, y, CW, 2); y += 40;
    kicker(t.kind === 'event' ? 'Prepared by' : 'Your travel adviser');
    lines(brand.name || 'Your adviser', { size: 34, lh: 44, weight: '700', fam: HEAD, color: NAVY });
    [brand.email, brand.telephone, brand.website].filter(Boolean).forEach(function (x) { lines(x, { size: 24, lh: 38, color: TEXT }); });
  });
  /* the back cover */
  var back = t.back || {};
  if (back.photo || back.text) S(function () {
    return photo(back.photo).then(function (im) {
      newPage(false); g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
      if (im) cover(im, 0, 0, W, H, 0);
      if (back.text) {
        font('600', 34, HEAD); var ls = wrap(clean(back.text).replace(/\s+/g, ' '), CW - 80), bh = ls.length * 48 + 90;
        g.fillStyle = 'rgba(11,45,74,.82)'; g.fillRect(0, H - bh - 120, W, bh);
        g.fillStyle = '#fff'; g.textAlign = 'center';
        ls.forEach(function (l, k) { g.fillText(l, W / 2, H - bh - 120 + 70 + k * 48); }); g.textAlign = 'left';
      }
    });
  });

  var fonts = document.fonts && document.fonts.load ? Promise.all(['700 40px Montserrat', '600 30px "Open Sans"', '400 30px "Open Sans"'].map(function (f) { return document.fonts.load(f); })).catch(function () {}) : Promise.resolve();
  return steps.reduce(function (p, fn, k) {
    return p.then(function () { if (progress) progress(k + 1, steps.length); return fn(); });
  }, fonts).then(function () {
    finish();
    return Promise.all(pages);
  }).then(function (jpegs) {
    return { blob: pdfOfPictures(jpegs, W, H, title), pages: jpegs.length };
  });
}

/* a PDF of whole-page JPEG pictures, one to an A4 page */
function pdfOfPictures(jpegs, w, hh, title) {
  var parts = [], at = 0, offs = [], n = jpegs.length;
  function put(x) { parts.push(x); at += typeof x === 'string' ? x.length : (x.size != null ? x.size : x.byteLength); }
  function begin(num) { offs[num] = at; put(num + ' 0 obj\n'); }
  function text(s) {                      // any language, as UTF-16 in hex
    var out = '<FEFF';
    for (var i = 0; i < s.length; i++) out += ('000' + s.charCodeAt(i).toString(16)).slice(-4);
    return out + '>';
  }
  var PW = '595.28', PH = '841.89';
  put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  begin(1); put('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  var kids = []; for (var i = 0; i < n; i++) kids.push((4 + 3 * i) + ' 0 R');
  begin(2); put('<< /Type /Pages /Count ' + n + ' /Kids [' + kids.join(' ') + '] >>\nendobj\n');
  begin(3); put('<< /Title ' + text(String(title || 'Wayshelf')) + ' /Producer (Wayshelf) >>\nendobj\n');
  jpegs.forEach(function (jpg, i) {
    var p = 4 + 3 * i, draw = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /P Do Q';
    begin(p); put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /P ' + (p + 2) + ' 0 R >> >> /Contents ' + (p + 1) + ' 0 R >>\nendobj\n');
    begin(p + 1); put('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream\nendobj\n');
    begin(p + 2); put('<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + hh + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.size + ' >>\nstream\n');
    put(jpg); put('\nendstream\nendobj\n');
  });
  var count = 4 + 3 * n, xref = at, table = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
  for (var k = 1; k < count; k++) table += ('000000000' + offs[k]).slice(-10) + ' 00000 n \n';
  put(table + 'trailer\n<< /Size ' + count + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

/* the sheet: choose, make it, then send it by the phone's share menu (WhatsApp, email…) or save it */
function pdfSheet(id) {
  return DB.get('trips', id).then(function (t) {
    if (!t) return;
    var s = $('#sheet'), gal = (t.photos || []).concat(t.myPhotos || []).length;
    s.innerHTML = '<div class="sheet-in"><h3>📄 Send as a PDF</h3>'
      + '<p class="small">A copy of “' + h(t.title || 'this book') + '” that anyone can open, with or without Wayshelf. Send it by WhatsApp, email or any way you like. It is made on this phone, and needs no signal. Maps and voice notes stay in Wayshelf.</p>'
      + '<label class="pick"><input type="checkbox" id="pdfPriv" checked><span><b>Leave out booking references</b><br><small>Booking and ticket numbers, PINs and the like stay off the PDF.</small></span></label>'
      + (gal ? '<label class="pick"><input type="checkbox" id="pdfPics" checked><span><b>Add the ' + gal + (gal === 1 ? ' photo' : ' photos') + ' at the end</b><br><small>The more photos, the bigger the file.</small></span></label>' : '')
      + '<div id="pdfgo"><button class="btn" id="pdfMake" style="width:100%;margin-top:14px">Make the PDF</button></div>'
      + '<button class="link" data-act="sheet-close">Close</button></div>';
    s.hidden = false;
    $('#pdfMake').onclick = function () {
      var go = $('#pdfgo'), awake = keepAwake(), o = { hidePrivate: $('#pdfPriv').checked, photos: !$('#pdfPics') || $('#pdfPics').checked };
      go.innerHTML = '<p id="pdfmsg">Drawing the pages…</p><div class="bar"><span id="pdfbar" style="width:3%"></span></div>';
      bookPdf(t, o, function (k, of) { var b = $('#pdfbar'); if (b) b.style.width = Math.max(3, Math.round(100 * k / of)) + '%'; }).then(function (r) {
        awake();
        var name = fileName(t.title || 'Wayshelf book') + '.pdf', file = new File([r.blob], name, { type: 'application/pdf' }), url = URL.createObjectURL(r.blob);
        var canFile = navigator.canShare && navigator.canShare({ files: [file] });
        go.innerHTML = '<div class="sharedone"><p><b>Your PDF is ready:</b> ' + r.pages + ' pages, ' + sizeText(r.blob.size) + '.</p>'
          + (canFile ? '<button class="btn" id="pdfShare" style="width:100%">↗ Send it… (WhatsApp, email)</button>' : '')
          + '<button class="btn' + (canFile ? ' ghost' : '') + '" id="pdfSave" style="width:100%">⤓ Save the PDF</button></div>';
        var save = function () { var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); toast('Saved to your Downloads'); };
        if ($('#pdfShare')) $('#pdfShare').onclick = function () { navigator.share({ files: [file], title: t.title || 'Wayshelf' }).catch(function (e) { if (e && e.name !== 'AbortError') save(); }); };
        $('#pdfSave').onclick = save;
      }).catch(function (e) {
        awake();
        go.innerHTML = '<p class="bad">The PDF could not be made on this phone' + (e && e.message ? ': ' + h(e.message) : '') + '.</p><p class="small">Try again without the photos at the end.</p>';
      });
    };
  });
}

function importFile() {
  return pickFiles('.wayshelf,.json,application/json,application/octet-stream', false).then(function (files) {
    if (!files.length) return;
    return files[0].text().then(function (txt) {
      var j; try { j = JSON.parse(txt); } catch (e) { toast('That file is not a Wayshelf trip'); return; }
      var trips = j.format === FORMAT ? [j] : j.format === 'wayshelf-backup' ? (j.trips || []) : null;
      if (!trips) { toast('That file is not a Wayshelf trip'); return; }
      if (tooNew(j) || trips.some(tooNew)) { needUpdate(); toast('This file needs the newest Wayshelf. Update when asked, then open it again.'); return; }
      var files2 = j.files || {};
      return addBooks(trips, Object.keys(files2), function (id) { return Promise.resolve(dataToBlob(files2[id])); }, 'file').then(function (added) {
        var p = Promise.resolve();
        (j.docs || []).forEach(function (d) { var b = dataToBlob(d.data); if (b) { var c = Object.assign({}, d, { blob: b }); delete c.data; p = p.then(function () { return DB.put('docs', c); }); } });
        if (j.owner && !owner()) try { localStorage.setItem('ws-owner', j.owner); } catch (e) {}
        return p.then(function () { return j.format === 'wayshelf-backup' ? restorePassport(j.passport) : false; }).then(function (pp) {
          toast((added.length === 1 ? '“' + (added[0].title || 'Book') + '” is on your shelf' : added.length + ' books are on your shelf') + (pp ? ', and your passport is back' : ''));
          location.hash = added.length === 1 ? '#/trip/' + added[0].id : pp && !added.length ? '#/passport' : '#/'; route();
        });
      });
    });
  });
}
/* books arriving from a file or a link: asks before replacing one already on the shelf; photos first, then the books */
function addBooks(trips, photoIds, photoFor, from) {
  return DB.all('trips').then(function (have) {
    var haveIds = have.map(function (t) { return t.id; });
    var replace = trips.filter(function (t) { return haveIds.indexOf(t.id) >= 0; });
    if (replace.length && !confirm(replace.length === 1 ? '“' + (replace[0].title || 'This book') + '” is already on your shelf. Replace it with the copy in this ' + from + '?'
      : replace.length + ' of these books are already on your shelf. Replace them with the copies in this ' + from + '?')) {
      trips = trips.filter(function (t) { return haveIds.indexOf(t.id) < 0; });
    }
    var p = Promise.resolve();
    photoIds.forEach(function (id) { p = p.then(function () { return photoFor(id).then(function (b) { if (b) return DB.put('photos', { id: id, blob: b }); }); }); });
    trips.forEach(function (t) {
      var c = Object.assign({}, t); delete c.files; delete c.trips; delete c.docs; c.format = FORMAT; c.places = c.places || {};
      if (c.source && c.source.feed) { c.source = Object.assign({}, c.source); delete c.source.feed; delete c.source.url; }   // a copy: not kept up to date for them
      p = p.then(function () { return DB.put('trips', c); });
    });
    return p.then(function () { askToKeep(); return trips; });
  });
}

/* ---------- sharing books by link (FORMAT.md, "Sharing by link"; share.php on the website) ----------
   The books and their photos are packed and locked on this phone (AES-GCM, 3 MB at a time). The key comes from a
   secret in the link's # part, which is never sent to a server, and from the PIN when the sender chose one. share.php
   only ever holds the locked pieces, under a random name, until the link runs out. */
var SHARE_PIECE = 3 * 1024 * 1024;
function b64u(bytes) { var s = ''; bytes.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(s) { var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
function randomBytes(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
function shareKey(secret, pin, salt, iter) {
  var pass = new Uint8Array(secret.length + (pin || '').length), pinBytes = new TextEncoder().encode(pin || '');
  pass = new Uint8Array(secret.length + pinBytes.length); pass.set(secret); pass.set(pinBytes, secret.length);
  return crypto.subtle.importKey('raw', pass, 'PBKDF2', false, ['deriveKey']).then(function (base) {
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  });
}
/* a package: "WSP1", the length of a header (what it holds, and where each photo or voice note is), then those files */
function packParts(head, ids) {
  var parts = [], files = {}, off = 0;
  return ids.reduce(function (p, id) {
    return p.then(function () { return DB.get('photos', id).then(function (ph) { if (!ph) return; files[id] = { type: ph.blob.type, off: off, len: ph.blob.size }; off += ph.blob.size; parts.push(ph.blob); }); });
  }, Promise.resolve()).then(function () {
    head.files = files;
    var bytes = new TextEncoder().encode(JSON.stringify(head)), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, bytes.length);
    return new Blob([new TextEncoder().encode('WSP1'), len, bytes].concat(parts));
  });
}
/* a book as others receive it: without this phone's own keys, places looked up, or adviser links */
function plainCopy(t) { var c = Object.assign({}, t); delete c.places; delete c.collab; if (c.source && c.source.feed) { c.source = Object.assign({}, c.source); delete c.source.feed; delete c.source.url; } return c; }
function packBooks(trips) {
  var ids = []; trips.forEach(function (t) { tripPhotos(t).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); });
  var ver = Math.max.apply(null, [1].concat(trips.map(function (t) { return +t.version || 1; })));
  return packParts({ format: 'wayshelf-package', version: ver, from: owner(), trips: trips.map(plainCopy) }, ids);
}
function unpackBooks(blob) {
  return blob.slice(0, 8).arrayBuffer().then(function (b) {
    if (new TextDecoder().decode(new Uint8Array(b, 0, 4)) !== 'WSP1') throw new Error('That is not a Wayshelf package');
    var n = new DataView(b).getUint32(4);
    return blob.slice(8, 8 + n).text().then(function (txt) { return { head: JSON.parse(txt), body: blob.slice(8 + n) }; });
  });
}
function api(qs, body, type) {
  return fetch('share.php?' + qs, body === undefined ? { cache: 'no-store' } : { method: 'POST', body: body, headers: { 'Content-Type': type || 'application/octet-stream' } })
    .then(function (r) { if (/a=get/.test(qs) && r.ok) return r.arrayBuffer(); return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The website answered ' + r.status); return j; }); });
}
function sendLink(trips, pin, days, progress) {
  return packBooks(trips).then(function (pkg) {
    var secret = randomBytes(16), salt = randomBytes(16), iter = pin ? 310000 : 1000, pieces = Math.max(1, Math.ceil(pkg.size / SHARE_PIECE));
    return shareKey(secret, pin, salt, iter).then(function (key) {
      return api('a=start', JSON.stringify({ chunks: pieces, size: pkg.size, days: days, salt: b64u(salt), iter: iter, pin: !!pin }), 'application/json').then(function (s) {
        var n = 0;
        function next() {
          if (n >= pieces) return api('a=finish&id=' + s.id + '&token=' + s.token, '');
          var k = n++;
          return pkg.slice(k * SHARE_PIECE, (k + 1) * SHARE_PIECE).arrayBuffer().then(function (plain) {
            var iv = randomBytes(12);
            return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plain).then(function (ct) {
              return api('a=chunk&id=' + s.id + '&n=' + k + '&token=' + s.token, new Blob([iv, ct]));
            });
          }).then(function () { if (progress) progress(k + 1, pieces); return next(); });
        }
        return next().then(function () {
          var url = location.origin + location.pathname + '#/get/' + s.id + '/' + b64u(secret);
          var mine = shares(); mine.unshift({ id: s.id, token: s.token, url: url, pin: !!pin, expires: s.expires, titles: trips.map(function (t) { return t.title || 'Untitled'; }) });
          saveShares(mine);
          return { url: url, expires: s.expires };
        });
      });
    });
  });
}
function receiveBooks(id, secretText, pin, progress) {
  return api('a=meta&id=' + id).then(function (m) {
    return shareKey(unb64u(secretText), pin, unb64u(m.salt), m.iter).then(function (key) {
      var parts = [], n = 0;
      function next() {
        if (n >= m.chunks) return Promise.resolve();
        var k = n++;
        return api('a=get&id=' + id + '&n=' + k).then(function (buf) {
          return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, key, new Uint8Array(buf, 12)).then(function (plain) { parts.push(plain); }, function () {
            var e = new Error(m.pin ? 'That PIN is not right' : 'That link is not complete'); e.pin = m.pin; throw e;
          });
        }).then(function () { if (progress) progress(k + 1, m.chunks); return next(); });
      }
      return next().then(function () { return unpackBooks(new Blob(parts)); });
    });
  }).then(function (pkg) {
    var trips = pkg.head.trips || [];
    if (tooNew(pkg.head) || trips.some(tooNew)) { needUpdate(); var up = new Error('update'); up.update = true; throw up; }
    var files = pkg.head.files || {};
    return addBooks(trips, Object.keys(files), function (fid) { var f = files[fid]; return Promise.resolve(pkg.body.slice(f.off, f.off + f.len, f.type)); }, 'link')
      .then(function (added) { return { added: added, from: pkg.head.from || '' }; });
  });
}
function shares() { try { return JSON.parse(localStorage.getItem('ws-shares') || '[]').filter(function (s) { return s.expires * 1000 > Date.now(); }); } catch (e) { return []; } }
function saveShares(s) { try { localStorage.setItem('ws-shares', JSON.stringify(s.slice(0, 50))); } catch (e) {} }
function keepAwake() {
  var lock = null;
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { lock = w; }, function () {}); } catch (e) {}
  return function () { try { if (lock) lock.release(); } catch (e) {} };
}
function sizeText(n) { return n > 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

/* ---------- shared books: made together (book.php; FORMAT.md "Shared books") ----------
   A shared book is locked with its own key, made on the owner's phone, and lives on the website as locked pieces, a
   new version each time the owner or an editor publishes. The key travels only inside invitation links (after the #),
   each locked again with its own secret and, if the inviter chose, a PIN. Roles: owner, editor (edit), contributor
   (add), viewer (view). Contributions arrive locked and wait for the owner or an editor to approve them. */
function bookApi(qs, opts) {
  opts = opts || {};
  var init = { cache: 'no-store', headers: {} };
  if (opts.token) init.headers['X-Ws-Token'] = opts.token;
  if (opts.body !== undefined) { init.method = 'POST'; init.body = opts.body; init.headers['Content-Type'] = opts.json ? 'application/json' : 'application/octet-stream'; }
  return fetch('book.php?' + qs, init).then(function (r) {
    if (opts.bytes && r.ok) return r.arrayBuffer();
    return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'The website answered ' + r.status); e.status = r.status; throw e; } return j; });
  });
}
function rawKey(b64) { return crypto.subtle.importKey('raw', unb64u(b64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
function lockBlob(blob, key, each) {
  var n = Math.max(1, Math.ceil(blob.size / SHARE_PIECE)), out = [];
  return Array.apply(null, Array(n)).reduce(function (p, _, k) {
    return p.then(function () { return blob.slice(k * SHARE_PIECE, (k + 1) * SHARE_PIECE).arrayBuffer(); }).then(function (plain) {
      var iv = randomBytes(12); return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plain).then(function (ct) { out.push(new Blob([iv, ct])); if (each) each(k + 1, n); });
    });
  }, Promise.resolve()).then(function () { return out; });
}
function unlockPieces(fetchPiece, n, key, each) {
  var parts = [];
  return Array.apply(null, Array(n)).reduce(function (p, _, k) {
    return p.then(function () { return fetchPiece(k); }).then(function (buf) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, key, new Uint8Array(buf, 12)).then(function (plain) { parts.push(plain); if (each) each(k + 1, n); });
    });
  }, Promise.resolve()).then(function () { return new Blob(parts); });
}
function canEdit(t) { return !!(t && t.collab && (t.collab.role === 'owner' || t.collab.role === 'edit')); }
function roleName(r) { return { owner: 'Owner', edit: 'Editor', add: 'Contributor', view: 'Viewer' }[r] || ''; }
function editToken(t) { return t.collab.tok.owner || t.collab.tok.edit; }

/* publish the owner's or an editor's copy as the new version everyone receives */
function publishShared(t, each) {
  var c = t.collab;
  return packBooks([t]).then(function (pkg) {
    return rawKey(c.key).then(function (key) { return lockBlob(pkg, key, each ? function (k, n) { each(k, n * 2); } : null); }).then(function (pieces) {
      var size = pieces.reduce(function (s, b) { return s + b.size; }, 0);
      return bookApi('a=pub_start&id=' + c.id, { token: editToken(t), body: JSON.stringify({ chunks: pieces.length, size: size }), json: true }).then(function () {
        return pieces.reduce(function (p, b, k) { return p.then(function () { return bookApi('a=pub_piece&id=' + c.id + '&n=' + k, { token: editToken(t), body: b }).then(function () { if (each) each(pieces.length + k + 1, pieces.length * 2); }); }); }, Promise.resolve());
      }).then(function () { return bookApi('a=pub_finish&id=' + c.id, { token: editToken(t), body: '' }); });
    });
  }).then(function (r) { c.version = r.version; c.dirty = false; return DB.put('trips', t).then(function () { return t; }); });
}
function makeShared(t, each) {
  return bookApi('a=create', { body: '{}', json: true }).then(function (r) {
    t.collab = { id: r.id, role: 'owner', key: b64u(randomBytes(32)), tok: { owner: r.owner, edit: r.edit, add: r.add }, version: 0, invites: [] };
    return publishShared(t, each);
  });
}
/* an invitation link: the book's key (and the tokens the role needs) locked with the link's own secret, and a PIN */
function makeInvite(t, role, pin) {
  var c = t.collab, secret = randomBytes(16), salt = randomBytes(16), iter = pin ? 310000 : 1000;
  var tok = role === 'edit' ? { edit: c.tok.edit, add: c.tok.add } : role === 'add' ? { add: c.tok.add } : {};
  var payload = new TextEncoder().encode(JSON.stringify({ k: c.key, role: role, tok: tok, title: t.title || '', from: owner() }));
  return shareKey(secret, pin, salt, iter).then(function (key) {
    var iv = randomBytes(12);
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, payload).then(function (ct) {
      var all = new Uint8Array(12 + ct.byteLength); all.set(iv); all.set(new Uint8Array(ct), 12);
      return bookApi('a=inv_add&id=' + c.id, { token: editToken(t), body: JSON.stringify({ blob: b64u(all), salt: b64u(salt), iter: iter, pin: !!pin }), json: true });
    });
  }).then(function (r) {
    c.invites = (c.invites || []).concat([{ iid: r.iid, role: role, pin: !!pin, at: Date.now() }]);
    return DB.put('trips', t).then(function () { return location.origin + location.pathname + '#/join/' + c.id + '/' + r.iid + '/' + b64u(secret); });
  });
}
function fetchShared(c, each) {
  return bookApi('a=meta&id=' + c.id).then(function (m) {
    return rawKey(c.key).then(function (key) {
      return unlockPieces(function (k) { return bookApi('a=get&id=' + c.id + '&v=' + m.version + '&n=' + k, { bytes: true }); }, m.chunks, key, each)
        .catch(function () { var e = new Error("This book's invitations have been reset. Ask its owner for a new one."); e.reset = true; throw e; });
    }).then(unpackBooks).then(function (pkg) { return { pkg: pkg, version: m.version }; });
  });
}
function storeShared(pkg, collab, keepLocal) {
  var t = Object.assign({}, (pkg.head.trips || [])[0]), files = pkg.head.files || {};
  if (tooNew(t)) { needUpdate(); var up = new Error('update'); up.update = true; throw up; }
  return Object.keys(files).reduce(function (p, id) {
    return p.then(function () { return DB.get('photos', id).then(function (have) { if (!have) { var f = files[id]; return DB.put('photos', { id: id, blob: pkg.body.slice(f.off, f.off + f.len, f.type) }); } }); });
  }, Promise.resolve()).then(function () {
    t.format = FORMAT; t.collab = collab; t.places = (keepLocal && keepLocal.places) || {};
    return DB.put('trips', t).then(function () { return t; });
  });
}
function joinShared(id, iid, secretText, pin, each) {
  return bookApi('a=inv_get&id=' + id + '&iid=' + iid).then(function (inv) {
    return shareKey(unb64u(secretText), pin, unb64u(inv.salt), inv.iter).then(function (key) {
      var all = unb64u(inv.blob);
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12)).catch(function () {
        var e = new Error(inv.pin ? 'That PIN is not right' : 'That invitation link is not complete'); e.pin = inv.pin; throw e;
      });
    });
  }).then(function (plain) {
    var p = JSON.parse(new TextDecoder().decode(plain)), collab = { id: id, role: p.role, key: p.k, tok: p.tok || {}, version: 0, from: p.from || '' };
    return fetchShared(collab, each).then(function (r) { collab.version = r.version; return storeShared(r.pkg, collab); });
  });
}
/* now and then, with a signal: newer versions of the shared books on this phone */
function syncShared(force) {
  if (!navigator.onLine) return Promise.resolve(0);
  return DB.all('trips').then(function (all) {
    var mine = all.filter(function (t) { return t.collab && t.collab.version > 0; }), changed = 0;
    return mine.reduce(function (p, t) {
      return p.then(function () {
        return bookApi('a=meta&id=' + t.collab.id).then(function (m) {
          if (m.version <= t.collab.version || (t.collab.dirty && !force)) return;     // an unsent change of one's own is not overwritten
          return fetchShared(t.collab).then(function (r) { var c = Object.assign({}, t.collab, { version: r.version, dirty: false }); changed++; return storeShared(r.pkg, c, t); });
        }).catch(function (e) {
          if (e && e.status === 404) { t.collab.gone = true; return DB.put('trips', t); }
          if (e && e.reset && !t.collab.reset) { t.collab.reset = true; return DB.put('trips', t); }     // its owner reset the invitations
        });
      });
    }, Promise.resolve()).then(function () { return changed; });
  });
}
/* a contribution: the words, place, date and photos someone adds, locked with the book's key, waiting for approval */
function sendContribution(t, entry, each) {
  var c = t.collab, head = { format: 'wayshelf-contribution', version: 2, book: t.id, entry: entry };
  return packParts(head, (entry.photos || []).concat(entry.voice || [])).then(function (pkg) {
    return rawKey(c.key).then(function (key) { return lockBlob(pkg, key); }).then(function (pieces) {
      var tok = c.tok.add || c.tok.edit || c.tok.owner, size = pieces.reduce(function (s, b) { return s + b.size; }, 0);
      return bookApi('a=add_start&id=' + c.id, { token: tok, body: JSON.stringify({ chunks: pieces.length, size: size }), json: true }).then(function (r) {
        return pieces.reduce(function (p, b, k) { return p.then(function () { return bookApi('a=add_piece&id=' + c.id + '&cid=' + r.cid + '&n=' + k, { token: tok, body: b }).then(function () { if (each) each(k + 1, pieces.length); }); }); }, Promise.resolve())
          .then(function () { return bookApi('a=add_finish&id=' + c.id + '&cid=' + r.cid, { token: tok, body: '' }); });
      });
    });
  });
}
function waiting(t) { return bookApi('a=inbox&id=' + t.collab.id, { token: editToken(t) }); }
function openContribution(t, item) {
  return rawKey(t.collab.key).then(function (key) {
    return unlockPieces(function (k) { return bookApi('a=in_get&id=' + t.collab.id + '&cid=' + item.cid + '&n=' + k, { token: editToken(t), bytes: true }); }, item.chunks, key);
  }).then(unpackBooks);
}

/* ---------- shared books: the screens ---------- */
function sharedBar(t) {
  var c = t.collab;
  if (!c) return '';
  if (c.gone) return '<div class="sharedbar gone"><b>No longer shared.</b> Its owner has stopped sharing this book; your copy stays on your shelf.</div>';
  if (c.reset) return '<div class="sharedbar gone"><b>Invitations reset.</b> Its owner has reset the invitations, so this copy gets no more updates. Ask them for a new one.</div>';
  var acts = canEdit(t) ? '<a class="btn small" href="#/invite/' + h(t.id) + '">＋ Invite people</a><a class="btn ghost small" href="#/review/' + h(t.id) + '">Waiting for approval <span class="count" data-waiting="' + h(t.id) + '"></span></a>'
      + (c.dirty ? '<button class="btn small gold" data-act="publish-shared" data-id="' + h(t.id) + '">Update for everyone</button>' : '')
    : c.role === 'add' ? '<a class="btn small" href="#/contribute/' + h(t.id) + '">＋ Add to this book</a>' : '';
  return '<div class="sharedbar"><span>👥 <b>Shared book</b> · you are ' + roleName(c.role).toLowerCase() + (c.from && c.role !== 'owner' ? ' · from ' + h(c.from) : '') + '</span><div class="acts">' + acts + '</div></div>';
}
function countWaiting(t) {
  var el = $('[data-waiting="' + t.id + '"]'); if (!el || !canEdit(t) || !navigator.onLine) return;
  waiting(t).then(function (list) { if (document.body.contains(el)) el.textContent = list.length ? '(' + list.length + ')' : ''; }).catch(function () {});
}
function sharedView() {
  return DB.all('trips').then(function (all) {
    var mine = all.filter(function (t) { return t.collab; }), links = shares();
    show(brandbar() + '<main><h1 class="page-title">Shared</h1><p class="page-lead">Books made together, and books you have sent.</p>'
      + inviteCard('Bring family and friends to Wayshelf, then share books with them and make books together.')
      + '<p class="group">Shared books</p>' + (mine.length ? mine.map(function (t) {
        return '<a class="tcard" href="#/trip/' + h(t.id) + '"><span class="th2">' + (coverOf(t) ? '<img data-photo="' + h(coverOf(t)) + '" alt="">' : '') + '</span><span><h3>' + h(t.title || 'Untitled') + '</h3>'
          + '<p><span class="when">' + roleName(t.collab.role) + '</span>' + (t.collab.gone ? ' · no longer shared' : t.collab.dirty ? ' · your changes are not sent yet' : '') + (canEdit(t) ? ' <span class="count" data-waiting="' + h(t.id) + '"></span>' : '') + '</p></span></a>';
      }).join('') : '<div class="welcome"><p><b>Make a book together.</b> Open any book, tap <b>Share</b>, then <b>Make it a shared book</b>. Invite family and friends to read it, add their photos and stories, or help look after it. You approve what is added.</p></div>')
      + '<p class="group">Links you have sent</p>' + (links.length ? '<div class="card">' + links.map(function (s) {
        return '<div class="sharerow"><span><b>' + h(s.titles.slice(0, 2).join(', ') + (s.titles.length > 2 ? ' and ' + (s.titles.length - 2) + ' more' : '')) + '</b><br><small>' + (s.pin ? '🔒 With a PIN · ' : '') + 'until '
          + h(new Date(s.expires * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + '</small></span><button class="link" data-act="share-copy" data-url="' + h(s.url) + '">Copy</button><button class="link danger" data-act="stop-share" data-id="' + h(s.id) + '">Stop</button></div>';
      }).join('') + '</div>' : '<p class="small">Copies you send by link appear here until their links run out.</p>')
      + '<p class="center"><button class="btn" data-act="share-books">🔗 Share books</button></p>' + credits() + '</main>', function () {
      tabbar('shared'); mine.forEach(countWaiting);
      syncShared().then(function (n) { if (n) route(); });
    });
  });
}
function inviteView(id) {
  return DB.get('trips', id).then(function (t) {
    if (!t || !canEdit(t)) { location.hash = '#/trip/' + id; return; }
    var inv = (t.collab.invites || []).slice().reverse();
    show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ ' + h(t.title || 'Book') + '</a></div></div><main class="editor"><h1>Invite people</h1>'
      + '<div class="card"><p class="group">What they can do</p>'
      + '<label class="pick"><input type="radio" name="role" value="view" checked><span><b>Read it</b><br><small>They see the book and every update. Nothing they can change.</small></span></label>'
      + '<label class="pick"><input type="radio" name="role" value="add"><span><b>Add to it</b><br><small>They can send photos and stories. You approve them before they appear.</small></span></label>'
      + '<label class="pick"><input type="radio" name="role" value="edit"><span><b>Help look after it</b><br><small>An editor can change the book, invite others and approve what is added. Choose someone you trust: a family steward.</small></span></label>'
      + '<p class="group">Who can open the invitation</p>'
      + '<label class="pick"><input type="radio" name="lock" value="none" checked><span><b>Anyone with the link</b><br><small>Simplest. Send it only to the people it is for.</small></span></label>'
      + '<label class="pick"><input type="radio" name="lock" value="pin"><span><b>Only with a PIN</b><br><small>Tell them the PIN another way, for example by phone.</small></span></label>'
      + '<label class="fld pinf" hidden><span>PIN</span><input id="sharepin" inputmode="numeric" maxlength="8" value="' + String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)) + '"></label>'
      + '<div id="invgo"><button class="btn" data-act="make-invite" data-id="' + h(t.id) + '" style="width:100%">Make the invitation link</button></div></div>'
      + (inv.length ? '<h2>Invitations</h2><div class="card">' + inv.map(function (x) {
        return '<div class="sharerow"><span><b>' + roleName(x.role === 'view' ? 'view' : x.role) + '</b>' + (x.pin ? ' · 🔒 PIN' : '') + '<br><small>' + h(new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) + '</small></span>'
          + '<button class="link danger" data-act="withdraw-invite" data-id="' + h(t.id) + '" data-iid="' + h(x.iid) + '">Withdraw</button></div>';
      }).join('') + '<p class="small">Withdrawing stops an invitation being used. People who have already joined keep their copy.</p></div>' : '')
      + (t.collab.role === 'owner' ? '<div class="card"><button class="link danger" data-act="reset-shared" data-id="' + h(t.id) + '">Reset all invitations</button><small class="help">Everyone who has joined stops receiving updates, and every invitation stops working. Invite again the people you want.</small></div>' : '')
      + '</main>', function () {
      $$('input[name="lock"]').forEach(function (r) { r.onchange = function () { $('.pinf').hidden = r.value !== 'pin' || !r.checked; }; });
    });
  });
}
function joinView(id, iid, secretText) {
  show('<main class="editor"><div class="card adding"><h1>You are invited</h1><p>Looking for the book…</p></div></main>');
  return bookApi('a=inv_get&id=' + id + '&iid=' + iid).then(function (inv) {
    show('<main class="editor"><div class="card adding"><h1>👥 You are invited to a shared book</h1><p>Someone would like to share a book with you on Wayshelf.</p>'
      + (inv.pin ? '<label class="fld"><span>The PIN they gave you</span><input id="getpin" inputmode="numeric" maxlength="8" autocomplete="off"></label>' : '')
      + '<div id="getgo"><button class="btn" data-act="join" data-id="' + h(id) + '" data-iid="' + h(iid) + '" data-s="' + h(secretText) + '" style="width:100%">Add it to my shelf</button></div>'
      + '<p class="small">It is unlocked on this phone. Nobody else, including Wayshelf, can read it.</p></div>' + installCard() + '</main>');
  }).catch(function (e) { show('<main class="editor"><div class="card adding"><h1>This invitation cannot be opened</h1><p>' + h(e.message) + '</p><a class="btn ghost" href="#/shelf">Open my shelf</a></div></main>'); });
}
function contributeView(id) {
  return DB.get('trips', id).then(function (t) {
    if (!t || !t.collab) { location.hash = '#/'; return; }
    editing = null;
    contributeView.photos = []; contributeView.voice = [];
    show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ ' + h(t.title || 'Book') + '</a></div></div><main class="editor"><h1>Add to “' + h(t.title || 'this book') + '”</h1>'
      + '<div class="card"><label class="fld"><span>Your name</span><input id="cname" value="' + h(owner()) + '" placeholder="So they know who added it"></label>'
      + '<label class="fld half"><span>When</span><input id="cdate" type="date" value="' + h(t.start || '') + '"></label><label class="fld half"><span>Where</span><input id="cplace" placeholder="Optional"></label>'
      + '<label class="fld"><span>Your memory or message</span><textarea id="ctext" rows="6" placeholder="What you remember, or what you would like to say"></textarea></label>'
      + '<div class="thumbs" id="cthumbs"></div><button class="padd" data-act="contrib-photos">＋ Add photos</button>'
      + '<div id="cvoice"></div><button class="btn ghost small" data-act="contrib-voice">🎙 Record a voice note</button></div>'
      + '<div id="cgo"><button class="btn" data-act="send-contrib" data-id="' + h(t.id) + '" style="width:100%">Send for approval</button></div>'
      + '<p class="small center">It is locked on this phone and sent to the book. ' + (canEdit(t) ? 'You can approve it straight away.' : 'Its owner sees it before it appears.') + '</p></main>');
  });
}
function drawContribThumbs() {
  var el = $('#cthumbs'); if (!el) return;
  el.innerHTML = contributeView.photos.map(function (p, k) { return '<span class="th"><img data-photo="' + h(p) + '" alt=""><button data-act="contrib-photo-del" data-k="' + k + '" aria-label="Remove">×</button></span>'; }).join('');
  fillPhotos(el);
  var v = $('#cvoice'); if (v) { v.innerHTML = voiceList(contributeView.voice, 'contrib-voice-del'); fillPhotos(v); }
}
function reviewView(id) {
  return DB.get('trips', id).then(function (t) {
    if (!t || !canEdit(t)) { location.hash = '#/trip/' + id; return; }
    show('<div class="topbar"><div class="in"><a class="pill" href="#/trip/' + h(t.id) + '">‹ ' + h(t.title || 'Book') + '</a></div></div><main class="editor"><h1>Waiting for approval</h1><div id="rlist"><p class="small">Fetching and unlocking…</p></div></main>');
    return waiting(t).then(function (list) {
      if (!list.length) { $('#rlist').innerHTML = '<div class="card"><p>Nothing is waiting. When someone adds to this book, it appears here for you to approve.</p></div>'; return; }
      $('#rlist').innerHTML = '';
      return list.reduce(function (p, item) {
        return p.then(function () { return openContribution(t, item); }).then(function (pkg) {
          var en = pkg.head.entry || {}, files = pkg.head.files || {}, url = function (fid) { var f = files[fid]; return URL.createObjectURL(pkg.body.slice(f.off, f.off + f.len, f.type)); };
          var pics = (en.photos || []).filter(function (fid) { return fid in files; }).map(function (fid) { return '<img src="' + url(fid) + '" alt="">'; }).join('');
          var voices = (en.voice || []).filter(function (fid) { return fid in files; }).map(function (fid) { return '<div class="voice"><span>🎙</span><audio controls src="' + url(fid) + '"></audio></div>'; }).join('');
          reviewView.items = reviewView.items || {}; reviewView.items[item.cid] = pkg;
          $('#rlist').insertAdjacentHTML('beforeend', '<div class="card review" id="r-' + h(item.cid) + '"><p class="meta">From <b>' + h(en.author || 'someone') + '</b>' + (en.date ? ' · ' + h(niceDate(en.date)) : '') + (en.place ? ' · ' + h(en.place) : '') + '</p>'
            + '<div class="prose">' + paras(en.text) + '</div>' + (pics ? '<div class="gallery">' + pics + '</div>' : '') + voices
            + '<div class="row-btns"><button class="btn small" data-act="approve" data-id="' + h(t.id) + '" data-cid="' + h(item.cid) + '">Approve</button><button class="btn ghost small" data-act="decline" data-id="' + h(t.id) + '" data-cid="' + h(item.cid) + '">Decline</button></div></div>');
        }, function () {
          $('#rlist').insertAdjacentHTML('beforeend', '<div class="card"><p class="bad">One contribution could not be unlocked (the book\'s invitations may have been reset since). </p><button class="btn ghost small" data-act="decline" data-id="' + h(t.id) + '" data-cid="' + h(item.cid) + '">Remove it</button></div>');
        });
      }, Promise.resolve());
    }).catch(function (e) { $('#rlist').innerHTML = '<p class="bad">' + h(e.message) + '</p>'; });
  });
}
function approveContribution(t, cid) {
  var pkg = (reviewView.items || {})[cid]; if (!pkg) return Promise.resolve();
  var en = pkg.head.entry || {}, files = pkg.head.files || {};
  return Object.keys(files).reduce(function (p, fid) { var f = files[fid]; return p.then(function () { return DB.put('photos', { id: fid, blob: pkg.body.slice(f.off, f.off + f.len, f.type) }); }); }, Promise.resolve()).then(function () {
    var has = function (id) { return id in files; };
    t.diary = (t.diary || []).concat([{ date: en.date || '', place: en.place || '', text: en.text || '', photos: (en.photos || []).filter(has), voice: (en.voice || []).filter(has), by: en.author || '', at: en.at || '' }]);
    return publishShared(t);
  }).then(function () { return bookApi('a=in_del&id=' + t.collab.id + '&cid=' + cid, { token: editToken(t), body: '' }); });
}

/* the share sheet: which books, PIN or not (the sender's choice), how long the link lasts */
function shareSheet(firstId) {
  return DB.all('trips').then(function (all) {
    var s = $('#sheet'), pin = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    var list = all.slice().sort(function (a, b) { return (a.id === firstId ? -1 : b.id === firstId ? 1 : (b.start || '').localeCompare(a.start || '')); });
    var first = all.filter(function (t) { return t.id === firstId; })[0];
    if (!hasServer()) {
      s.innerHTML = '<div class="sheet-in"><h3>Share</h3>'
        + (first ? '<button data-act="pdf" data-id="' + h(first.id) + '"><span>📄</span><span><b>Send as a PDF</b><br><small>For someone without Wayshelf, by WhatsApp or email</small></span></button>' : '')
        + '<button data-act="share-file" data-id="' + h(firstId || '') + '"><span>📦</span><span><b>Send ' + (firstId ? 'this book' : 'a book') + ' as a file</b><br><small>They open it in their Wayshelf and it goes on their shelf as their own copy</small></span></button>'
        + '<p class="small">Sharing by link, and books made together, need Wayshelf on a website with its own server; this one has none.</p>'
        + '<button class="link" data-act="sheet-close">Cancel</button></div>';
      s.hidden = false; return;
    }
    var together = !first || fromAdviser(first) ? '' : first.collab ? (canEdit(first) ? '<a class="btn" href="#/invite/' + h(first.id) + '" style="width:100%">👥 Invite people to this shared book</a>' : '')
      : '<div class="together"><b>👥 Make it together</b><p class="small">Invite family and friends to read it, add their photos and stories, or help look after it. You approve what is added.</p>'
        + '<button class="btn" data-act="make-shared" data-id="' + h(first.id) + '" style="width:100%">Make it a shared book</button></div>';
    s.innerHTML = '<div class="sheet-in"><h3>Share</h3>'
      + (first ? '<button data-act="pdf" data-id="' + h(first.id) + '"><span>📄</span><span><b>Send as a PDF</b><br><small>For someone without Wayshelf, by WhatsApp or email</small></span></button>' : '')
      + together + '<p class="group">Or send a copy</p><p class="small">Send books to family or friends. They open the link and the books go on their shelf as their own copies.</p>'
      + '<p class="group">Books</p><div class="picklist">' + list.map(function (t, i) {
        return '<label class="pick' + (i > 3 && t.id !== firstId ? ' more' : '') + '"' + (i > 3 && t.id !== firstId ? ' hidden' : '') + '><input type="checkbox" name="bk" value="' + h(t.id) + '"' + (t.id === firstId ? ' checked' : '') + '><span>' + (isEvent(t) ? eventOf(t)[3] : '📘') + ' ' + h(t.title || 'Untitled') + '</span></label>';
      }).join('') + (list.length > 4 ? '<button class="link" data-act="pick-more">Show all ' + list.length + ' books</button>' : '') + '</div>'
      + '<p class="group">Who can open it</p>'
      + '<label class="pick"><input type="radio" name="lock" value="none" checked><span><b>Anyone with the link</b><br><small>Simplest. Send it only to the people it is for.</small></span></label>'
      + '<label class="pick"><input type="radio" name="lock" value="pin"><span><b>Only with a PIN</b><br><small>They need the link and the PIN. Tell them the PIN another way, for example by phone.</small></span></label>'
      + '<label class="fld pinf" hidden><span>PIN</span><input id="sharepin" inputmode="numeric" maxlength="8" value="' + pin + '"></label>'
      + '<p class="group">The link lasts</p><select id="sharedays" class="selectbox"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option></select>'
      + '<div id="sharego"><button class="btn" data-act="share-link" style="width:100%;margin-top:14px">🔗 Make the link</button>'
      + '<button class="link" data-act="share-file" data-id="' + h(firstId || '') + '">Or send ' + (firstId ? 'this book' : 'a book') + ' as a file instead</button></div>'
      + '<button class="link" data-act="sheet-close">Cancel</button></div>';
    s.hidden = false;
    $$('input[name="lock"]', s).forEach(function (r) { r.onchange = function () { $('.pinf', s).hidden = r.value !== 'pin' || !r.checked; }; });
  });
}
function doShareLink() {
  var s = $('#sheet'), ids = $$('input[name="bk"]:checked', s).map(function (x) { return x.value; });
  var lock = ($('input[name="lock"]:checked', s) || {}).value, pin = lock === 'pin' ? ($('#sharepin').value || '').replace(/\D/g, '') : '';
  if (!ids.length) { toast('Choose at least one book'); return; }
  if (lock === 'pin' && pin.length < 4) { toast('A PIN needs 4 to 8 numbers'); return; }
  if (!navigator.onLine) { toast('Sending a link needs a signal'); return; }
  var days = +$('#sharedays').value, go = $('#sharego'), awake = keepAwake();
  go.innerHTML = '<p id="sharemsg">Locking your books on this phone…</p><div class="bar"><span id="sharebar" style="width:4%"></span></div>';
  DB.all('trips').then(function (all) {
    var trips = all.filter(function (t) { return ids.indexOf(t.id) >= 0; });
    return sendLink(trips, pin, days, function (n, of) { $('#sharemsg').textContent = 'Sending… ' + Math.round(100 * n / of) + '%'; $('#sharebar').style.width = Math.round(100 * n / of) + '%'; })
      .then(function (r) {
        awake();
        var until = new Date(r.expires * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
        var words = (trips.length === 1 ? '“' + (trips[0].title || 'A book') + '”' : trips.length + ' books') + ' on Wayshelf, for you: ';
        go.innerHTML = '<div class="sharedone"><p><b>Your link is ready.</b> It works until ' + h(until) + '.</p><input class="linkbox" readonly value="' + h(r.url) + '">'
          + (pin ? '<p class="pinnote">🔒 PIN <b>' + h(pin) + '</b>. Tell them this separately, not in the same message.</p>' : '')
          + '<button class="btn" data-act="share-send" data-url="' + h(r.url) + '" data-words="' + h(words) + '" style="width:100%">Send the link…</button>'
          + '<button class="btn ghost" data-act="share-copy" data-url="' + h(r.url) + '" style="width:100%">Copy the link</button></div>';
        go.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
  }).catch(function (e) { awake(); go.innerHTML = '<p class="bad">' + h(e.message || 'The link could not be made') + '. Check you have a signal and try again.</p><button class="btn" data-act="share-link">Try again</button>'; });
}

/* someone opened a link: their books, after the PIN if the sender chose one */
function getView(id, secretText) {
  show('<main class="editor"><div class="card adding"><h1>Books shared with you</h1><p id="getmsg">Looking for them…</p></div></main>');
  return api('a=meta&id=' + id).then(function (m) {
    var until = new Date(m.expires * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    show('<main class="editor"><div class="card adding"><h1>📚 Books shared with you</h1><p>Someone has sent you books for your Wayshelf (' + sizeText(m.size) + '). They are kept until ' + h(until) + '.</p>'
      + (m.pin ? '<label class="fld"><span>The PIN they gave you</span><input id="getpin" inputmode="numeric" maxlength="8" autocomplete="off"></label>' : '')
      + '<div id="getgo"><button class="btn" data-act="get-books" data-id="' + h(id) + '" data-s="' + h(secretText) + '" style="width:100%">Add them to my shelf</button></div>'
      + '<p class="small">They are unlocked on this phone. Nobody else, including Wayshelf, can see them.</p></div>' + installCard() + '</main>');
  }).catch(function (e) {
    show('<main class="editor"><div class="card adding"><h1>These books cannot be opened</h1><p>' + h(e.message) + '</p><a class="btn ghost" href="#/shelf">Open my shelf</a></div></main>');
  });
}
function doGetBooks(b) {
  var pinEl = $('#getpin'), pin = pinEl ? pinEl.value.replace(/\D/g, '') : '';
  if (pinEl && !pin) { toast('Type the PIN they gave you'); return; }
  var go = $('#getgo'), awake = keepAwake();
  go.innerHTML = '<p id="getmsg">Fetching and unlocking…</p><div class="bar"><span id="getbar" style="width:4%"></span></div>';
  receiveBooks(b.getAttribute('data-id'), b.getAttribute('data-s'), pin, function (n, of) { var x = $('#getbar'); if (x) x.style.width = Math.round(100 * n / of) + '%'; })
    .then(function (r) {
      awake(); history.replaceState(null, '', location.pathname + '#/shelf');           // the secret does not stay in the address
      show('<main class="editor"><div class="card adding"><h1>📚 On your shelf</h1><p>' + (r.added.length === 1 ? '“' + h(r.added[0].title || 'A book') + '” is' : r.added.length + ' books are') + ' on your shelf' + (r.from ? ', from ' + h(r.from) : '') + '.</p>'
        + '<a class="btn" href="' + (r.added.length === 1 ? '#/trip/' + h(r.added[0].id) : '#/') + '">Open ' + (r.added.length === 1 ? 'it' : 'my shelf') + '</a></div>' + installCard() + '</main>');
    }, function (e) {
      awake();
      go.innerHTML = '<p class="bad">' + h(e.update ? 'These books need the newest Wayshelf. Update when the band at the top asks, then open the link again.' : e.message || 'They could not be added') + '</p>'
        + '<button class="btn" data-act="get-books" data-id="' + h(b.getAttribute('data-id')) + '" data-s="' + h(b.getAttribute('data-s')) + '" style="width:100%">Try again</button>';
    });
}

/* ---------- holidays from a travel adviser (Tailorway), on the same website ----------
   The adviser's bookshelf for the client links to #/add?from=/<shelf>/wayshelf.json. That list and each trip sit behind
   the shelf's PIN, so the phone that entered it can read them. They are copied onto the phone, and checked for changes
   now and then while there is a signal; the traveller's own photos, diary and cover choice are kept through every update. */
function feeds() { try { return JSON.parse(localStorage.getItem('ws-feeds') || '[]'); } catch (e) { return []; } }
function saveFeeds(f) { try { localStorage.setItem('ws-feeds', JSON.stringify(f)); } catch (e) {} }
function skipFromFeed(t) {
  var f = feeds(); f.forEach(function (x) { if (x.src === t.source.feed) { x.skip = x.skip || []; if (x.skip.indexOf(t.id) < 0) x.skip.push(t.id); } }); saveFeeds(f);
}
function sameSite(u) { try { var x = new URL(u, location.href); return x.origin === location.origin ? x.href : ''; } catch (e) { return ''; } }
function getJson(url) {
  return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
    if (r.status === 403 || r.status === 401 || r.headers.get('X-Tw-Gate') || (r.headers.get('content-type') || '').indexOf('json') < 0) { var e = new Error('pin'); e.pin = true; throw e; }
    if (!r.ok) throw new Error('The website answered ' + r.status);
    return r.json();
  });
}
/* a trip's pictures, four at a time; ones already on the phone are not fetched again */
function fetchPhotos(files, base, tick) {
  var ids = Object.keys(files), next = 0, done = 0;
  function worker() {
    if (next >= ids.length) return Promise.resolve();
    var id = ids[next++];
    return DB.get('photos', id).then(function (got) {
      if (got) return;
      return fetch(new URL(files[id], base).href, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.blob() : null; })
        .then(function (b) { if (b && b.type.indexOf('image/') === 0) return DB.put('photos', { id: id, blob: b }); }).catch(function () {});
    }).then(function () { done++; if (tick && (done % 5 === 0 || done === ids.length)) tick(done, ids.length); return worker(); });
  }
  return Promise.all([worker(), worker(), worker(), worker()]);
}
function syncFeed(src, progress) {
  var url = sameSite(src); if (!url) return Promise.reject(new Error('That link is not for this website'));
  return getJson(url).then(function (shelf) {
    if (!shelf || shelf.format !== 'wayshelf-shelf') throw new Error('That is not a list of holidays');
    if (tooNew(shelf)) { needUpdate(); var up = new Error('update'); up.update = true; throw up; }
    var all = feeds(), mine = all.filter(function (x) { return x.src === url; })[0];
    if (!mine) { mine = { src: url, skip: [] }; all.push(mine); }
    mine.brand = shelf.brand || {}; mine.customer = shelf.customer || ''; mine.checked = new Date().toISOString();
    saveFeeds(all);
    if (shelf.customer && !owner()) try { localStorage.setItem('ws-owner', shelf.customer); } catch (e) {}
    var list = (shelf.trips || []).filter(function (x) { return (mine.skip || []).indexOf(x.id) < 0; }), added = 0, changed = 0, skipped = 0;
    return list.reduce(function (p, entry, n) {
      return p.then(function () {
        return DB.get('trips', entry.id).then(function (have) {
          if (have && have.source && have.source.stamp === entry.stamp) return;          // no change since last time
          if (progress) progress(n + 1, list.length, entry.title, 0, 0);
          var turl = new URL(entry.url, url).href;
          return getJson(turl).then(function (t) {
            if (tooNew(t)) { needUpdate(); skipped++; return; }        // kept as it was until Wayshelf is updated
            return fetchPhotos(t.files || {}, turl, function (done, total) { if (progress) progress(n + 1, list.length, entry.title, done, total); }).then(function () {
              var c = Object.assign({}, t); delete c.files;
              // the traveller's own photos, diary entries and places looked up are kept; the rest is the adviser's
              c.myPhotos = have ? have.myPhotos || [] : [];
              c.diary = (t.diary || []).concat(have ? (have.diary || []).filter(function (e) { return e.mine; }) : []);
              c.places = have ? have.places || {} : {};
              if (have && have.myCover) { c.myCover = have.myCover; c.cover = have.myCover; }
              c.created = have ? have.created : new Date().toISOString(); c.updated = new Date().toISOString();
              c.source = Object.assign({}, t.source || {}, { by: 'tailorway', feed: url, url: turl, stamp: entry.stamp, synced: new Date().toISOString() });
              if (have) changed++; else added++;
              return DB.put('trips', c);
            });
          });
        });
      });
    }, Promise.resolve()).then(function () { askToKeep(); return { added: added, changed: changed, skipped: skipped, total: list.length, brand: mine.brand }; });
  });
}
function addView(src) {
  show('<main class="editor"><div class="card adding"><h1>Adding your holidays</h1><p id="addmsg">Fetching them…</p><div class="bar"><span id="addbar" style="width:5%"></span></div></div></main>');
  var awake = null;                                    // keep the screen on: a sleeping phone stops the download
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { awake = w; }, function () {}); } catch (e) {}
  function sleep() { try { if (awake) awake.release(); } catch (e) {} }
  return syncFeed(src, function (n, of, title, done, total) {
    var m = $('#addmsg'), b = $('#addbar');
    if (m) m.innerHTML = 'Adding <b>' + h(title || 'a holiday') + '</b><br>' + n + ' of ' + of + (total ? ' · photo ' + done + ' of ' + total : '') + '<br><span class="small">Keep this page open. Many photos take a while; Wi-Fi is quickest.</span>';
    if (b) b.style.width = Math.round(100 * (n - 1 + (total ? done / total : 0)) / of) + '%';
  }).then(function (r) {
    sleep();
    var who = (r.brand && r.brand.name) || 'your travel adviser';
    show('<main class="editor"><div class="card adding"><h1>📚 Your holidays are on your shelf</h1><p>' + (r.total ? r.total + (r.total === 1 ? ' holiday' : ' holidays') + ' from ' + h(who) + '. When they change anything, it updates here by itself.' : 'There are no holidays to add yet.') + '</p>'
      + (r.skipped ? '<p class="small"><b>' + r.skipped + ' need the newest Wayshelf.</b> When the band at the top says a new version is ready, tap it, then add your holidays again.</p>' : '')
      + '<p>Add your own trips and memories with <b>＋</b> on your shelf.</p><a class="btn" href="#/shelf">Open my shelf</a></div>' + installCard() + '</main>');
  }, function (e) {
    sleep();
    show('<main class="editor"><div class="card adding"><h1>Your holidays could not be added</h1>'
      + (e.update ? '<p>Your holidays need the newest Wayshelf. It is fetching it now: when the band at the top says a new version is ready, tap it, then tap <b>Add to Wayshelf</b> on your holidays page again.</p>'
        : e.pin ? '<p>Open the link to your holidays that your travel adviser sent you, <b>on this phone</b>, and enter your PIN. Then tap <b>Add to Wayshelf</b> on that page again.</p>'
        : '<p>' + h(e.message || 'Something went wrong') + '. Check you have a signal and try again.</p>')
      + '<a class="btn ghost" href="#/shelf">Open my shelf</a></div></main>');
  });
}
/* now and then, with a signal, ask each adviser for changes */
function checkFeeds(force) {
  if (!navigator.onLine) return;
  var due = feeds().filter(function (f) { return force || !f.checked || Date.now() - new Date(f.checked) > 3 * 3600e3; });
  due.reduce(function (p, f) { return p.then(function () { return syncFeed(f.src).then(function (r) { if (r.added + r.changed && !location.hash.match(/^#\/edit/)) { toast((r.added + r.changed) + ' holiday' + (r.added + r.changed === 1 ? '' : 's') + ' updated from ' + ((r.brand && r.brand.name) || 'your adviser')); route(); } }, function () {}); }); }, Promise.resolve());
}

/* ---------- taps ---------- */
function addSheet() {
  var s = $('#sheet');
  s.innerHTML = '<div class="sheet-in"><h3>Add to your shelf</h3><p class="group">Travel</p>'
    + '<button data-act="new" data-kind="trip"><span>🧳</span><span><b>A trip coming up</b><br><small>Flights, hotels and plans, day by day</small></span></button>'
    + '<button data-act="new" data-kind="planning"><span>🗺️</span><span><b>A trip I am planning</b><br><small>Ideas and options, still deciding</small></span></button>'
    + '<button data-act="new" data-kind="memory"><span>📸</span><span><b>A travel memory</b><br><small>A trip you have been on: photos, the story, a diary</small></span></button>'
    + '<p class="group">Life\'s moments</p><div class="lifegrid">'
    + EVENTS.map(function (e) { return '<button data-act="new" data-kind="event:' + e[0] + '"><span>' + e[3] + '</span><span>' + h(e[2]) + '</span></button>'; }).join('') + '</div>'
    + '<button data-act="import"><span>📥</span><span><b>Open a file</b><br><small>A book sent by a friend or your travel adviser, or a backup</small></span></button>'
    + '<button class="link" data-act="sheet-close">Cancel</button></div>';
  s.hidden = false;
}
document.addEventListener('click', function (ev) {
  var b = ev.target.closest('[data-act]'); if (!b) return;
  var act = b.getAttribute('data-act'), t = editing;
  if (b.tagName === 'A' && act !== 'doc-open' && act !== 'add' && act !== 'share-books' && act !== 'invite-app') return;
  ev.preventDefault();
  var redraw = function () { if (canEdit(t)) t.collab.dirty = true; return saveTrip(t).then(route); };
  switch (act) {
    case 'add': addSheet(); break;
    case 'guides-now': downloadTours(b, { trip: b.dataset.id || '', again: !!b.dataset.again, all: !b.dataset.id }); break;
    case 'check-now': toast('Checking…'); checkFeeds(true); setTimeout(route, 2500); break;
    case 'pp-later': try { localStorage.setItem('ws-pp-later', '1'); } catch (e) {} route(); break;     // the passport stays on Trips and in More
    case 'sheet-close': $('#sheet').hidden = true; break;
    case 'invite-app': inviteSheet(); break;
    case 'new':
      $('#sheet').hidden = true;
      var nt = blankTrip(b.getAttribute('data-kind'));
      saveTrip(nt).then(function () { location.hash = '#/edit/' + nt.id; }); break;
    case 'import': $('#sheet').hidden = true; importFile(); break;
    case 'share': shareSheet(b.getAttribute('data-id')); break;
    case 'pdf': pdfSheet(b.getAttribute('data-id')); break;
    case 'share-file':
      $('#sheet').hidden = true;
      if (!b.getAttribute('data-id')) { toast('Open the book, then Share'); break; }
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) { toast('Getting the book ready…'); return packTrips([tr], false).then(function (blob) { return hand(blob, fileName(tr.title) + '.wayshelf', tr.title); }); }); break;
    case 'share-link': doShareLink(); break;
    case 'pick-more': $$('#sheet .pick.more').forEach(function (x) { x.hidden = false; }); b.remove(); break;
    case 'share-send':
      var sendUrl = b.getAttribute('data-url'), words = b.getAttribute('data-words');
      if (navigator.share) navigator.share({ title: 'Wayshelf', text: words, url: sendUrl }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(words + sendUrl).then(function () { toast('Link copied'); });
      break;
    case 'share-copy': if (navigator.clipboard) navigator.clipboard.writeText(b.getAttribute('data-url')).then(function () { toast('Link copied'); }); break;
    case 'get-books': doGetBooks(b); break;
    case 'make-shared':
      if (!navigator.onLine) { toast('Making a shared book needs a signal'); break; }
      b.disabled = true; b.textContent = 'Locking and sending the book…';
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) { var stop = keepAwake(); return makeShared(tr, function (k, n) { b.textContent = 'Sending… ' + Math.round(100 * k / n) + '%'; }).then(function () { stop(); $('#sheet').hidden = true; location.hash = '#/invite/' + tr.id; }, function (e) { stop(); throw e; }); })
        .catch(function (e) { b.disabled = false; b.textContent = 'Make it a shared book'; toast(e.message || 'It could not be shared'); });
      break;
    case 'make-invite':
      var role = ($('input[name="role"]:checked') || {}).value || 'view', lk = ($('input[name="lock"]:checked') || {}).value, ipin = lk === 'pin' ? ($('#sharepin').value || '').replace(/\D/g, '') : '';
      if (lk === 'pin' && ipin.length < 4) { toast('A PIN needs 4 to 8 numbers'); break; }
      $('#invgo').innerHTML = '<p>Making the invitation…</p>';
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) {
        return makeInvite(tr, role, ipin).then(function (url) {
          var words = 'Join “' + (tr.title || 'our book') + '” on Wayshelf: ';
          $('#invgo').innerHTML = '<div class="sharedone"><p><b>Your invitation is ready.</b> It lets them ' + (role === 'edit' ? 'help look after the book' : role === 'add' ? 'add to the book' : 'read the book') + '.</p><input class="linkbox" readonly value="' + h(url) + '">'
            + (ipin ? '<p class="pinnote">🔒 PIN <b>' + h(ipin) + '</b>. Tell them this separately, not in the same message.</p>' : '')
            + '<button class="btn" data-act="share-send" data-url="' + h(url) + '" data-words="' + h(words) + '" style="width:100%">Send the invitation…</button>'
            + '<button class="btn ghost" data-act="share-copy" data-url="' + h(url) + '" style="width:100%">Copy the link</button><a class="link" href="#/invite/' + h(tr.id) + '" onclick="setTimeout(route,0)">Invite someone else</a></div>';
        });
      }).catch(function (e) { $('#invgo').innerHTML = '<p class="bad">' + h(e.message) + '</p>'; });
      break;
    case 'withdraw-invite':
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) {
        var iid = b.getAttribute('data-iid');
        return bookApi('a=inv_del&id=' + tr.collab.id + '&iid=' + iid, { token: editToken(tr), body: '' }).then(function () {
          tr.collab.invites = (tr.collab.invites || []).filter(function (x) { return x.iid !== iid; }); return DB.put('trips', tr);
        });
      }).then(function () { toast('Invitation withdrawn'); route(); }, function (e) { toast(e.message); }); break;
    case 'reset-shared':
      if (!confirm('Reset all invitations? Everyone who has joined stops receiving updates, and every invitation stops working. You can then invite people again.')) break;
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) {
        return bookApi('a=rotate&id=' + tr.collab.id, { token: tr.collab.tok.owner, body: '' }).then(function (r) {
          tr.collab.tok.edit = r.edit; tr.collab.tok.add = r.add; tr.collab.key = b64u(randomBytes(32)); tr.collab.invites = [];
          return publishShared(tr);                      // the new key: old invitations and old copies can no longer read the book
        });
      }).then(function () { toast('All invitations reset'); route(); }, function (e) { toast(e.message); }); break;
    case 'publish-shared':
      b.disabled = true; b.textContent = 'Sending…';
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) { return publishShared(tr); }).then(function () { toast('Everyone now has your changes'); route(); }, function (e) { b.disabled = false; b.textContent = 'Update for everyone'; toast(e.message); }); break;
    case 'join':
      var jpinEl = $('#getpin'), jpin = jpinEl ? jpinEl.value.replace(/\D/g, '') : '';
      if (jpinEl && !jpin) { toast('Type the PIN they gave you'); break; }
      var jgo = $('#getgo'), jstop = keepAwake();
      jgo.innerHTML = '<p>Fetching and unlocking…</p><div class="bar"><span id="getbar" style="width:4%"></span></div>';
      joinShared(b.getAttribute('data-id'), b.getAttribute('data-iid'), b.getAttribute('data-s'), jpin, function (k, n) { var x = $('#getbar'); if (x) x.style.width = Math.round(100 * k / n) + '%'; })
        .then(function (tr) { jstop(); history.replaceState(null, '', location.pathname + '#/trip/' + tr.id); toast('“' + (tr.title || 'The book') + '” is on your shelf'); route(); },
          function (e) { jstop(); jgo.innerHTML = '<p class="bad">' + h(e.update ? 'This book needs the newest Wayshelf. Update when the band at the top asks, then open the invitation again.' : e.message) + '</p><button class="btn" data-act="join" data-id="' + h(b.getAttribute('data-id')) + '" data-iid="' + h(b.getAttribute('data-iid')) + '" data-s="' + h(b.getAttribute('data-s')) + '" style="width:100%">Try again</button>'; });
      break;
    case 'contrib-photos': pickPhotos(true).then(function (ids) { contributeView.photos = (contributeView.photos || []).concat(ids); drawContribThumbs(); }); break;
    case 'contrib-photo-del': contributeView.photos.splice(+b.getAttribute('data-k'), 1); drawContribThumbs(); break;
    case 'send-contrib':
      var cname = $('#cname').value.trim(), ctext = $('#ctext').value.trim();
      if (!ctext && !(contributeView.photos || []).length && !(contributeView.voice || []).length) { toast('Add a few words, a photo or a voice note'); break; }
      if (!navigator.onLine) { toast('Sending needs a signal'); break; }
      if (cname && !owner()) try { localStorage.setItem('ws-owner', cname); } catch (e) {}
      var cgo = $('#cgo'), cstop = keepAwake();
      cgo.innerHTML = '<p>Locking and sending…</p><div class="bar"><span id="cbar" style="width:4%"></span></div>';
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) {
        var entry = { author: cname, date: $('#cdate').value, place: $('#cplace').value.trim(), text: ctext, photos: contributeView.photos.slice(), voice: (contributeView.voice || []).slice(), at: new Date().toISOString() };
        return sendContribution(tr, entry, function (k, n) { var x = $('#cbar'); if (x) x.style.width = Math.round(100 * k / n) + '%'; }).then(function () {
          cstop(); cgo.innerHTML = '<div class="card note"><p><b>Sent.</b> ' + (canEdit(tr) ? 'Approve it under Waiting for approval.' : 'It appears in the book once it is approved.') + '</p></div><a class="btn ghost" href="#/trip/' + h(tr.id) + '">Back to the book</a>';
        });
      }).catch(function (e) { cstop(); cgo.innerHTML = '<p class="bad">' + h(e.message) + '</p><button class="btn" data-act="send-contrib" data-id="' + h(b.getAttribute('data-id')) + '">Try again</button>'; });
      break;
    case 'approve':
    case 'decline':
      var rid = b.getAttribute('data-cid'), card = $('#r-' + rid);
      b.disabled = true;
      DB.get('trips', b.getAttribute('data-id')).then(function (tr) {
        return act === 'approve' ? approveContribution(tr, rid) : bookApi('a=in_del&id=' + tr.collab.id + '&cid=' + rid, { token: editToken(tr), body: '' });
      }).then(function () { if (card) card.innerHTML = '<p class="small">' + (act === 'approve' ? '✓ Added to the book, and everyone has it.' : 'Declined and removed.') + '</p>'; else route(); }, function (e) { b.disabled = false; toast(e.message); });
      break;
    case 'share-books': shareSheet(null); break;
    case 'stop-share':
      if (!confirm('Stop sharing? The link stops working for everyone. Books already added to someone\'s shelf stay there.')) break;
      var sid = b.getAttribute('data-id'), rec = shares().filter(function (x) { return x.id === sid; })[0];
      api('a=delete&id=' + sid + '&token=' + (rec ? rec.token : ''), '').catch(function () {}).then(function () { saveShares(shares().filter(function (x) { return x.id !== sid; })); toast('No longer shared'); route(); });
      break;
    case 'backup':
      DB.all('trips').then(function (all) { toast('Making your backup…'); return packTrips(all, true).then(function (blob) { return hand(blob, 'Wayshelf-backup-' + today() + '.wayshelf', 'Wayshelf backup'); }); }); break;
    case 'photo-set':
      pickPhotos(false).then(function (ids) { if (ids[0]) { setPath(t, b.getAttribute('data-path'), ids[0]); redraw(); } }); break;
    case 'photo-clear': setPath(t, b.getAttribute('data-path'), ''); redraw(); break;
    case 'gal-add': var gk = fromAdviser(t) ? 'myPhotos' : 'photos';         // on an adviser's trip, the traveller's own photos are kept apart
      pickPhotos(true).then(function (ids) { if (ids.length) { t[gk] = (t[gk] || []).concat(ids); redraw(); } }); break;
    case 'gal-del': t[fromAdviser(t) ? 'myPhotos' : 'photos'].splice(+b.getAttribute('data-k'), 1); redraw(); break;
    case 'gal-cover': t.cover = t[fromAdviser(t) ? 'myPhotos' : 'photos'][+b.getAttribute('data-k')]; if (fromAdviser(t)) t.myCover = t.cover; toast('That is the cover now'); redraw(); break;
    case 'make-days':
      if (!validDate(t.start) || !validDate(t.end) || t.end < t.start) { toast('Add the first and last day first'); break; }
      t.days = [];
      for (var d = t.start, n = 0; d <= t.end && n < 120; d = addDays(d, 1), n++) t.days.push({ date: d, title: '', location: t.destination || '', description: '', photo: '', items: [] });
      redraw(); break;
    case 'day-add':
      var last = (t.days || [])[t.days.length - 1];
      t.days = t.days || [];
      t.days.push({ date: last && validDate(last.date) ? addDays(last.date, 1) : (t.start || ''), title: '', location: last ? last.location : t.destination || '', description: '', photo: '', items: [] });
      saveTrip(t).then(function () { location.hash = '#/edit/' + t.id + '/day/' + (t.days.length - 1); }); break;
    case 'day-del':
      if (!confirm('Remove this day and its bookings?')) break;
      t.days.splice(+b.getAttribute('data-i'), 1); saveTrip(t).then(function () { location.hash = '#/edit/' + t.id; }); break;
    case 'item-add': var di = +view.getAttribute('data-day'); t.days[di].items = t.days[di].items || []; t.days[di].items.push({ type: 'flight', title: '', when: '', facts: [], description: '' }); redraw(); break;
    case 'item-del': if (confirm('Remove this booking?')) { t.days[+view.getAttribute('data-day')].items.splice(+b.getAttribute('data-i'), 1); redraw(); } break;
    case 'item-up':
      var its = t.days[+view.getAttribute('data-day')].items, k = +b.getAttribute('data-i');
      if (k > 0) { its.splice(k - 1, 0, its.splice(k, 1)[0]); redraw(); } break;
    case 'diary-add': t.diary = t.diary || []; t.diary.push({ date: t.start || '', place: '', text: '', photos: [], mine: fromAdviser(t) || undefined }); redraw(); break;
    case 'diary-del': if (confirm('Remove this diary entry?')) { t.diary.splice(+b.getAttribute('data-i'), 1); redraw(); } break;
    case 'diary-photos': pickPhotos(true).then(function (ids) { var en = t.diary[+b.getAttribute('data-i')]; en.photos = (en.photos || []).concat(ids); redraw(); }); break;
    case 'diary-photo-del': t.diary[+b.getAttribute('data-i')].photos.splice(+b.getAttribute('data-k'), 1); redraw(); break;
    case 'diary-voice':
      recordVoice().then(function (id) { if (!id) return; var en = t.diary[+b.getAttribute('data-i')]; en.voice = (en.voice || []).concat(id); redraw(); }, function (e) { toast(e.message); }); break;
    case 'diary-voice-del': t.diary[+b.getAttribute('data-i')].voice.splice(+b.getAttribute('data-k'), 1); redraw(); break;
    case 'contrib-voice':
      recordVoice().then(function (id) { if (!id) return; contributeView.voice = (contributeView.voice || []).concat(id); drawContribThumbs(); }, function (e) { toast(e.message); }); break;
    case 'contrib-voice-del': contributeView.voice.splice(+b.getAttribute('data-k'), 1); drawContribThumbs(); break;
    case 'trip-del':
      if (!confirm('Delete “' + (t.title || 'this book') + '” from this phone? This cannot be undone.')) break;
      var gone = tripPhotos(t);
      if (fromAdviser(t)) skipFromFeed(t);           // so the next check for changes does not bring it back
      if (t.collab && t.collab.role === 'owner' && !t.collab.gone && confirm('Also stop sharing it? Everyone who has joined keeps their copy but gets no more updates. Cancel to keep it shared.')) {
        bookApi('a=delete&id=' + t.collab.id, { token: t.collab.tok.owner, body: '' }).catch(function () {});
      }
      DB.del('trips', t.id).then(function () { return Promise.all(gone.map(function (id) { return DB.del('photos', id); })); }).then(function () { editing = null; location.hash = isEvent(t) ? '#/occasions' : '#/trips'; toast('Deleted'); }); break;
    case 'doc-add':
      var kind = $('[data-f="_dkind"]').value, who = $('[data-f="_dwho"]').value.trim(), exp = $('[data-f="_dexp"]').value;
      pickFiles('image/*,application/pdf', false).then(function (fs) {
        if (!fs.length) return; var f = fs[0];
        var blobP = f.type.indexOf('image/') === 0 ? shrink(f, 2200) : Promise.resolve(f);
        return blobP.then(function (blob) { return DB.put('docs', { id: uid('d'), kind: kind, who: who, expires: exp, name: f.name, type: blob.type || f.type, blob: blob, added: new Date().toISOString() }); }).then(function () { askToKeep(); toast('Added'); route(); });
      }); break;
    case 'doc-open':
      DB.get('docs', b.getAttribute('data-id')).then(function (d) { if (d) window.open(URL.createObjectURL(d.blob), '_blank'); }); break;
    case 'doc-del':
      if (confirm('Remove this document from this phone?')) DB.del('docs', b.getAttribute('data-id')).then(route); break;
    case 'big': window.open(b.src, '_blank'); break;
    case 'install': if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; route(); }); } break;
    case 'install-x': try { localStorage.setItem('ws-noinstall', '1'); } catch (e) {} $('#install').remove(); break;
  }
});
function onField(ev) {
  var el = ev.target, path = el.getAttribute && el.getAttribute('data-f'); if (!path) return;
  if (path === '_owner') { try { localStorage.setItem('ws-owner', el.value.trim()); } catch (e) {} return; }
  if (path.charAt(0) === '_' && path !== '_kind') return;
  if (!editing) return;
  if (path === '_kind') {
    if (/^event:/.test(el.value)) { editing.yearly = null; makeEvent(editing, el.value.slice(6)); }
    else { editing.kind = el.value === 'memory' ? 'memory' : 'trip'; editing.planning = el.value === 'planning'; delete editing.event; editing.version = 1; }
    flushSave(); saveTrip(editing).then(route); return;
  }
  setPath(editing, path, el.type === 'checkbox' ? el.checked : el.getAttribute('data-kind') === 'facts' ? parseFacts(el.value) : el.value);
  if (path === 'start' && validDate(el.value) && !validDate(editing.end)) { editing.end = el.value; var endEl = $('[data-f="end"]'); if (endEl) endEl.value = el.value; }
  if (/(^|\.)location$|^destination$/.test(path)) delete (editing.places || {})[el.value];
  queueSave();
}
document.addEventListener('input', onField);
document.addEventListener('change', function (ev) { if (ev.target.tagName === 'SELECT' || ev.target.type === 'date' || ev.target.type === 'checkbox') onField(ev); });

/* ---------- install on the phone ---------- */
var deferredInstall = null;
window.addEventListener('beforeinstallprompt', function (ev) { ev.preventDefault(); deferredInstall = ev; var c = $('#install'); if (c) { c.querySelector('.inst-btn').hidden = false; c.querySelector('.inst-how').hidden = true; } });
function standalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone; }
function installCard() {
  var no = false; try { no = localStorage.getItem('ws-noinstall'); } catch (e) {}
  if (standalone() || no) return '';
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return '<div class="install" id="install"><button class="x" data-act="install-x" aria-label="Not now">×</button><h3>📲 Put Wayshelf on your home screen</h3><p>It opens like an app and works with no signal.</p>'
    + '<button class="btn inst-btn" data-act="install"' + (deferredInstall ? '' : ' hidden') + '>Install Wayshelf</button>'
    + '<p class="inst-how small"' + (deferredInstall ? ' hidden' : '') + '>' + (ios ? 'In Safari, tap the Share button, then <b>Add to Home Screen</b>.' : 'In Chrome, tap the menu <b>⋮</b>, then <b>Install app</b> or <b>Add to Home screen</b>.') + '</p></div>';
}
function wireInstall() {}

/* ---------- routes ---------- */
function route() {
  $('#sheet').hidden = true; hush();
  var add = (location.hash || '').match(/^#\/add\?from=([^&]+)/);
  if (add) { var src = decodeURIComponent(add[1]); history.replaceState(null, '', location.pathname + '#/'); return addView(src); }
  var p = (location.hash || '#/').slice(1).split('/').filter(Boolean);
  tabbar(null);                                      // each page with the tabs shows them again
  if (p[0] === 'get' && /^[a-f0-9]{32}$/.test(p[1] || '') && p[2]) return getView(p[1], p[2]);
  if (p[0] === 'join' && /^[a-f0-9]{32}$/.test(p[1] || '') && /^[a-f0-9]{32}$/.test(p[2] || '') && p[3]) return joinView(p[1], p[2], p[3]);
  if (p[0] === 'invite') return inviteView(p[1]);
  if (p[0] === 'list' && p[1]) return listGetView(p[1]);
  if (p[0] === 'contribute') return contributeView(p[1]);
  if (p[0] === 'review') return reviewView(p[1]);
  if (p[0] === 'guide' && p[1]) return guideView(p[1]);
  var go = !p.length ? shelfView() : p[0] === 'trip' ? bookView(p[1], p[2] === 'today') : p[0] === 'edit' ? editView(p[1], p[2] === 'day' ? p[3] : null)
    : p[0] === 'docs' ? docsView() : p[0] === 'more' ? moreView() : p[0] === 'help' ? helpView(p[1]) : p[0] === 'trips' ? tripsView() : p[0] === 'memories' ? memoriesView()
      : p[0] === 'maps' ? mapsView(p[1]) : p[0] === 'passport' ? (p[1] === 'countries' ? passportCountriesView() : p[1] === 'sites' ? passportSitesView() : p[1] === 'places' || p[1] === 'club' ? passportPlacesView() : passportView()) : p[0] === 'occasions' ? occasionsView() : p[0] === 'shared' ? sharedView() : shelfView();
  return Promise.resolve(go).catch(function (e) { show('<main class="editor"><div class="card"><p>Something went wrong: ' + h(e && e.message) + '</p><a class="btn" href="#/">Back to Home</a></div></main>'); });
}
window.addEventListener('hashchange', function () { var was = editing; if (was && saveTimer) flushSave(); route(); });
window.addEventListener('pagehide', function () { if (editing && saveTimer) flushSave(); });

/* ---------- offline helper, and a band when there is no signal or a new version ---------- */
function band(msg, cls, act) {
  var b = $('#band'); b.className = 'band ' + (cls || ''); b.innerHTML = msg; b.hidden = !msg;
  b.onclick = act || null;
}
function signal() { band(navigator.onLine ? '' : 'No signal: everything on your shelf still works', 'off'); }
window.addEventListener('online', signal); window.addEventListener('offline', signal);
if ('serviceWorker' in navigator) {
  // the version in the address: the website's CDN keeps plain addresses for days, so each version is a new address
  navigator.serviceWorker.register('sw.js?v=' + BUILD).then(function (reg) {
    // a new version takes over by itself as soon as nobody is in the middle of something (an easily missed band is not enough)
    var busy = function () { return !!saveTimer || /^#\/(edit|contribute|invite|review|join|get|add|list|guide)/.test(location.hash) || !$('#sheet').hidden; };
    var take = function (w) {
      if (!busy()) { w.postMessage('skip'); return; }
      band('A new version of Wayshelf is ready. <u>Tap to update</u>', 'new', function () { w.postMessage('skip'); });
      var wait = setInterval(function () { if (!busy()) { clearInterval(wait); w.postMessage('skip'); } }, 5000);
    };
    if (reg.waiting && navigator.serviceWorker.controller) take(reg.waiting);     // fetched earlier, never put to use
    reg.addEventListener('updatefound', function () {
      var w = reg.installing; if (!w) return;
      w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) take(w); });
    });
    // the newest version's number, from the website's front page (which its CDN never keeps, and the offline copy lets
    // through when asked "fresh"); a different number is put in as the new version, at its own address
    var look = function () {
      if (BUILD.indexOf('__') === 0) return;
      fetch('index.html?fresh=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        var m = /app\.js\?v=([\w.-]+)/.exec(t);
        if (m && m[1] !== BUILD && m[1].indexOf('__') !== 0) navigator.serviceWorker.register('sw.js?v=' + m[1]).catch(function () {});
        else reg.update().catch(function () {});
      }).catch(function () {});
    };
    look();
    var checked = Date.now();       // an app left open for days still looks for a new version when it comes back to the screen
    document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - checked > 3600e3) { checked = Date.now(); look(); } });
  }).catch(function () {});
  var reloaded = false, hadController = !!navigator.serviceWorker.controller;   // the very first visit is not an update
  navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloaded || !hadController) return; reloaded = true; if (editing && saveTimer) flushSave(); location.reload(); });
}
signal();
// opened from its icon (no page asked for), Wayshelf opens on Home while a trip is under way (everything for it is there),
// and otherwise on the traveller's passport, once they have one. A link to something (#/add…, #/trip/…, #/) opens that.
if (!location.hash || location.hash === '#') {
  Promise.all([myPassport(), DB.all('trips').catch(function () { return []; })]).then(function (r) {
    var p = r[0], away = r[1].some(function (t) { return stage(t) === 'away'; });
    if (p && !away && (!location.hash || location.hash === '#')) history.replaceState(null, '', location.pathname + location.search + '#/passport');
    route(); refreshAvatar();
  });
} else { route(); myPassport().then(refreshAvatar); }            // the traveller's own picture in the corner, once the passport is read
setTimeout(checkFeeds, 1500);
setTimeout(function () { syncGuides(); }, 6000);
setTimeout(checkServer, 1500);                                   // is this copy hosted with its server? (news, flights, sharing)              // the guides for trips under way or within a week, on Wi-Fi
setTimeout(function () { syncShared().then(function (n) { if (n && !/^#\/(edit|contribute|invite|review|join|get)/.test(location.hash)) { toast(n === 1 ? 'A shared book has been updated' : n + ' shared books have been updated'); route(); } }); }, 2500);
window.addEventListener('online', function () { checkFeeds(); });

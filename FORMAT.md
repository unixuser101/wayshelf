# The Wayshelf trip file (.wayshelf)

## Changing the format

Other software can write these files too. Tailorway, a planning tool for travel advisers, does: it sends its clients'
holidays to Wayshelf. So a change to what a trip holds is written here first: the field, what it means, and what an older
Wayshelf does with it. Unknown fields are kept, so adding one never breaks an older phone. A change an older Wayshelf would
get wrong (a new kind of book, a field renamed, its meaning changed) raises `FORMAT_VERSION` in `app/app.js`, and the books
that need it carry that version; a phone with an older Wayshelf then fetches the newest one, and keeps its copy until then.

Wayshelf now understands version **2**.

| Version | What it added |
| --- | --- |
| 1 | Trips and memories (an adviser's too) |
| 2 | Life's moments: `kind: "event"` (written by Wayshelf only, see below) |

## Sharing by link

**Share** in a book (or **More › Share books**) sends one or more books to someone by link. On the sender's phone:

1. The books are packed: `WSP1`, a 4-byte big-endian length, a JSON header
   `{"format": "wayshelf-package", "version": <highest book version>, "from": "<owner's name>", "trips": [...],
   "files": {"<photo id>": {"type", "off", "len"}}}`, then the photos one after another (`off` counts from the end of
   the header). Travel documents are never included.
2. A key is made with PBKDF2-SHA-256 from a random 16-byte secret (plus the PIN, when the sender chose one) and a random
   salt: 310,000 rounds with a PIN, 1,000 without. The package is locked 3 MB at a time with AES-GCM, each piece with
   its own random 12-byte IV in front.
3. The pieces go to `share.php` (next to the app): `start` (sizes, salt, rounds, PIN or not, days), `chunk` × n,
   `finish`. It answers with a random id and a token only the sender keeps (to **Stop sharing**).
4. The link is `<app>/#/get/<id>/<secret>`: the secret is after `#`, so browsers never send it to any server.

Opening the link fetches the pieces, asks for the PIN if there is one, unlocks and unpacks them on the phone, and adds
the books (asking before replacing one already there; an adviser's trip arrives as a copy that is not kept up to date).
`share.php` never sees a title, a photo or the key. It keeps the pieces in `../_wayshelf_shares` (not served) for 7, 30
or 90 days, at most 400 MB a share, 30 shares a day from one address and 8 GB in all.

## Shared books (made together)

A book family and friends build together. The owner's phone makes a random 32-byte **book key**; `book.php` (next to
the app) creates the book and returns three tokens: **owner**, **edit** and **add** (sent in the `X-Ws-Token` header).

- **Versions**: the owner or an editor publishes the book as a package (as for a link) locked with the book key, 3 MB
  at a time (`pub_start`, `pub_piece`, `pub_finish`); each publish is the next version. Members' phones check
  `meta` now and then and fetch a newer version; a phone with its own unsent changes is not overwritten.
- **Invitations**: `{k: book key, role: view|add|edit, tok: tokens for the role, title, from}`, locked with AES-GCM
  under a key made (PBKDF2) from the invitation's own random secret and, if the inviter chose, a PIN, kept by
  `book.php` as `inv_add` and fetched with `inv_get`. Link: `<app>/#/join/<book id>/<invitation id>/<secret>`.
  Withdrawing deletes it; **Reset all invitations** (owner) replaces the edit and add tokens, deletes every invitation,
  and republishes under a new book key, so old copies can no longer read new versions.
- **Contributions**: a package `{format: "wayshelf-contribution", version: 2, book, entry: {author, date, place, text,
  photos, voice, at}}` locked with the book key, sent with the add token (`add_start`, `add_piece`, `add_finish`). The
  owner or an editor lists (`inbox`), unlocks (`in_get`), approves (added to `diary` with `by: author`, then a new
  version) or declines (`in_del`).
- On the phone the book carries `collab: {id, role, key, tok, version, dirty, invites, from}`: never in a copy sent by
  link or file (`plainCopy`), but kept in a backup so membership survives a restore.
- `book.php` never sees a key, title, word, photo or voice. Limits: 500 MB a book, 100 MB a contribution, 300 waiting,
  20 new books a day from one address, 20 GB in all; a book nobody opens for three years is removed.

**Voice notes**: diary entries (and contributions) may have `voice: [ids]`, recorded on the phone (audio/webm or
audio/mp4) and kept like photos (`files` in packages). An older Wayshelf ignores them.

## Life's moments (format 2)

A book about a life event rather than a journey. Everything a trip has works the same (title, `start`, `end`, `when`,
`destination` as where it happened, `travellers` as who was there, `introduction` as the story, `cover`, `photos`,
`diary` as moments, `days` as the programme, `back`), plus:

```json
{ "version": 2, "kind": "event", "event": "wedding", "event_label": "", "person": "Emma and James", "yearly": true }
```

- **event**: `birth`, `milestone`, `graduation` (Births & growing up); `engagement`, `wedding`, `anniversary`
  (Weddings & relationships); `birthday`, `special`, `other` (Celebrations & occasions); `heritage`, `legacy` (Family
  stories & heritage; `legacy` is one's own life story, written while alive); `memoriam` (Forever Remembered, last and
  quieter). The categories are the shelves. An unknown event is shown as `other`.
- **event_label**: for `other`, the owner's own name for the kind ("Retirements"); books with the same label share a shelf.
- **person**: who it is about (the baby, the couple, who is remembered).
- **yearly**: show it coming round each year (birthdays, anniversaries; for `memoriam` the anniversary of `end`,
  the day they died; for the rest, of `start`).
- For `memoriam`, `start` is the day they were born and `end` the day they died.

One trip, or a whole backup, as a single JSON file. Wayshelf writes one when a traveller taps **Share** (one trip) or
**Save a backup** (everything). An adviser's software can write the same file, so a client
opens it in Wayshelf and the trip sits on their shelf like one of their own.

## One trip

```json
{
  "format": "wayshelf-trip",
  "version": 1,
  "id": "t1a2b3c4d5e6f7a8b",
  "kind": "trip",
  "planning": false,
  "title": "Costa Rica in March",
  "destination": "Costa Rica",
  "start": "2027-03-02",
  "end": "2027-03-16",
  "when": "",
  "travellers": "James and Emma",
  "introduction": "Plain text; a blank line starts a new paragraph.",
  "cover": "p0123456789abcdef",
  "photos": ["p…"],
  "highlights": [{ "photo": "p…", "caption": "Arenal at sunrise" }],
  "days": [
    {
      "date": "2027-03-02",
      "title": "Arrival in San José",
      "location": "San José, Costa Rica",
      "description": "Plain text.",
      "photo": "p…",
      "items": [
        {
          "type": "flight",
          "title": "BA2156 Gatwick to San José",
          "when": "Departs 10:40",
          "facts": [["Booking reference", "ABC123"], ["", "A line with no label"]],
          "description": "Plain text.",
          "link": "https://…",
          "link_text": "Manage booking",
          "photo": "p…"
        }
      ]
    }
  ],
  "whole_trip": [ { "type": "car hire", "title": "…" } ],
  "diary": [{ "date": "2027-03-04", "place": "Tortuguero", "text": "Plain text.", "photos": ["p…"] }],
  "back": { "text": "Pura vida!", "photo": "p…" },
  "source": { "by": "tailorway", "reference": "ST-2027-0001",
              "brand": { "name": "Sample Travel", "email": "…", "telephone": "…", "website": "…" } },
  "created": "2026-11-27T20:00:00.000Z",
  "updated": "2026-11-27T20:00:00.000Z",
  "files": { "p0123456789abcdef": "data:image/jpeg;base64,…" }
}
```

- **kind**: `trip` or `memory`. A trip moves itself to Memories once its last day has passed; `planning: true` keeps it
  on Being planned.
- **Dates** are `YYYY-MM-DD`. A memory may have only `when` ("Summer 2019") instead.
- **Photos** are ids into `files`, where each is a JPEG (or PNG) as a data URL, about 1600 pixels on the longer side.
- **type** is one of `flight`, `hotel`, `excursion`, `transfer`, `car hire`, `rail`, `coach`, `cruise`, `ferry`,
  `restaurant`, `other`; the types (`accommodation`, `tour / experience`, `private driver`, `dmc package`)
  are understood too.
- **id** stays the same when the same trip is sent again: Wayshelf offers to replace the copy on the phone, so an adviser
  can send an updated itinerary.
- **source.brand** marks a trip from an adviser: the book shows the adviser's name and a way to contact them.
- **Flight legs**: a flight item may carry `legs`, airport to airport, in order:
  `[{"date": "2028-03-04", "from": {"name": "Seville (SVQ)", "code": "SVQ", "lat": 37.418, "lon": -5.8931},
  "to": {"name": "Madrid (MAD)", "code": "MAD", "lat": 40.4934, "lon": -3.5722}, "flight": "Sample Air SA100",
  "times": "09:00 – 10:00", "duration": "1h", "cabin": "Economy", "connection": ""}]`. `date` is the leg's departure
  day (a flight's later legs can leave days after the item's own day); `code`, `lat` and `lon` are there when the
  airport is known by its code. Wayshelf shows the legs on the flight
  and draws them on the map airport to airport, which is the surest part of a route. Older Wayshelfs ignore `legs`.
- Unknown fields are kept, so later versions can add more without breaking older phones.

## A backup

```json
{ "format": "wayshelf-backup", "version": 1, "saved": "…", "owner": "James and Emma",
  "trips": [ { "…": "one trip as above, without files" } ],
  "docs": [ { "id": "d…", "kind": "passport", "who": "James", "expires": "2031-05-01", "name": "passport.jpg",
              "type": "image/jpeg", "data": "data:image/jpeg;base64,…" } ],
  "files": { "p…": "data:image/jpeg;base64,…" },
  "passport": { "id": "me", "name": "Sam Harper", "home": "GB", "photo": "data:image/jpeg;base64,…",
                "visits": [ { "id": "a1b2c3d4e5f60718", "cc": "PE", "date": "2015-03", "note": "Honeymoon" } ],
                "hidden": [ "tw-st-2027-0001|US" ],
                "sites": [ { "id": "whs-64", "date": "2024-05-06", "note": "" }, { "id": "w7-machu", "date": "", "note": "" } ],
                "notSites": [ "whs-790" ], "extra": [ { "id": "x-…", "list": "3star", "n": "…", "date": "", "note": "" } ],
                "lists": [ { "id": "u-…", "name": "Cornish pubs", "icon": "🍺", "line": "", "items": [ { "id": "u-…", "n": "…" } ] } ], "pics": { "cc-GT": [ "p0123456789abcdef" ], "whs-64": [ "p…" ] },
                "created": "…", "updated": "…" } }
```

`docs.kind` is `passport`, `visa`, `insurance`, `ticket` or `other` (a scan of a real passport, not the traveller's passport below).

**passport** is the phone owner's traveller's passport (one per person per app; stamps and badges):
`home` and each visit's `cc` are ISO 3166 codes (`XK` for Kosovo); a visit's `date` is `YYYY-MM-DD`, `YYYY-MM`, `YYYY`
or empty ("been there"). `visits` are the stamps the traveller added by hand; the stamps from trips are worked out from
the trips themselves and not stored, except `hidden`: `<trip id>|<CC>` for a trip's stamp the traveller took out.
`sites` are the sights the traveller has seen, by their own rules: `whs-<UNESCO number>` for a World Heritage site
(`app/heritage.json`, built from Wikidata by `tools/build_heritage.py`; numbers never change) and
`w7-…` for the New Seven Wonders, and `c-<list>-<slug>` for a place in one of the passport's collections
(`app/collections.json`, built by `tools/build_collections.py`; slugs never change); `extra` are the
traveller's own additions to a collection, `{ "id": "x-…", "list": "<list>", "n": "<name>", "date": "", "note": "" }`
(an older Wayshelf keeps the ticks but not the additions when it merges a backup into a passport it has); `lists` are
the traveller's own lists, each with its own badge, `{ "id": "u-…", "name": "…", "icon": "🍺", "line": "…", "items":
[ { "id": "u-…", "n": "…" } ], "created": "…", "from": "<who sent it, for a list shared with them>" }`, their places
ticked in `sites` by their ids like any other (an older Wayshelf keeps a whole passport's lists but not a merged one's).
A list is sent to family and friends as a link, `<Wayshelf>#/list/<d>`, the list itself in `d`: `j` or `z` (deflate-raw)
then URL-safe base64 of `{ "v": 1, "id": "u-…", "n": name, "i": icon, "l": line, "f": who sent it, "it": [ place names ] }`
(never ticks or photos); the receiver's copy keeps the list's id, so a list sent again gains the places it lacks, by name.
An older Wayshelf opens such a link on its shelf. `notSites` are the trips' suggestions they answered "not this time". `pics` are the
traveller's photos on a country (`cc-<CC>`), a sight (its id) or a badge (`badge-globe`, `badge-century`,
`badge-region-<region>`, `badge-whs`, `badge-w7`; a country's World Heritage badge uses the country's own `cc-<CC>`):
photo ids, kept in `files` like a book's photos. An older Wayshelf keeps a badge's photos in its backups without showing
them. A badge's card to share is made on the phone from these and is never stored.
`places` are the places on the Wayshelf World List the traveller ticked: `p-<slug>` for a place counted on its own
(`app/places.json`, built by `tools/build_places.py`, which has the rules; slugs never change) and
`p-<cc>` for a country or territory (ISO 3166, lower case); those a country or a trip gives are worked out, not stored.
`tcc` are ticks from an earlier Wayshelf, which counted on another list: they are moved to `places` when the passport is
opened, and one with no place on the World List stays in `tcc`, kept but not counted (an older Wayshelf ignores `places`). A
backup restored on a phone with no passport brings it back whole; on a phone with one, its visits and hidden stamps are
added (after asking, when the names differ). Older Wayshelfs ignore `passport`.

## From a travel adviser: holidays kept up to date

An adviser's software may publish a client's holidays as files on the same website as Wayshelf (behind a PIN, if it likes):

- `wayshelf.json`: the list, `{"format": "wayshelf-shelf", "version": 1, "brand": {…}, "customer": "…", "built": "…",
  "trips": [{"id": "tw-<book>", "url": "trips/<book>/trip.json", "title": "…", "stamp": "…"}]}`.
- `trips/<book>/trip.json`: one trip. Its `files` values are **addresses of the pictures relative to trip.json**
  (`images/ab12.jpg`), not data URLs; Wayshelf fetches each once (an id stays the same for the same picture). Items may
  carry `status` (`["booked", "Confirmed"]`). A proposal has `planning: true`. `source.by` is `"tailorway"`: that is
  how Wayshelf knows a trip from an adviser, whichever software wrote it.
- Each day may carry `geo: {n, lat, lon, tz}`: where the day ends. Wayshelf uses it as given, and works out the rest from
  the whole trip: its countries, "Place, Country" days settling plain names, the days either side, and nothing rather
  than a far-away namesake.

A link to `<Wayshelf>#/add?from=/<folder>/wayshelf.json`, on the same website, adds them, so the phone's PIN cookie lets
Wayshelf read them. Wayshelf remembers the list and checks it every few hours with a signal; a trip whose `stamp` changed is
fetched again. The traveller's own `diary`, `photos` and chosen cover (`myCover`) are kept through every update; the rest of
a trip from an adviser is theirs to change, not the traveller's.

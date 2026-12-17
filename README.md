# Wayshelf

**Turn life's journeys into a personal library.**

Every holiday and every celebration becomes a book on your shelf: the trips you plan and remember, and life's moments, from
births and weddings to birthdays, graduations and those you hold dear. Open a book and it is all there, even with no signal.

Wayshelf runs on Android, as an app or from the browser, and on iPhone from the browser. There is no account and no password: your books stay on your phone.

<p align="center">
  <img src="docs/img/screen-memories.jpg" width="24%" align="top" alt="A shelf of travel memories, nine books with painted covers">
  <img src="docs/img/screen-book.jpg" width="24%" align="top" alt="A memory opened: Menorca and Malta, with its cover, dates and story">
  <img src="docs/img/screen-diary.jpg" width="24%" align="top" alt="The book's travel diary, with photos of prehistoric Menorca">
  <img src="docs/img/screen-photos.jpg" width="24%" align="top" alt="The book's photos: ancient stones, a turquoise cove and a rock arch">
</p>
<p align="center"><sub>Holiday memories on their shelf, and one of the books open.</sub></p>

<p align="center">
  <img src="docs/img/screen-passport.jpg" width="19%" alt="The cover of a traveller's passport, with its badges">
  <img src="docs/img/screen-world.jpg" width="19%" alt="The passport's world map, with the countries visited coloured in">
  <img src="docs/img/screen-badges.jpg" width="19%" alt="Badges, and the titles on the way to World 100">
  <img src="docs/img/screen-life.jpg" width="19%" alt="Life's moments on their own shelves">
  <img src="docs/img/screen-map.jpg" width="19%" alt="The route of a trip on the map">
</p>
<p align="center"><sub>A traveller's passport, its world map and badges, life's moments, and a trip on the map, with made-up people and trips. Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.</sub></p>

**On an Android phone:** [download the app and see how to install it](docs/ANDROID.md). It opens the copy of Wayshelf that Ageless
Explorers runs. It is an early version, and not in the Google Play store yet.

Everything else here is the **source code**, to read, run or host yourself. All of it comes with no warranty or support.

**[Android app](docs/ANDROID.md)** · **[User guide](docs/GUIDE.md)** · **[Privacy](docs/PRIVACY.md)** · **[Run it](#run-it)** · **[File format](FORMAT.md)** · **[Licence](#licence)**

## What it does

### Trips

- **Day by day**: flights, hotels, transfers and plans for every day, with booking references and links.
- **While you are away**: where you are and where you go next, with the local time and the weather at both.
- **What's next and local news**: the next thing on your itinerary and tonight's hotel, and a tap for the weather to watch,
  the UK's travel advice and the news (storms, strikes, airports) where you are.
- **Your guide**: at UNESCO World Heritage sites on your trips, Jasper or Celeste shows you round, stop by stop in walking
  order, read aloud and ready with no signal. Free from Wikipedia; written in the guide's own words, with questions
  answered, with your own Claude, Gemini or ChatGPT key. With Gemini: **talk to your guide** out loud, and tours recorded
  in a natural English voice for no signal. **What am I looking at?** points the camera and your guide tells you.
- **Flights on the day**: a Live status link for every flight, and with your own free FlightAware key (More, Connections)
  its gate, delays and baggage belt right in What's next.
- **Here and now**: the local time, weather and money of the place you are in, with a currency converter.
- **Maps**: each journey as it went, flights airport to airport, then ferries, trains and roads.
- **Travel documents**: photos of passports, visas and insurance in one place, with the date each runs out.

### Memories and life's moments

- **Memories**: the trips you have been on, with the story, your photos and a travel diary. Rough dates are fine: "Summer
  2019" will do.
- **Life's moments**: births, weddings, birthdays, graduations, family stories, and a quiet shelf, *Forever Remembered*, for
  those we have lost. Anniversaries come round on your shelf each year.

### A traveller's passport

- **Stamps** for every country your trips take you to, and a tick for the ones from before.
- **Your world**: a map with every country you have been to coloured in.
- **Badges** in bronze, silver and gold for regions, World Heritage sites, the New Seven Wonders and more.
- **World 100**: your places counted on the Wayshelf World List, 360 countries, territories, islands and regions, with a title
  at every step from Wanderer to World Legend.
- **Collections**: all 1,268 World Heritage sites, great waterfalls, national parks, or a list of your own.

### Together

- **Share books** by link. They are locked on your phone first, and can need a PIN.
- **Send a book as a PDF** to someone without Wayshelf, by WhatsApp, email or any way you like. It is made on the phone.
- **Make books together**: family and friends add photos, stories and voice notes, and you approve what is added.
- **From a travel adviser**: holidays an adviser sends arrive as books, and stay up to date. [`FORMAT.md`](FORMAT.md) says how
  any adviser's software can do it.

## Run it

You need Python 3.10 or later, and nothing else, to try it on a computer:

```
python build.py
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Then open <http://127.0.0.1:8000/wayshelf/>.

To use it on phones, put the two folders in `dist/` on a website with HTTPS (installing, and working with no signal, need
it). Sharing by link, books made together, the local news and live flight status also need PHP 8 (with curl) on that website. Everything else works without it.

**If you host it for other people:**

- `share.php`, `book.php` and `news.php` keep their files in `_wayshelf_shares`, `_wayshelf_books` and `_wayshelf_news`, beside the `wayshelf` folder. They
  write an `.htaccess` there so Apache never serves them. **On any other web server, block those two folders yourself.**
  For nginx: `location ~ ^/_wayshelf_ { deny all; }`
- The licence asks you to offer your users the source code of the version they are using. Put its address in `SOURCE_URL`
  in `app/app.js`, and a link appears at the foot of the app.
- Put your own contact and privacy policy in `tools/build_help.py`. `docs/PRIVACY.md` says what the app sends and keeps, to
  help you write yours.

## What is here

- `app/`: the whole app, plain HTML, CSS and JavaScript with no framework. `app.js` holds everything it does.
- `help/`: the help pages inside the app. `tools/`: builds the help, the guide and the passport's lists.
- `android/`: the Android app, which opens a hosted Wayshelf full screen, and how to build one for yours.
- `docs/`: the user guide, the Android instructions and the privacy notes. The guide is made from `help/` by `tools/build_guide.py`.
- `FORMAT.md`: the `.wayshelf` file, sharing, and how an adviser's software can send trips to Wayshelf.
- `tests/`: they need `pip install playwright pillow` and Google Chrome. The two sharing tests also need PHP, named in
  `WAYSHELF_PHP`. Run each on its own, for example `python tests/e2e_test.py`.

A `.wayshelf` file holds someone's trips, photos and perhaps passport scans. Never attach a real one to an issue.

## Licence

Copyright © 2026 Ageless Explorers

Wayshelf is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License,
version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See `LICENSE`.

**The Wayshelf name and symbol, and the holiday photos and covers in `docs/img/`, are not covered by that licence**: all
rights in them are reserved. If you publish a changed
version, give it a name and icons of its own. `BRAND.md` says what you may do without asking.

Other people's work in it is listed in `THIRD-PARTY.md`.

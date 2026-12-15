# Wayshelf

Your life's library, on your phone. Every holiday and every celebration is a book on a shelf: the trips you are planning,
the one you are on, and the ones you remember, beside births, weddings, birthdays and the people you miss.

- **Trips and memories**: day by day plans, bookings, a travel diary, photos, voice notes, maps, local time and weather.
- **A traveller's passport**: a stamp for every country, badges, World Heritage sites and the Wayshelf World List.
- **Sharing**: books sent by link, or made together with family and friends, locked on the phone before they leave it.
- **No account**: trips, photos and documents stay on the phone. It works with no signal.

This is the **source code**. It is not a hosted service, and it comes with no warranty or support.

## Run it

You need Python 3.10 or later, and nothing else, to try it on a computer:

```
python build.py
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Then open <http://127.0.0.1:8000/wayshelf/>.

To use it on phones, put the two folders in `dist/` on a website with HTTPS (installing, and working with no signal, need
it). Sharing by link and books made together also need PHP 8 on that website. Everything else works without it.

**If you host it for other people:**

- `share.php` and `book.php` keep their files in `_wayshelf_shares` and `_wayshelf_books`, beside the `wayshelf` folder. They
  write an `.htaccess` there so Apache never serves them. **On any other web server, block those two folders yourself.**
  For nginx: `location ~ ^/_wayshelf_ { deny all; }`
- The licence asks you to offer your users the source code of the version they are using. Put its address in `SOURCE_URL`
  in `app/app.js`, and a link appears at the foot of the app.
- Put your own contact and privacy policy in `tools/build_help.py`.

## What is here

- `app/`: the whole app, plain HTML, CSS and JavaScript with no framework. `app.js` holds everything it does.
- `help/`: the help pages inside the app. `tools/`: builds the help and the passport's lists.
- `FORMAT.md`: the `.wayshelf` file, sharing, and how an adviser's software can send trips to Wayshelf.
- `tests/`: they need `pip install playwright pillow` and Google Chrome. The two sharing tests also need PHP, named in
  `WAYSHELF_PHP`. Run each on its own, for example `python tests/e2e_test.py`.

A `.wayshelf` file holds someone's trips, photos and perhaps passport scans. Never attach a real one to an issue.

## Licence

Copyright © 2026 Ageless Explorers

Wayshelf is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License,
version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See `LICENSE`.

**The Wayshelf name and symbol are not covered by that licence**: all rights in them are reserved. If you publish a changed
version, give it a name and icons of its own. `BRAND.md` says what you may do without asking.

Other people's work in it is listed in `THIRD-PARTY.md`.

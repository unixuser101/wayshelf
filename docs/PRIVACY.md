# What Wayshelf keeps and sends

What you add to Wayshelf stays on your phone. There are no accounts, no tracking and no advertising.

This page describes how this source code behaves. It is not the privacy policy of any website that runs it: whoever hosts a
Wayshelf is responsible for their own.

## What stays on the phone

Everything you put into Wayshelf: trips, life's moments, bookings, photos, diary entries, documents, your name, and your
traveller's passport. It is kept in the browser's own storage for the app. Deleting a book, or removing Wayshelf and its data
from the phone, deletes it.

The World Heritage List, the Wayshelf World List and the world map come with the app, so looking at them sends nothing.

## The services it asks

The phone contacts these directly. Like any website, they see its internet address when it does.

| Service | What for | What is sent |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com) | Weather, time zones and finding places | Place names from your trips, and map positions |
| [OpenStreetMap](https://www.openstreetmap.org) | Map pictures | The parts of the map you look at |
| Photon and Nominatim (OpenStreetMap searches) | Places Open-Meteo does not know | The place's name |
| [ExchangeRate-API](https://www.exchangerate-api.com) | The day's exchange rates | The currency only |
| [GOV.UK](https://www.gov.uk/foreign-travel-advice) | Travel advice, when you tap *Local news* | The country's name |
| [Wikipedia](https://en.wikipedia.org) and [Wikidata](https://www.wikidata.org) | Your guide's free tours | The site's UNESCO number, name and position |

**Your location** is used only if you tap *Show the local time, weather and money where you are* and the phone gives its
permission. While it is on, your position goes to Nominatim, to name the place, and to Open-Meteo, for its weather and time
zone, about every half hour while you use the app.

**Your guide** at World Heritage sites: to make a site's free tour, the phone asks Wikidata for the site's Wikipedia
article (by its UNESCO number), and Wikipedia and Wikimedia for the article, the places around the site and their
pictures. Only the site and its position are sent. With a key for Claude, Gemini or ChatGPT linked in Connections, the phone
sends that service the site's name and the Wikipedia text, and any question you ask, with your key, straight from the
phone; nothing goes through the website. The tours are kept on the phone.

Recorded voices: with Gemini (or ChatGPT) chosen to read the tours, the phone sends each part of a tour's text to that
service to be spoken, and keeps the sound on the phone. **Talk to your guide** (Gemini) sends what the microphone hears to
Google while the conversation is open, with the tour's text and, if location is on, roughly where you are; it stops when
you tap End. **What am I looking at?** sends the photo you take (made small on the phone first), with the site or place
and roughly where you are, to the AI you chose. Photos are kept only if you tap Keep this photo, and only on the phone.

**Local news** asks only when you tap it. The phone sends the place's position to Open-Meteo for the weather to watch, and the
country's name to GOV.UK. For the news, it sends the names of the place and its country to the website's `news.php`, which asks
Google News and keeps the headlines for half an hour, so the website sees those names but nothing about who asked.

**Connections** (More, Connections) are optional services you link with your own account and key, such as FlightAware for
live flight status. The key is kept on your phone only. To look a flight up, the phone sends the flight number, its day and
your key to the website's `flight.php`, which asks FlightAware with your key and keeps nothing, not even the key. FlightAware
counts the lookup against your own account.

## Sharing

- **By link**: books are locked on the phone before they leave it. The website keeps the locked copy for 7, 30 or 90 days, or
  until you tap **Stop sharing**. The key is in the part of the link after `#`, which browsers never send to a website, and it
  also needs the PIN if you chose one.
- **Books made together**: the website keeps the book locked with a key made on its owner's phone. The key travels only inside
  invitation links. The book stays until its owner stops sharing or deletes it, or nobody opens it for three years.
- **Your own lists**: the whole list is written into the link, after the `#`. Nothing is kept on the website.
- **Files and backups**: Wayshelf makes a file on the phone and hands it to the place you choose. A backup includes your
  documents and passport and is **not locked**, so keep it somewhere safe. Shared books never include documents.

To prevent misuse, the website keeps a daily count of new shares for each internet address, as a scrambled code in place of the
address. Its host may also keep ordinary server logs.

How the locking works is in [`FORMAT.md`](../FORMAT.md).

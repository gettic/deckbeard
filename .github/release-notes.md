One quick fix.

**Cardmarket:** the links to Cardmarket could end at "Sorry, you have been blocked". They now only have the card's number, and open the card.

**Updating from 0.1.2:** only your server needs this update. The PC program has nothing new, but it does offer you the new version, so the numbers stay the same. All your cards stay.

**For who wants to know it exactly:** the links come from Scryfall's card data, with `referrer` and `utm` parts at the end that say the visitor came from Scryfall. One of our users was blocked with those parts, and not without them, so Deckbeard leaves them out. Cards without a number at Cardmarket get a search for their name.

**PC program (Windows):** download `Deckbeard-@VERSION@-setup.exe` below. When there is a new version it tells you, and you click to get it.

> This program isn't signed, so Windows or your antivirus may warn you about it. Don't trust it? No problem, just keep using the web version.

It is built on GitHub from the public code, so everyone can see how it was made.

**Server (Docker, for Unraid and others):** `ghcr.io/gettic/deckbeard:@VERSION@` runs on port 21993. [How to install it](https://github.com/gettic/deckbeard/wiki/Install-on-Unraid)

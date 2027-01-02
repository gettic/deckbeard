Two quick fixes.

**An empty page:** with certain browser add-ons, such as in Firefox, Deckbeard only showed the background. It now opens, whatever an add-on puts in the page. And the page is never empty any more: while it waits for your server it says so, and when it can't open it tells you why, with a button to try again.

**Links in the PC program:** **Cardmarket** did nothing when you clicked it, and neither did other links that open a new window. They open in your browser again. If your browser can't be opened, you see the address and can copy it.

**Updating from 0.1.1:** nothing else changes, and all your cards stay. For both fixes you need to update your server and the PC program.

**For who wants to know it exactly:** `phone.js` read the rules of every style sheet, and stopped at one from an add-on that the browser doesn't let a page read. `app.js` then stopped too. In the PC program, Tauri's opener plugin put its own click handler in the page. It caught links with `target="_blank"`, and then wasn't allowed to open them, because your server's page may not use anything of the program. That handler is now off, and our own code opens them.

**PC program (Windows):** download `Deckbeard-@VERSION@-setup.exe` below. When there is a new version it tells you, and you click to get it.

> This program isn't signed, so Windows or your antivirus may warn you about it. Don't trust it? No problem, just keep using the web version.

It is built on GitHub from the public code, so everyone can see how it was made.

**Server (Docker, for Unraid and others):** `ghcr.io/gettic/deckbeard:@VERSION@` runs on port 21993. [How to install it](https://github.com/gettic/deckbeard/wiki/Install-on-Unraid)

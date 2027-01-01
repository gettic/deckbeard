Deckbeard uses two folders on your server. You choose both when you install it.

**This starts in version 0.1.0.** The versions before that don't save any cards, so the folders are almost empty.

## Your collection (`/data`)

Everything that is yours: your cards, your decks later on, the logins, and a backup from each day.

This is the folder to take good care of. It stays small, because it's only text.

**Which folder is best?**

- A folder on a fast drive (SSD) is best, if you have one.
- A normal Unraid share is fine too. If the disk is asleep, saving a card takes a few seconds the first time.
- Don't use a folder that is on another computer.

## Settings (`/config`)

Things Deckbeard needs to be fast. Put it on your fast drive. On Unraid, that is normally `appdata`.

| What | Why it's there |
|---|---|
| The list of all Magic cards | So a card shows up while you type its name |
| Pictures of cards you have looked at | So they don't have to be downloaded again |
| Extra copies of your collection | In case something happens to the other folder |
| Logs | To find out what went wrong, if something does |

**It never uses more than 5 GB.** Deckbeard keeps to that by itself. When it gets full, it removes the card pictures you haven't looked at for the longest time. They come back when you need them.

## What if the settings folder is deleted?

You lose none of your cards. Everyone has to log in again, and Deckbeard downloads the card list and the pictures again. The extra copies of your collection in that folder are gone, but your real collection is in the other folder.

## The program itself

Deckbeard itself is in Unraid's own Docker space, not in these folders. It takes up less than 100 MB.

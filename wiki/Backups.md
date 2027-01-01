Deckbeard makes a copy of your collection every day that something changed. You don't have to do anything.

- The last 14 copies are in your collection folder, under `backups`.
- The last 7 are also in the settings folder, in case something happens to the first one.

Both folders are on your own server. If the server itself breaks, they are gone too. From version 0.3.0 you can also keep a copy on Google Drive or MEGA. Until then, copy the collection folder to another place now and then.

## Put a backup back

1. On Unraid, go to the **Docker** page, click Deckbeard's icon, and choose **Console**.
2. Type `deckbeard backups` and press Enter. You see all days there is a good copy of.
3. Type `deckbeard use-backup` with the day behind it, such as `deckbeard use-backup 2027-01-15`.

Everyone's cards go back to how they were that day, and everyone has to log in again. The passwords are also the ones from that day. The collection you had is kept next to it, with a name that starts with `before-backup`.

## "Deckbeard stopped to keep your cards safe"

You see this when the collection is damaged, or when its folder is empty or gone. Deckbeard never starts an empty collection by itself, because that could look like all your cards are lost.

- **The folder is empty or gone:** check that the disk is on, and that the right folder is filled in at **Your collection** in Deckbeard's settings on Unraid. Then restart Deckbeard.
- **The collection is damaged:** put the newest backup back. Type `deckbeard use-backup` in the console.
- **You emptied it yourself, and want to begin again:** type `deckbeard start-fresh` in the console.

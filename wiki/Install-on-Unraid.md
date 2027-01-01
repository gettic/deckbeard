It only takes a few minutes, and you don't need to type any commands.

1. Open your Unraid page, go to **Docker**, and click **Add Container** at the bottom.
2. Fill in two boxes:
   - **Name:** `Deckbeard`
   - **Repository:** `ghcr.io/gettic/deckbeard:latest`
3. Click **Add another Path, Port, Variable, Label or Device**, and fill in:
   - **Config Type:** Port
   - **Name:** `Web page`
   - **Container Port:** `21993`
   - **Host Port:** `21993` (or another free number, if something else already uses 21993)

   Click **Add**.
4. Click **Add another Path, Port, Variable, Label or Device** again. This is where your collection is kept:
   - **Config Type:** Path
   - **Name:** `Your collection`
   - **Container Path:** `/data`
   - **Host Path:** `/mnt/user/appdata/deckbeard/data`, or a folder on any other drive you like

   Click **Add**.
5. Do the same once more for Deckbeard's own settings:
   - **Config Type:** Path
   - **Name:** `Settings`
   - **Container Path:** `/config`
   - **Host Path:** `/mnt/user/appdata/deckbeard/config`

   Click **Add**.
6. Click **Apply**, wait until it's finished, and click **Done**.
7. Open `http://YOUR-SERVER:21993` in your browser, with your server's own address in place of `YOUR-SERVER`. You should see the wizard.

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/website.png" width="640" alt="The Deckbeard website with the wizard on the left">

This version doesn't save anything yet, so both folders stay empty for now. They are there from the start, so you don't have to change anything later.

## If you want the wizard as the icon

Switch on **Advanced View** at the top right of the same page before step 6, and fill in:

- **Icon URL:** `https://raw.githubusercontent.com/gettic/deckbeard/main/desktop/src-tauri/icons/icon.png`
- **WebUI:** `http://[IP]:[PORT:21993]/`

The WebUI line lets you open Deckbeard by clicking its icon.

## Updating

On the **Docker** page, click **Check for Updates**. If there is a new version, click **apply update** next to Deckbeard.

## Something unclear?

[Tell us where you got stuck](https://github.com/gettic/deckbeard/issues/new/choose), so we can make it easier.

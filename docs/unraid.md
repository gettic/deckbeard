# Put Deckbeard on your Unraid server

It takes about two minutes, and you don't need to type any commands.

1. Open your Unraid page, go to **Docker**, and click **Add Container** at the bottom.
2. Fill in two boxes:
   - **Name:** `Deckbeard`
   - **Repository:** `ghcr.io/gettic/deckbeard:latest`
3. Click **Add another Path, Port, Variable, Label or Device**, and fill in:
   - **Config Type:** Port
   - **Name:** `Web page`
   - **Container Port:** `8080`
   - **Host Port:** `8095` (or another free number)

   Click **Add**.
4. Click **Apply**, wait until it's finished, and click **Done**.
5. Open `http://YOUR-SERVER:8095` in your browser, with your server's own address in place of `YOUR-SERVER`. You should see the wizard.

## If you want the wizard as the icon

Switch on **Advanced View** at the top right of the same page before step 4, and fill in:

- **Icon URL:** `https://raw.githubusercontent.com/gettic/deckbeard/main/desktop/src-tauri/icons/icon.png`
- **WebUI:** `http://[IP]:[PORT:8080]/`

The WebUI line lets you open Deckbeard by clicking its icon.

## Updating

On the **Docker** page, click **Check for Updates**. If there is a new version, click **apply update** next to Deckbeard.

## Something unclear?

[Tell us where you got stuck](https://github.com/gettic/deckbeard/issues/new/choose), so we can make it easier.

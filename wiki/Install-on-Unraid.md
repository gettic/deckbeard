Everything is filled in for you. You only have to get our template onto your server once, by pasting one line.

## 1. Get the template

1. Open your Unraid page, and click the **Terminal** button at the top right. It looks like this: **>_**
2. Copy this line, paste it in the black window, and press Enter:

   ```
   wget -O /boot/config/plugins/dockerMan/templates-user/my-Deckbeard.xml https://raw.githubusercontent.com/gettic/deckbeard/main/unraid/deckbeard.xml
   ```

3. Close the window.

All it does is put one small file, our template, in the folder where Unraid keeps your own templates. You can [read the file here](https://github.com/gettic/deckbeard/blob/main/unraid/deckbeard.xml) first if you like.

## 2. Install Deckbeard

1. Go to **Docker**, and click **Add Container** at the bottom.
2. Open the **Template** list at the top, and choose **Deckbeard**. All the boxes are filled in.
3. Do you want your cards on another drive? Then change the folder at **Your collection**. Otherwise, leave everything as it is.
4. Click **Apply**, wait until it's finished, and click **Done**.
5. Open `http://YOUR-SERVER:21993` in your browser, with your server's own address in place of `YOUR-SERVER`. Deckbeard asks you to [make the first login](Log-in).

Which folder is best for your collection? See [Where things are kept](Where-things-are-kept).

**Do you already have an older version?** Update it like below. The folders are already there, so you don't have to change anything.

We also want to get Deckbeard into Unraid's **Apps** tab, so you can install it with a few clicks and skip the first part.

## Updating

On the **Docker** page, click **Check for Updates**. If there is a new version, click **apply update** next to Deckbeard.

## Open it from outside your home

- **The easy and safe way:** switch on **Use Tailscale** in Deckbeard's settings on Unraid. Only devices you allow can reach it.
- **With your own web address:** use a proxy, such as Nginx Proxy Manager, and make sure the address starts with **https**. Without it, others can read your password on the way. Don't open port 21993 to the internet by itself.

## Something unclear?

[Tell us where you got stuck](https://github.com/gettic/deckbeard/issues/new?template=2-problem.yml), so we can make it easier.

## Without the template

You can also fill in the form yourself.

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

Then open the page like above.

### If you want the wizard as the icon

Switch on **Advanced View** at the top right of the same page before step 6, and fill in:

- **Icon URL:** `https://raw.githubusercontent.com/gettic/deckbeard/main/desktop/src-tauri/icons/icon.png`
- **WebUI:** `http://[IP]:[PORT:21993]/`

The WebUI line lets you open Deckbeard by clicking its icon.

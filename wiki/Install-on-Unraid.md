Everything is filled in for you. You only have to get our template onto your server once, by pasting one line.

## 1. Get the template

1. Open your Unraid page, and click the **Terminal** button at the top right. It looks like this: **>_**
2. Copy this line. Right-click in the black window, choose **Paste**, and press Enter:

   ```
   wget -O /boot/config/plugins/dockerMan/templates-user/my-Deckbeard.xml https://raw.githubusercontent.com/gettic/deckbeard/main/unraid/deckbeard.xml
   ```

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/unraid-1-terminal.png" width="760" alt="The black window after pasting the line. The last line says the file was saved">

   The last line should say **saved**. Then close the window.

   Do you see strange signs like `^[[200~` in front of the line? That happens with Ctrl+V. Press Ctrl+C, and paste with a right-click or **Shift+Insert** instead.

All it does is put one small file, our template, in the folder where Unraid keeps your own templates. You can [read the file here](https://github.com/gettic/deckbeard/blob/main/unraid/deckbeard.xml) first if you like.

## 2. Install Deckbeard

1. Go to **Docker**, and click **Add Container** at the bottom.
2. Open the **Template** list at the top, and choose **Deckbeard**.

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/unraid-2-template.png" width="480" alt="The Template list with Deckbeard under User templates">

   All the boxes are filled in:

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/unraid-3-form.png" width="640" alt="The form with everything filled in">

3. Do you want your cards on another drive? Then [pick another folder](#pick-another-folder-for-your-collection). Otherwise, leave everything as it is.
4. Click **Apply**, and wait until it says **The command finished successfully!** Then click **Done**.

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/unraid-4-finished.png" width="640" alt="The end of the install, with The command finished successfully">

5. Find Deckbeard in the list on the **Docker** page, and switch on **Autostart** at the right. Otherwise, Deckbeard stays off when your server restarts.

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/unraid-5-docker.png" width="640" alt="Deckbeard in the Docker list, started and up-to-date">

6. Open `http://YOUR-SERVER:21993` in your browser, with your server's own address in place of `YOUR-SERVER`. You should see the wizard.

   <img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/website.png" width="640" alt="The Deckbeard website with the wizard on the left">

This version doesn't save anything yet, so both folders stay empty for now. They are there from the start, so you don't have to change anything later.

We also want to get Deckbeard into Unraid's **Apps** tab, so you can install it with a few clicks and skip the first part.

## Pick another folder for your collection

If you click the box **Your collection**, Unraid may say `ERROR: Root filesystem directory not set`. Nothing is broken. Unraid tries to open the folder in the box, and that folder doesn't exist yet. Do this instead:

1. Empty the box.
2. Click somewhere else on the page.
3. Click the box again. Now you can click your way to the folder you want.

You can also just write the folder in the box. Spaces and capital letters are fine.

## Use it away from home

Want to open Deckbeard when you're out, or let a friend in? See [Open it from outside](Open-it-from-outside).

## Change a file in the terminal

You don't need this to use Deckbeard. But if you ever have to change a text file inside the container, there is a simple text editor called **nano**:

1. On the **Docker** page, click the wizard and choose **Console**.
2. Write `nano` and the name of the file, for example `nano /config/note.txt`, and press Enter.
3. Press **Ctrl+O** and Enter to save, and **Ctrl+X** to close.

## Updating

On the **Docker** page, click **Check for Updates**. If there is a new version, click **apply update** next to Deckbeard.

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

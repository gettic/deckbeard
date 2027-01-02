A beta is a new version that comes out early, so people can help test it. It can have mistakes. **You don't need one.** The normal version is for everyone.

Every beta goes through the same tests as a normal version before it comes out. Not every version gets one, so it can be quiet for a while.

## On Unraid

The safe way is a second Deckbeard next to your normal one. It has its own address, its own logins and its own cards. So your normal Deckbeard keeps working, whatever happens to the beta.

1. Open your Unraid page, and click the **Terminal** button at the top right. It looks like this: **>_**
2. Copy this line. Right-click in the black window, choose **Paste**, and press Enter:

   ```
   wget -O /boot/config/plugins/dockerMan/templates-user/my-Deckbeard-beta.xml https://raw.githubusercontent.com/gettic/deckbeard/main/unraid/deckbeard-beta.xml
   ```

   The last line should say **saved**. Then close the window.
3. Go to **Docker**, and click **Add Container** at the bottom.
4. Open the **Template** list at the top, and choose **Deckbeard-beta**.
5. Leave everything as it is, click **Apply**, and wait until it says **The command finished successfully!** Then click **Done**.
6. Open `http://YOUR-SERVER:21994`, with your server's own address in place of `YOUR-SERVER`, and [make the first login](Log-in). The normal one is at 21993, and the beta at 21994.

You see the word **Beta** next to the name, so you always know which one you have open.

**Never give the beta the folder of your normal Deckbeard.** They can't share one collection.

**Updating** works like always: **Docker**, **Check for Updates**, and **apply update** next to Deckbeard-beta. When a normal version is newer than the last beta, you get that one.

**Had enough?** Click the icon of Deckbeard-beta, and choose **Remove**. Your normal Deckbeard doesn't notice. The cards of the beta stay in `appdata/deckbeard-beta`, until you delete that folder yourself.

## The PC program

1. Open your cards in the program, and go to **Settings**, **General**.
2. Switch on **Get beta versions**, and answer **Yes, get betas** at the bottom of the window.

The program then also tells you about betas, and nothing is installed before you click. Switch it off the same way. If you have a beta at that moment, you keep it until the next normal version is out.

The program works with both: the normal Deckbeard and the beta. To open the other one, choose **Change server** under **Settings**, **General**.

## Before a beta changes your cards

Sometimes a new version has to change how your cards are saved. Then it makes a copy first, by itself, and keeps it next to your collection. An older version can't read a newer collection, so to go back you need that copy. [How to put a copy back](Backups)

## Tell us what you find

[Use this form](https://github.com/gettic/deckbeard/issues/new?template=2-problem.yml), and say that you use a beta. Small things count too. That's what it's for.

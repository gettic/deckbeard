Everyone who uses your Deckbeard has their own login and their own cards.

## The first time

The first person who logs in becomes the owner. To make sure that's you, and not a stranger who finds your page, Deckbeard asks for a code that only you can see.

1. Open Deckbeard in your browser. It says **Make the first login**.
2. On Unraid, go to the **Docker** page, click Deckbeard's icon, and choose **Logs**.
3. Look for a code like `ABCD-EFGH-JKLM`. Is there more than one? Take the lowest one, because a new code is made every time Deckbeard starts.
4. Type the code, your name and a password of at least 10 characters. A short sentence works well.

The first time, Deckbeard also gets the list of all Magic cards. That takes a minute or two. You can't add cards until it's ready.

## Let your friends in

Only the owner can do this.

1. Click **Settings**, and then **My account** under it.
2. Under **People**, type your friend's name and a first password, and click **Add a friend**.
3. Give them the address, the name and the password. They can change the password after they log in.

Nobody can see or change your cards, and you can't see or change theirs.

## I forgot my password

Whoever runs the server can make a code for you:

1. On Unraid, go to the **Docker** page, click Deckbeard's icon, and choose **Console**.
2. Type `deckbeard new-password` and press Enter. For a friend, put their name behind it: `deckbeard new-password Morgana`
3. You get a code that works once, for 15 minutes.
4. In Deckbeard, click **I forgot my password**, and type the code and a new password.

## It says "Too many wrong tries"

After five wrong passwords you have to wait a little, at most one minute. That stops others from guessing your password.

Everyone who uses your Deckbeard has their own login and their own cards.

## The first time

The first person who makes a login becomes the owner. So do this right after installing, and before you open Deckbeard to the internet.

1. Open Deckbeard at home. On Unraid, click its icon on the **Docker** page and choose **WebUI**. It says **Make the first login**.
2. Choose a name and a password of at least 6 characters. Longer is safer, such as a short sentence. Passwords that everybody tries first, such as `123456`, don't work.

That's all. After that, nobody else can make themselves the owner. You make the logins for your friends in **Settings**, under **Accounts**.

**Does it ask for a code?** Then you're not opening it from home, for example because you use your own web address. Open it with **WebUI** instead, or take the code from the log: on the **Docker** page, click Deckbeard's icon, choose **Logs**, and look for a code like `ABCD-EFGH-JKLM`. Is there more than one? Take the lowest one.

The first time, Deckbeard also gets the list of all Magic cards. That takes a minute or two. You can't add cards until it's ready.

## The two boxes when you log in

- **Remember my username** fills in your name the next time. It never saves your password.
- **Stay logged in** keeps you logged in on that device until you log out. If you don't open Deckbeard on it for 90 days, you have to log in again.

Without **Stay logged in**, you're logged out when you close your browser or the PC program. That's best on a computer others use too. Is your browser set to open the pages from last time? Then it can keep you logged in anyway, so click **Log out** there. It's at the bottom of the menu on the left, and on a phone under **Settings**.

## Two-step login (2FA)

With two-step login, you also type 6 digits from an app on your phone after your password. Someone who knows your password still can't get in. You choose yourself if you want it, and it's a good idea when your Deckbeard can be opened from outside your home.

1. Get an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or Aegis. They are free.
2. In Deckbeard, click **Settings**, and then **Accounts** under it. At **Two-step login (2FA)**, click **Turn it on**, and type your password.
3. Scan the square picture with the app. Do you keep your codes in a password manager? Copy the key under it instead.
4. Type the 6 digits the app shows, and click **Turn it on**.
5. You get 10 backup codes. Click **Save as text file**, or write them down. Keep them somewhere other than on your phone. You only see them now.

<img src="https://raw.githubusercontent.com/gettic/deckbeard/main/wiki/pictures/two-step.jpg" width="640" alt="Two-step login, with a square picture to scan, and three steps next to it">

Your other devices have to log in again after this, and they tell you why. With **Stay logged in**, you aren't asked for the digits again on that device.

**Who must use it?** Are you the owner? Then you choose that for each person. On the same page, under **People**, tick the box under someone's name. If they don't have it yet, they set it up at their next visit, before they can see or do anything else. They can't turn it off themselves. So you can ask it of one friend, and leave it out for another who finds it hard. To tick the box for yourself, turn on your own first.

## I lost my phone

- **You have a backup code:** log in with your password, and click **I don't have my phone**. Type one of the codes. Each one works once. Under **Accounts**, you can turn two-step login off, with your password and another backup code, and then on again with your new phone.
- **Your friend has no backup codes:** the owner clicks **Turn off 2FA** next to your friend's name, in **Settings** under **Accounts**. Then your friend logs in with only the password, and can turn it on again.
- **You're the owner, and have no backup codes:** on Unraid, go to the **Docker** page, click Deckbeard's icon, and choose **Console**. Type `deckbeard 2fa-off` and press Enter. For someone else, put their name behind it: `deckbeard 2fa-off Morgana`. This also logs out every device, so nobody can use the lost phone to get in.

Do you have to use it? Then you can't turn it off yourself, so the owner does that for you, or the console does.

**The digits are always wrong?** Then the clock of your phone or of your server isn't right. Set both to get the time by themselves. On Unraid, that's in **Settings**, under **Date and Time**.

## Let your friends in

Only the owner can do this.

1. Click **Settings**, and then **Accounts** under it.
2. Under **People**, type your friend's name and a first password, and click **Add a friend**.
3. You get a message that's ready to send, with the address, the name and the password. Copy it, and send it to your friend. They can change the password after they log in. Send them [this page](Only-use-the-website) too. It shows them how everything works.

Nobody can see or change your cards, and you can't see or change theirs.

## I forgot my password

**Did a friend forget it?** The owner can help, without ever knowing the new password:

1. In Deckbeard, click **Settings**, and then **Accounts** under it.
2. Under **People**, click **Reset password** next to your friend's name, and click once more to confirm.
3. Send your friend the code you see. It works once, for 24 hours.
4. Your friend clicks **I forgot my password** on the login page, and types the code and a new password. Their other devices have to log in again.

**Are you the owner, and did you forget your own?** Your server can make a code for you:

1. On Unraid, go to the **Docker** page, click Deckbeard's icon, and choose **Console**.
2. Type `deckbeard new-password` and press Enter. It works for a friend too, with their name behind it: `deckbeard new-password Morgana`
3. You get a code that works once, for 15 minutes.
4. In Deckbeard, click **I forgot my password**, and type the code and a new password. Do you use two-step login? Then you still need the digits after that.

## It says "Too many wrong tries"

After five wrong passwords you have to wait a little, and longer after every new mistake, up to 5 minutes. That stops others from guessing your password. Someone else who guesses from another place can't keep you out on your own devices or at home. With the digits for two-step login, the wait can grow to 15 minutes.

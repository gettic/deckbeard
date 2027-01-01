At home, you open Deckbeard with your server's address. Away from home, that doesn't work, and that's good: strangers can't open it either. Here are the safe ways in.

Everyone needs [their own login](Log-in). But this is still an early version, so only let in people you trust, and only in one of these ways. Without them, others could read your password on the way.

| I want to... | Use |
|---|---|
| Open it on my own phone or PC, or let in a few friends | [Tailscale](#tailscale-the-easy-way). You don't open anything in your router |
| Use the VPN that is built into Unraid | [WireGuard](#wireguard-built-into-unraid). You open one port in your router |
| Give it a normal web address, like `cards.example.com` | [A reverse proxy](#a-normal-web-address), for people who have done it before |

## Tailscale: the easy way

Tailscale makes a private network for your own devices. They find each other wherever they are, and everything they send is encrypted. It's free for personal use. You need **Unraid 7 or newer**, **Deckbeard 0.0.3 or newer**, and a [Tailscale account](https://tailscale.com).

**On Unraid**

1. Go to **Docker**, click the wizard, and choose **Edit**.
2. Switch on **Use Tailscale**.
3. At **Tailscale Hostname**, write `deckbeard` if it's empty.
4. At **Tailscale Serve**, choose **No**. Leave the rest as it is.
5. Click **Apply**, and then **Done**.
6. Click the wizard again, and choose **Logs**. Open the link under **To authenticate, visit**, and sign in. Deckbeard waits for this, so the page stays closed until you've done it, also at home.

**On your phone or PC**

7. Install [Tailscale](https://tailscale.com/download), and sign in with the same account.
8. Open `http://deckbeard:21993`. At home, your usual address still works too.

   Doesn't the name work? Use Deckbeard's own number instead. Find it in the Tailscale app. It starts with 100, like `http://100.64.0.2:21993`.

**Stop it from signing out.** Tailscale asks you to sign in again after about 6 months. To avoid that, go to [your machines](https://login.tailscale.com/admin/machines), find **deckbeard**, open the menu at the right, and choose **Disable Key Expiry**.

**Let a friend in.** On the same page, choose **Share** in the menu, and send your friend the link. Your friend needs a free Tailscale account, and only gets to see Deckbeard, not the rest of your server. They open it with the number that starts with 100.

They also need a login for Deckbeard. [Make one for them](Log-in#let-your-friends-in).

**Don't choose Funnel.** It opens the login page for everyone on the internet.

## WireGuard: built into Unraid

With WireGuard, your phone or PC connects to your whole server, as if you were at home. You don't need an account, but you have to open one port in your router.

1. In Unraid, go to **Settings**, and then **VPN Manager**.
2. Give the tunnel a name, and click **Generate Keypair**.
3. At **Local endpoint**, write your home's address on the internet. Keep the port 51820.
4. In your router, send port **51820 (UDP)** to your Unraid server.
5. Click **Add Peer**, give it a name like "My phone", and choose **Remote access to server**. Click **Generate Keypair**, and then **Apply**.
6. Switch on **Active** and **Autostart**.
7. Install the WireGuard app on your phone. In Unraid, click the eye next to your phone's name, and scan the square code with the app. Keep that code to yourself. It's the key to your server.

Switch on WireGuard on your phone, and open Deckbeard with the same address as at home.

Unraid has [a longer guide](https://docs.unraid.net/unraid-os/system-administration/secure-your-server/wireguard/) if you get stuck. We haven't tried this way ourselves yet.

## A normal web address

This is for people who already use a reverse proxy, such as Nginx Proxy Manager. It's a small program that takes visitors from a web address to the right app.

Everyone who knows the address can see the login page. Make the [first login](Log-in) at home, before you open the address, and turn on [two-step login](Log-in#two-step-login-2fa) for everyone.

**The proxy runs at home.** Send the address to your Unraid server, port `21993`, with **http**. Switch on a certificate in the proxy, so visitors use **https**. Never send port 21993 itself from your router to Deckbeard.

**The proxy runs on a server somewhere else.** Then the way from that server to your home has to be safe too:

1. **Best:** switch on Tailscale for Deckbeard like above, and install [Tailscale](https://tailscale.com/download) on the other server too. In the proxy, use Deckbeard's number that starts with 100, and port `21993`. You don't open anything in your router, and everything is encrypted.
2. **Without a VPN:** open port `21993` in your router, but **only for the address of that server**, never for everyone. The way between the server and your home isn't encrypted, so others could read along, also your password. We don't recommend this. Use Tailscale instead.

## What we tested

With Unraid's own code, we tested that Deckbeard starts with Tailscale on, gives the sign-in link, opens from another machine and through a proxy, and stays signed in after an update. We used a small test network, not a real Tailscale account or a real phone.

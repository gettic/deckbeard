At home, you open Deckbeard with your server's address. Away from home, that doesn't work, and that's good: strangers can't open it either. Here are the safe ways in.

Everyone needs [their own login](Log-in). But this is still an early version, so only let in people you trust, and only in one of these ways.

| I want to... | Use |
|---|---|
| Open it on my own phone or PC, or let in a few friends | [Tailscale](#tailscale-the-easy-way). You don't open anything in your router |
| Use the VPN that is built into Unraid | [WireGuard](#wireguard-built-into-unraid). You open one port in your router |
| Give it a normal web address, like `cards.example.com` | [A reverse proxy](#a-normal-web-address) or a [Cloudflare Tunnel](#cloudflare-tunnel), for people who have their own web address |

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

**The proxy runs at home.** Send the address to your Unraid server, port `21993`, with **http**. Switch on a certificate in the proxy, so visitors use **https**. Only the proxy's own port has to be open in your router, not 21993.

**The proxy runs on a server somewhere else.** Then there is also a way from that server to your home. Two ways to do that:

1. **With an open port:** in your router, send port `21993` to your Unraid server, and **only let the address of that other server in**. Many routers call this the source address. In the proxy, use your home's address on the internet, port `21993` and **https**, and switch on a certificate for the visitors.

   With https there, the last stretch from the proxy to your home is encrypted too. You need Deckbeard 0.1.4 or newer for that. With http, whoever runs the network in between could read along, also passwords.

   **Does the proxy complain about the certificate?** Deckbeard makes its own, and a proxy doesn't know that one. Nginx Proxy Manager takes it without a question. Others have a setting for it, such as **insecureSkipVerify** in Traefik. It means the stretch is encrypted, but the proxy doesn't check that it's really your server at the other end. That's why only the address of your other server may come in, in your router.
2. **With Tailscale in between:** switch on Tailscale for Deckbeard like above, and install [Tailscale](https://tailscale.com/download) on the other server too. In the proxy, use Deckbeard's number that starts with 100, and port `21993`. Then the last stretch is encrypted as well, and you don't open anything in your router.

## Cloudflare Tunnel

With a tunnel, your server calls Cloudflare, and visitors come in that way. You don't open anything in your router, and visitors get https by themselves. You need a free Cloudflare account, and a web address of your own that is [added to Cloudflare](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/).

Good to know first: everything goes through Cloudflare, and they can technically see it. And everyone who knows the address can see the login page, so make the [first login](Log-in) at home first, and use [two-step login](Log-in#two-step-login-2fa).

1. Log in to [Cloudflare](https://dash.cloudflare.com), go to **Networking** and then **Tunnels**, and choose **Create a tunnel**. Give it a name, such as `home`, and choose **Create Tunnel**.
2. Choose **Docker**, and copy the line you get. The long code in it is the key to your tunnel, so don't show it to anyone.
3. On Unraid, open the terminal at the top right, and paste the line. Before you press Enter, change `docker run` at the start to `docker run -d --restart unless-stopped --name cloudflared`. Then it keeps running, also after a restart.
4. Back at Cloudflare, wait until the tunnel is connected, and choose **Continue**.
5. Open your tunnel, go to **Routes**, and choose **Add route** and **Published application**.
6. Fill in a name such as `cards`, and choose your web address. At **Service URL**, write `http://` with your server's address and port, such as `http://192.168.1.5:21993`. Choose **Add route**.

Now Deckbeard opens at an address like `https://cards.example.com`. Cloudflare has [a longer guide](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/). The steps are from January 2027, and we haven't tried this way ourselves yet.

## What we tested

With Unraid's own code, we tested that Deckbeard starts with Tailscale on, gives the sign-in link, opens from another machine and through a proxy, and stays signed in after an update. We used a small test network, not a real Tailscale account or a real phone.

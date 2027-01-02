#!/bin/bash
# Tests the Unraid template and "Use Tailscale" with Unraid's own code. Runs on GitHub.
# A small private Tailscale network (Headscale) is made for the test, so no account is needed.
# unraid/test.sh <image>
set -eo pipefail
image=$1; here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); cd "$work"; cp "$here/run.php" .
say() { echo; echo "== $*"; }
page() { curl -fsS --max-time 5 "$1" | grep -q "<title>Deckbeard"; }
wait_for() { for _ in $(seq "$1"); do "${@:2}" 2>/dev/null && return 0; sleep 1; done; echo "Gave up: ${*:2}"; docker logs Deckbeard 2>&1 | tail -40; exit 1; }
remove() { docker rm -f Deckbeard > /dev/null 2>&1 || true; }

unraid=https://raw.githubusercontent.com/unraid/webgui/master
curl -fsS "$unraid/emhttp/plugins/dynamix.docker.manager/include/Helpers.php" -o h.php
sudo mkdir -p /usr/local/share/docker
sudo curl -fsS "$unraid/share/docker/tailscale_container_hook" -o /usr/local/share/docker/tailscale_container_hook
sudo chmod 755 /usr/local/share/docker/tailscale_container_hook
echo "<?php" > fn.php
for f in docker_env_option xml_encode xml_decode extraParamsWithQuotedValuesMasked replaceUnquotedExtraParams extractMacAddressParam removeMacAddressParam hasNetworkParam normalizeMacAddress xmlToVar xmlSecurity xmlToCommand; do
  sed -n "/^function $f *(/,/^}/p" h.php >> fn.php
done
login() { curl -fsS --max-time 5 "$1/api/state" | grep -q "\"first\":true,\"code\":$2"; } # does the first login ask for the code?
start() { remove; php run.php "$here/deckbeard.xml" "$image" "$1" "$2" | sed -E "s#docker (run|create) #&-e SCRYFALL=http://127.0.0.1:9 #" > cmd.sh; grep -q SCRYFALL cmd.sh; cat cmd.sh; echo; bash cmd.sh > /dev/null; }
folder="/mnt/user/My Cards/Deckbeard Collection"
sudo mkdir -p "$folder" /mnt/user/appdata/deckbeard/{data,config}

say "Without Tailscale, and with spaces and capital letters in the folder's name"
start "" "$folder"
wait_for 15 page http://127.0.0.1:21993/
wait_for 15 login http://127.0.0.1:21993 false; login "http://$(hostname -I | awk '{print $1}'):21993" false; echo "WebUI doesn't ask for a code"
docker exec Deckbeard touch /data/test && test -f "$folder/test"
[ "$(docker inspect Deckbeard --format '{{json .NetworkSettings.Ports}}' | jq -r 'keys|join(" ")')" = "21993/tcp 80/tcp" ] || docker inspect Deckbeard --format '{{json .NetworkSettings.Ports}}'
docker exec Deckbeard sh -c "awk '/^Uid/{print \$2}' /proc/1/status" | grep -qx 99
echo "Works, and the website doesn't run as root"

say "The template for betas: a second Deckbeard next to it, with its own cards"
php run.php "$here/deckbeard-beta.xml" "$image" "" "" | sed -E "s#docker (run|create) #&-e SCRYFALL=http://127.0.0.1:9 #" > cmd.sh; cat cmd.sh; echo; bash cmd.sh > /dev/null
wait_for 15 page http://127.0.0.1:21994/; page http://127.0.0.1:21993/
id() { curl -fsS "http://127.0.0.1:$1/api/state" | jq -r .id; }; [ "$(id 21993)" != "$(id 21994)" ]; sudo test -s /mnt/user/appdata/deckbeard-beta/data/deckbeard.db
docker rm -f Deckbeard-beta > /dev/null; echo Works

say "nano in the container's terminal"
{ sleep 2; printf 'hello from nano'; sleep 1; printf '\017'; sleep 1; printf '\r'; sleep 1; printf '\030'; sleep 1; } | script -qec "docker exec -it Deckbeard nano /config/note.txt" /dev/null > /dev/null
[ "$(sudo cat /mnt/user/appdata/deckbeard/config/note.txt)" = "hello from nano" ]
echo "Wrote and saved a file"

say "Tailscale on, without being signed in: the log gives the link"
curl -fsS https://raw.githubusercontent.com/juanfont/headscale/v0.29.9/config-example.yaml \
  | sed -e 's#^server_url:.*#server_url: http://172.17.0.1:8080#' -e 's#^listen_addr:.*#listen_addr: 0.0.0.0:8080#' \
        -e 's#override_local_dns: true#override_local_dns: false#' > config.yaml
docker run -d --name hs -p 8080:8080 -v "$PWD/config.yaml:/etc/headscale/config.yaml:ro" --tmpfs /var/lib/headscale --tmpfs /var/run/headscale headscale/headscale:0.29.9 serve > /dev/null
hs() { docker exec hs headscale "$@"; }
wait_for 20 curl -fsS http://172.17.0.1:8080/health -o /dev/null
hs users create test > /dev/null; id=$(hs users list -o json | jq -r '.[0].id')
on="<TailscaleEnabled>true</TailscaleEnabled><TailscaleServe>no</TailscaleServe><TailscaleUserspaceNetworking>false</TailscaleUserspaceNetworking>"
server="--login-server=http://172.17.0.1:8080"
start "$on<TailscaleParams>$server</TailscaleParams>" "$folder"
wait_for 60 eval 'docker logs Deckbeard 2>&1 | grep -A3 "To authenticate"'
if page http://127.0.0.1:21993/; then echo "The page is open while it waits"; else echo "The page is closed until you've signed in"; fi

key=$(hs preauthkeys create --user "$id" --reusable --expiration 1h | tail -1)
say "A second machine joins: this is the server somewhere else, or a friend"
docker run -d --name friend --network host --cap-add NET_ADMIN --device /dev/net/tun -e TS_USERSPACE=false -e TS_AUTHKEY="$key" -e TS_EXTRA_ARGS="$server --hostname=friend" tailscale/tailscale > /dev/null
address() { docker exec friend tailscale status --json | jq -r '.Peer[]? | select(.HostName=="deckbeard" and .Online) | .TailscaleIPs[0]' | grep -m1 .; }
for userspace in false true; do
  say "Tailscale on and signed in (userspace networking: $userspace)"
  docker stop Deckbeard > /dev/null; sudo rm -rf /mnt/user/appdata/deckbeard/config/.tailscale_state
  for n in $(hs nodes list -o json | jq -r '.[] | select(.given_name|startswith("deckbeard")) | .id'); do hs nodes delete -i "$n" --force > /dev/null; done
  on=$(sed "s#\(<TailscaleUserspaceNetworking>\)[a-z]*#\1$userspace#" <<< "$on")
  start "$on<TailscaleParams>$server --authkey=$key</TailscaleParams>" "$folder"
  wait_for 90 page http://127.0.0.1:21993/
  wait_for 40 address; ip=$(address)
  wait_for 20 page "http://$ip:21993/"
  login "http://$ip:21993" false; login http://127.0.0.1:21993 false; echo "The first login needs no code, at home and over Tailscale"
  echo "Opens over Tailscale at its own address, and at home as before"
  docker exec Deckbeard cat /proc/1/cmdline | tr "\0" " " | grep -q "^node .*main.js"
  sudo test -s /mnt/user/appdata/deckbeard/config/.tailscale_state/tailscaled.state
done

say "A web server in another container (like Nginx Proxy Manager) sends visitors through Tailscale"
printf 'server { listen 80; location / { proxy_pass http://%s:21993; } }' "$ip" > proxy.conf
docker run -d --name proxy -p 8088:80 -v "$PWD/proxy.conf:/etc/nginx/conf.d/default.conf:ro" nginx:stable-alpine > /dev/null
wait_for 20 page http://127.0.0.1:8088/
[ "$(curl -s -H 'Host: cards.example.com' -H 'X-Forwarded-For: 203.0.113.9' http://127.0.0.1:8088/api/state | grep -c '"code":true')" = 1 ]
echo Works

say "After an update it's still signed in, without a key"
start "$on<TailscaleParams>$server</TailscaleParams>" "$folder"
wait_for 90 page http://127.0.0.1:21993/
wait_for 30 address; [ "$(address)" = "$ip" ]
echo "Same address as before"

say "With 'Serve', when HTTPS isn't switched on at Tailscale"
start "${on/<TailscaleServe>no/<TailscaleServePort>21993</TailscaleServePort><TailscaleServe>serve}<TailscaleParams>$server</TailscaleParams>" "$folder"
wait_for 90 page http://127.0.0.1:21993/
docker logs Deckbeard 2>&1 | grep -E "ERROR|Serve|Starting container" || true
say "All good"

#!/bin/bash
# Uses the finished container the way Unraid does. Runs on GitHub.
# server/test/container.sh <image> <version> [installer]
set -eo pipefail
image=$1; version=$2; installer=${3:+$(realpath "$3")}
cd "$(dirname "$0")/.."; work=$(mktemp -d)
say() { echo; echo "== $*"; }
trap 'code=$?; [ $code = 0 ] || docker logs Cards 2>&1 | tail -40; kill $fake 2>/dev/null || true; exit $code' EXIT
node test/fake.mjs 9100 http://172.17.0.1:9100 & fake=$!

# Unraid's shared folders are a virtual drive (FUSE), so the collection is on one here too.
command -v bindfs > /dev/null || { sudo apt-get -qq update; sudo apt-get -qq install -y bindfs > /dev/null; }
mkdir -p "$work/disk" "$work/share" "$work/config"; sudo chown 99:100 "$work"/disk "$work/config"; sudo bindfs -o allow_other "$work/disk" "$work/share"
run() { docker run -d --name "$1" -p "$2:21993" -v "$work/share:/data" -v "${3:-$work/config}:/config" -e SCRYFALL=http://172.17.0.1:9100 -e SYMBOLS=http://172.17.0.1:9100/symbols -e RATES=http://172.17.0.1:9100/rates -e LEAST_CARDS=5 "$image" > /dev/null; }
ready() { for _ in $(seq 60); do curl -fsS "http://127.0.0.1:$1/health" > /dev/null 2>&1 && return; sleep 0.5; done; echo "Doesn't start"; return 1; }
run Cards 21993; ready 21993

say "The first login: open at home, and with a code through a proxy, also one that hides who is asking"
me=$(hostname -I | awk '{print $1}')
for at in 127.0.0.1 "$me" 172.17.0.1; do curl -fsS "http://$at:21993/api/state" | grep '"first":true,"code":false' > /dev/null; done
curl -fsS -H "Host: Tower.local:21993" http://127.0.0.1:21993/api/state | grep '"code":false' > /dev/null
curl -fsS -H "Host: cards.example.com" http://127.0.0.1:21993/api/state | grep '"code":true' > /dev/null
printf 'events {} http { server { listen 80; location / { proxy_pass http://172.17.0.1:21993; %s } } }' 'proxy_set_header Host $http_host; proxy_set_header X-Forwarded-For $remote_addr;' > "$work/told.conf"
printf 'events {} http { server { listen 80; location / { proxy_pass http://172.17.0.1:21993; %s } } }' 'proxy_set_header Host $http_host;' > "$work/silent.conf"
for p in told silent; do docker run -d --name "$p" -p 8$([ $p = told ] && echo 1 || echo 2)80:80 -v "$work/$p.conf:/etc/nginx/nginx.conf:ro" nginx:alpine > /dev/null; done; sleep 3
for port in 8180 8280; do curl -fsS -H "Host: cards.example.com" "http://127.0.0.1:$port/api/state" | grep '"code":true' > /dev/null
  [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Host: cards.example.com" -H 'X-Deckbeard: 1' -H 'Content-Type: application/json' -d '{"name":"Thief","password":"a long enough password"}' "http://127.0.0.1:$port/api/first")" = 403 ]; done
docker rm -f told silent > /dev/null

say "In a real browser"
node test.mjs "$version" $installer

say "It doesn't run as root, and its files belong to Unraid's ordinary user"
[ "$(docker exec Cards sh -c "awk '/^Uid/{print \$2,\$3}' /proc/1/status")" = "99 99" ]
[ -z "$(sudo find "$work/disk" "$work/config" ! -uid 99)" ]
[ -z "$(sudo find "$work/disk" -perm /007 -type f)" ]

say "A second Deckbeard can't use the same collection"
mkdir "$work/other"; run Second 21994 "$work/other"; ready 21994
curl -fsS http://127.0.0.1:21994/api/state | grep '"kind":"busy"'; docker rm -f Second > /dev/null

say "Stopped hard 12 times while it saves: nothing that was saved is gone"
node test/hammer.mjs Cards

say "A lost phone and a forgotten password, in the console"
docker exec Cards deckbeard 2fa-off | grep "off for Merlin"
docker exec Cards deckbeard new-password Merlin | grep -E '[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}'

say "A new container (an update) keeps everything"
docker stop -t 10 Cards > /dev/null; [ "$(docker inspect Cards --format '{{.State.ExitCode}}')" = 0 ]; docker rm Cards > /dev/null
run Cards 21993; ready 21993
curl -fsS http://127.0.0.1:21993/api/state | grep '"first":false'
docker rm -f Cards > /dev/null

say "Updating the real 0.1.0 with cards in it: every card is still there, and it made a copy first"
mkdir "$work/share/old" "$work/old"; sudo chown 99:100 "$work/old"; new=$image; share=$work/share; image=ghcr.io/gettic/deckbeard:0.1.0; work=$work/old; mkdir "$work/disk"; rm -rf "$work/share"; ln -s "$share/old" "$work/share"
go() { curl -fsS -b "$work/jar" -c "$work/jar" -H 'X-Deckbeard: 1' -H 'Content-Type: application/json' "http://127.0.0.1:21995/api/$1" ${2:+-d "$2"}; }
mkdir "$work/config"; sudo chown 99:100 "$work/config"; run Old 21995; ready 21995
for _ in $(seq 60); do go state | grep '"state":"ready"' > /dev/null && break; sleep 1; done
code=$(docker logs Old 2>&1 | grep -oE '\b[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}\b' | tail -1)
go first "{\"code\":\"$code\",\"name\":\"Merlin\",\"password\":\"a long enough password\"}" > /dev/null
for kind in '1","finish":"nonfoil","condition":"NM","quantity":4' '5","finish":"foil","condition":"PL","quantity":2' '8","finish":"nonfoil","condition":"NM","quantity":1'; do go cards "{\"lang\":\"en\",\"printing\":\"00000000-0000-4000-8000-00000000000$kind}" > /dev/null; done
before=$(go cards | jq -S '[.rows[]|[.name,.finish,.condition,.quantity,.price]]'); docker stop -t 10 Old > /dev/null; docker rm Old > /dev/null
image=$new; run Old 21995; ready 21995
for _ in $(seq 60); do go state | grep '"state":"ready"' > /dev/null && break; sleep 1; done
[ "$(go cards | jq -S '[.rows[]|[.name,.finish,.condition,.quantity,.price]]')" = "$before" ]; [ "$(go money | jq -c '[.cards,.rest]')" = "[7,7]" ]; docker exec Old test -s /data/before-update-2.db
docker rm -f Old > /dev/null; sudo umount "$share"

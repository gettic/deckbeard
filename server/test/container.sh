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

say "In a real browser"
code=$(docker logs Cards 2>&1 | grep -oE '\b[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}\b' | tail -1)
node test.mjs "$version" "$code" $installer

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
docker rm -f Cards > /dev/null; sudo umount "$work/share"

#!/bin/bash
# Uses the real card list from Scryfall, once. Says how long it takes and how much room it needs.
set -eo pipefail
trap 'docker logs Real 2>&1 | tail -20' EXIT
mkdir -p /tmp/real/{data,config}; sudo chown -R 99:100 /tmp/real
docker images "$1" --format 'The image is {{.Size}}'
docker run -d --name Real -m 1g -p 21995:21993 -v /tmp/real/data:/data -v /tmp/real/config:/config "$1" > /dev/null
start=$SECONDS; most=0
until docker logs Real 2>&1 | grep -q "The card list is ready"; do
  now=$(docker stats --no-stream --format '{{.MemUsage}}' Real | grep -oE '^[0-9.]+[MG]iB'); echo "$now"
  curl -fsS -m 2 http://127.0.0.1:21995/health > /dev/null || echo "The page was slow"
  [ $((SECONDS - start)) -lt 600 ]; sleep 5
done | sort -V | uniq -c | tail -8
echo "Ready after $((SECONDS - start)) seconds"
sudo du -h /tmp/real/config/*; docker stats --no-stream --format 'Memory afterwards: {{.MemUsage}}' Real
home=http://127.0.0.1:21995/api; code=$(docker logs Real 2>&1 | grep -oE '[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}' | tail -1)
ask() { curl -fsS -b /tmp/jar -c /tmp/jar -H 'X-Deckbeard: 1' -H 'Content-Type: application/json' "$@"; }
ask "$home/first" -d "{\"code\":\"$code\",\"name\":\"Merlin\",\"password\":\"a long enough password\"}"; echo
for q in "sol ring" "jotun gr" "lim dul" "fire ice" "urza's saga" "aether v"; do printf '%s -> ' "$q"; ask -G "$home/names" --data-urlencode "q=$q" -w ' (%{time_total}s)' | cut -c1-230 ; echo; done
card=$(ask -G "$home/names" --data-urlencode "q=sol ring" | jq -r '.[0].card')
ask "$home/versions?card=$card" | jq -r 'length as $n | "\($n) versions of Sol Ring, \([.[]|select(.eur==null and .eur_foil==null)]|length) without a price"'
one=$(ask "$home/versions?card=$card" | jq -r '[.[]|select(.setcode=="cmm")][0].id')
ask "$home/picture/$one" -o /tmp/one.jpg; file /tmp/one.jpg
ask "$home/state" | jq -c '{cards, rate: (.rate|{DKK,USD})}'

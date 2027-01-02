// A few made-up versions of cards, in the same shape as Scryfall's file.
const one = (n, name, more = {}) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, oracle_id: `10000000-0000-4000-8000-${String(more.of ?? n).padStart(12, "0")}`,
  name, lang: "en", layout: "normal", set: "cmm", set_name: "Commander Masters", set_type: "masters", collector_number: String(n), released_at: "2023-08-04",
  rarity: "uncommon", finishes: ["nonfoil", "foil"], games: ["paper"], digital: false, type_line: "Artifact", cmc: 1, colors: [], prices: { eur: "1.20", eur_foil: "3.00" },
  image_uris: { normal: `${process.env.PICTURES ?? "https://example.invalid"}/${n}.jpg` }, purchase_uris: { cardmarket: `https://www.cardmarket.com/en/Magic/Products?idProduct=${1000 + n}&referrer=scryfall&utm_campaign=card_prices&utm_medium=text&utm_source=scryfall` }, ...more,
});
export const sample = [
  one(1, "Sol Ring"), one(2, "Sol Ring", { of: 1, set: "c21", set_name: "Commander 2021", collector_number: "263", released_at: "2021-04-23", flavor_name: "The Jeweled Ring", border_color: "borderless", promo: true, finishes: ["nonfoil"] }),
  one(3, "Sol Ring", { of: 1, set: "ltc", set_name: "Tales of Middle-earth Commander", collector_number: "284", prices: {} }),
  one(4, "Sol Ring // Sol Ring", { of: 1, layout: "art_series" }),
  one(5, "Jötun Grunt", { purchase_uris: { cardmarket: "https://www.cardmarket.com/en/Magic/Products/Search?referrer=scryfall&searchString=J%C3%B6tun+Grunt&utm_campaign=card_prices&utm_medium=text&utm_source=scryfall" }, oracle_text: "Cumulative upkeep—Put two cards.", flavor_text: "Big.", power: "4", toughness: "4", type_line: "Creature — Giant Soldier", cmc: 2, mana_cost: "{1}{W}", colors: ["W"] }),
  one(6, "Command Tower", { type_line: "Land", cmc: 0, produced_mana: ["B", "G", "R", "U", "W"] }),
  one(7, "Ajani, Nacatl Pariah // Ajani, Nacatl Avenger", { layout: "transform", colors: undefined, image_uris: undefined, type_line: "Legendary Creature — Cat Warrior // Legendary Planeswalker — Ajani",
    card_faces: [{ colors: ["W"], image_uris: { normal: `${process.env.PICTURES ?? "https://example.invalid"}/7.jpg` } }, { colors: ["R", "W"] }] }),
  one(8, "Counterspell", { type_line: "Instant", cmc: 2, rarity: "mythic", colors: ["U"], finishes: ["nonfoil", "foil", "etched"] }),
  one(9, "Only On A Screen", { games: ["arena"], digital: true }),
  one(10, "<b>Trick</b>", { type_line: "Sorcery", colors: ["B", "R"] }),
  one(11, "Soldier", { layout: "token", set: "tcmm", set_name: "Commander Masters Tokens", type_line: "Token Creature — Soldier", power: "1", toughness: "1", colors: ["W"] }),
  one(12, "Soldier", { layout: "token", set: "tcmm", set_name: "Commander Masters Tokens", type_line: "Token Creature — Soldier", power: "2", toughness: "2", colors: ["R"], oracle_text: "Haste (It can attack.)" }),
  one(13, "Urza's Saga", { oracle_text: "Search for an Island or a Swamp.", set: "mh2", set_name: "Modern Horizons 2", type_line: "Enchantment Land" }),
];

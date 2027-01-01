// The rules for the order of cards, such as "set,color,name". Each step sorts what the step before left equal.
// A minus turns a step around, such as "-price" for the cheapest first. The first step also makes the headings.
// The storage part is going to use the same rules for what goes where in a box.
import { Refused } from "./logins.js";

const LETTER = "CASE WHEN upper(substr(find, 1, 1)) BETWEEN 'A' AND 'Z' THEN upper(substr(find, 1, 1)) ELSE '#' END";
const among = (what, ...list) => `CASE ${what} ${list.map((v, i) => `WHEN '${v}' THEN ${i}`).join(" ")} END`;

// by: what to sort by, where a minus in front means high to low. group: what belongs under one heading.
const KEYS = {
  color: { by: ["color"], group: "color" },
  name: { by: [LETTER, "find"], group: LETTER },
  // Some sets get new cards for years, so the newest card you have from a set counts for the whole set.
  set: { by: ["-setdate", "setcode"], group: "setcode", title: "max(setname)" },
  number: { by: ["CAST(number AS INTEGER)", "number"] },
  type: { by: ["kind"], group: "kind" },
  rarity: { by: [`-${among("rarity", "common", "uncommon", "rare", "mythic", "special", "bonus")}`], group: "rarity" },
  mana: { by: ["mana"], group: "mana" },
  price: { by: ["-price"] },
  added: { by: ["-added", "-id"], group: "substr(added, 1, 10)" },
  copies: { by: ["-quantity"], group: "quantity" },
  condition: { by: [among("condition", "MT", "NM", "EX", "GD", "LP", "PL", "PO")], group: "condition" },
  foil: { by: [among("finish", "nonfoil", "foil", "etched")], group: "finish" },
  language: { by: ["lang <> 'en'", "lang"], group: "lang" },
};
export const STANDARD = "color,name";

/** Reads "set,-color,name". Everything that reaches the database comes from the list above. */
export function readOrder(text) {
  const steps = String(text ?? STANDARD).split(",").map((s) => ({ key: s.replace(/^-/, ""), turned: s.startsWith("-") }));
  if (steps.length > 3 || new Set(steps.map((s) => s.key)).size < steps.length || !steps.every((s) => Object.hasOwn(KEYS, s.key))) throw new Refused(400, "Choose the order again.");
  // Cards we know nothing about come last, also when a step is turned around.
  const sort = (by, turned) => { const down = by.startsWith("-"), what = down ? by.slice(1) : by; return [`(${what}) IS NULL`, `${what} ${down !== turned ? "DESC" : "ASC"}`]; };
  const first = KEYS[steps[0].key];
  return {
    text: steps.map((s) => (s.turned ? "-" : "") + s.key).join(),
    sql: [...steps.flatMap((s) => KEYS[s.key].by.flatMap((by) => sort(by, s.turned))), "find", "setcode", "CAST(number AS INTEGER)", "number", "id"].join(", "),
    group: first.group ? `ifnull(CAST(${first.group} AS TEXT), '')` : null,
    // The letters you can jump to inside one heading, such as inside Red.
    letter: steps[1]?.key === "name" ? LETTER : null,
    title: first.title ?? "NULL",
  };
}

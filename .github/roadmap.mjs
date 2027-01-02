// The roadmap is written in one place: ROADMAP.md.
// node .github/roadmap.mjs wiki            writes the page for the wiki
// node .github/roadmap.mjs new <commit>    puts 🆕 before what wasn't on it in that commit, and takes the old ones away
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const clean = (t) => t.replaceAll("\r\n", "\n").replaceAll(" 🆕 ", " "), [what, before] = process.argv.slice(2), text = readFileSync("ROADMAP.md", "utf8").replaceAll("\r\n", "\n");
// A mark before every line, and every version in the list, with the same words and a link that works. Otherwise the page isn't put on the wiki.
const MARKS = "💡|📝|🔨|✅", versions = text.split(/\n(?=## Version )/).slice(1).map((p) => p.match(/^## Version ([\d.]+): (.+)/) ?? [p.split("\n")[0]]);
for (const line of text.slice(text.indexOf("\n## Version ")).split("\n")) if (line.startsWith("- ") && !new RegExp(`^- (${MARKS}) `, "u").test(line)) throw new Error(`No mark: ${line}`);
for (const [head, v, title] of versions) { const link = head.slice(3).toLowerCase().replace(/[^a-z0-9 -]/g, "").replaceAll(" ", "-"); if (!v || !text.split("\n").some((l) => new RegExp(`^\\| (${MARKS})( 🆕)? \\| `, "u").test(l) && l.endsWith(`| [${v}](#${link}) | ${title} |`))) throw new Error(`${head}: not in the list like this, with a mark and #${link}`); }
// user-content- is the name GitHub gives a heading.
if (what === "wiki") console.log(text.replace(/^# .*\n+/, "").replaceAll("](#", "](#user-content-").trim());
if (what === "new") {
  const name = (l) => l.replace(new RegExp(`^(- |\\| )(${MARKS}) `, "u"), "").replace(/^\| /, "").replace(/\]\(#.*?\)/, "]"), old = new Set(clean(execFileSync("git", ["show", `${before}:ROADMAP.md`], { encoding: "utf8" })).split("\n").map(name));
  const from = text.indexOf("\n## "), all = clean(text.slice(from)).split("\n"); let n = 0; // what's above it explains the marks
  writeFileSync("ROADMAP.md", text.slice(0, from) + all.map((l) => { const m = l.match(/^(- |\| )(💡|📝) /u); if (!m || old.has(name(l))) return l; n++; return `${m[0]}🆕 ${l.slice(m[0].length)}`; }).join("\n")); console.log(`${n} new`);
}

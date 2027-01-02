// Writes the wiki's page Roadmap from ROADMAP.md, so the two never disagree: node .github/roadmap.mjs <version that's out>
import { readFileSync } from "node:fs";
const out = process.argv[2], text = readFileSync("ROADMAP.md", "utf8").replaceAll("\r\n", "\n");
const parts = text.split(/\n(?=## )/).slice(1).map((p) => ({ name: p.match(/^## (.*)/)[1].trim(), body: p.replace(/^## .*\n/, "").trim() }));
const isAfter = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const titles = Object.fromEntries([...text.matchAll(/^\| \[([\d.]+)\]\(.*?\) \| (.*) \|$/gm)].map((m) => [m[1], m[2]]));
const versions = parts.filter((p) => p.name.startsWith("Version ")).map((p) => ({ ...p, v: p.name.slice(8) })), rest = parts.filter((p) => !p.name.startsWith("Version "));
const done = versions.filter((p) => !isAfter(p.v, out)), coming = versions.filter((p) => isAfter(p.v, out));
for (const p of versions) if (!titles[p.v]) throw new Error(`Version ${p.v} isn't in the table`);
// GitHub puts user-content- before the name of a heading, and on a wiki page a link without it goes nowhere.
const link = (p) => `[${p.v}](#user-content-version-${p.v.replaceAll(".", "")})`, plain = (body) => body.replace(/^- (?:✅|📝|🔨) /gm, "- ");
console.log(`# Roadmap

What Deckbeard can do now, and what comes next. Plans can change, also the order, and there are no dates.

- **You can use this now:** version ${out}
- **We're finishing this:** ${link(coming[0])}, ${titles[coming[0].v]}
- **After that:** ${link(coming[1])}, ${titles[coming[1].v]}

Every version is small, so it can be tried before the next one starts. If one turns out too big, we split it. 💡 means it's only an idea so far. Are you missing something, or do you want one of these first? [Share your idea](https://github.com/gettic/deckbeard/issues/new?template=3-idea.yml).

## All versions at a glance

| Version | What you get |
|---|---|
${coming.map((p) => `| ${link(p)} | ${titles[p.v]} |`).join("\n")}
${rest.map((p) => `| [${p.name}](#user-content-${p.name.toLowerCase().replaceAll(" ", "-")}) | ${p.name === "Maybe" ? "Ideas we're not sure about" : "Ideas that have to wait, and why"} |`).join("\n")}
| [Already done](#user-content-already-done) | The versions that are out |

${coming.map((p) => `## Version ${p.v}\n${plain(p.body)}`).join("\n\n")}

${rest.map((p) => `## ${p.name}\n${plain(p.body)}`).join("\n\n")}

## Already done

${done.reverse().map((p) => `<details><summary><b>Version ${p.v}</b>: ${titles[p.v]}</summary>\n\n${plain(p.body.replace(/^- (?:📝|💡) /gm, "- **Not yet:** ").split("\n\n🧪")[0])}\n\n</details>`).join("\n")}`);

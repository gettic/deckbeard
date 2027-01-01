// Saves pairs of cards as fast as it can, until the test stops it.
import { openStore } from "../app/store.js";
const s = openStore(...process.argv.slice(2));
for (let i = (await s.get("SELECT count(*) / 2 n FROM owned")).n + 1; ; i++) {
  await s.together(async (db) => {
    for (const side of ["a", "b"]) await db.run("INSERT INTO owned (person, printing, finish, condition, lang, quantity, name, setcode, number) VALUES (1, ?, 'nonfoil', 'NM', 'en', 1, 'x', 'x', '1')", `${side}-${i}`);
  });
  process.send(i);
  await new Promise((r) => setImmediate(r));
}

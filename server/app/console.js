// What you type in the container's console: deckbeard new-password
import { connect } from "node:net";
const c = connect(process.env.DOOR || "/tmp/deckbeard.sock", () => c.write(`${process.argv.slice(2).join(" ") || "help"}\n`));
c.on("error", () => { console.log("Deckbeard isn't running yet. Try again in a moment, and look in the log if it doesn't help."); process.exitCode = 1; }).pipe(process.stdout);

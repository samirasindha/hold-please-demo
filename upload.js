// npm run upload: sends the library on this Mac to your online database, once.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { copyLibrary } from "./copy.js";

const file = process.env.DB_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), "library.db");
const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: authToken } = process.env;
const stop = (why) => { console.error(`\n${why}\n`); process.exit(1); };
if (!url || (!authToken && !url.startsWith("file:"))) stop("Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN to the .env file first.");
if (!fs.existsSync(file)) stop("There's no library.db here to send.");
const from = createClient({ url: `file:${file}` }), to = createClient({ url, authToken });
try {
  const has = await to.execute("SELECT COUNT(*) AS n FROM user_books").then((r) => r.rows[0].n, () => 0);
  if (has && !process.argv.includes("--replace")) stop(`Your online library already has ${has} books, so nothing was sent.\nTo copy this Mac's version over the top of it, run: npm run upload -- --replace`);
  console.log("\nSending your library. This takes a minute or two...");
  const n = await copyLibrary(from, to);
  const sent = (await to.execute("SELECT COUNT(*) AS n FROM user_books")).rows[0].n;
  if (sent < n.user_books) stop(`Only ${sent} of ${n.user_books} books arrived. Run it again with: npm run upload -- --replace`);
  console.log(`Done! ${sent} books are online.\n`);
} catch (e) { stop(`That didn't work: ${e.message}`); }

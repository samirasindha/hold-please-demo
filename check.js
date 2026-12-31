// npm run check                      tries one popular book in every library
// npm run check "Title" "Author"     tries any book
import { SOURCES } from "./libraries.js";
const book = { title: process.argv[2] || "The Correspondent", author: process.argv[3] || (process.argv[2] ? "" : "Virginia Evans") };
console.log(`\nLooking for "${book.title}"${book.author ? ` by ${book.author}` : ""}\n`);
for (const [name, look] of Object.values(SOURCES)) {
  try {
    const items = await look(book);
    console.log(`${name}: OK, ${items.length ? "" : "doesn't have it"}`);
    for (const i of items) console.log(`   ${i.ready ? "READY  " : "not now"} ${i.placeName}${i.library ? ` (${i.library})` : ""}, ${i.format}${i.call ? `, ${i.call}` : ""}${i.count != null ? `, ${i.count} of ${i.total} in` : ""}${i.due ? `, next due back ${i.due}` : ""}${!i.ready && i.waitDays ? `, about ${i.waitDays} days` : ""}`);
  } catch (e) { console.log(`${name}: PROBLEM, ${e.message}`); }
}
console.log();

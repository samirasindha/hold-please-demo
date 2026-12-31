import test from "node:test";
import assert from "node:assert/strict";
import { alike } from "../match.js";
import { ratingsByIsbn, details } from "../details.js";

const json = (o) => new Response(JSON.stringify(o));
const harpman = { id: "a", title: "I Who Have Never Known Men", author: "Jacqueline Harpman", isbn: "9781945492624" };

test("a translated book is the same book under either title", () => {
  assert.ok(alike(harpman, { title: "I Who Have Never Known Men", also: "Moi qui n'ai pas connu les hommes", author: "Jacqueline Harpman" }));
  assert.ok(alike({ ...harpman, title: "Moi qui n'ai pas connu les hommes" }, { title: "I Who Have Never Known Men", also: "Moi qui n'ai pas connu les hommes", author: "Jacqueline Harpman" }));
  assert.ok(alike(harpman, { title: harpman.title, author: "Jacqueline Harpman", people: "Jacqueline Harpman, Ros Schwartz" }));
  assert.ok(!alike({ title: "Matilda", author: "Roald Dahl" }, { title: "Matilda", author: "Mary Shelley" }));
});
test("ratings come back for the right ISBN", async () => {
  const got = await ratingsByIsbn([harpman, { id: "b", isbn: "9780000000000" }], async () => json({ docs: [{ isbn: ["9781945492624"], ratings_average: 4.346, ratings_count: 26 }] }));
  assert.deepEqual(got.get("a"), { from: "Open Library", stars: 4.3, count: 26 });
  assert.ok(!got.has("b"));
});
test("details finds a translated book by its English edition", async () => {
  const d = await details(harpman, async (u) => { const p = new URL(u).searchParams; if (u.includes("overdrive")) return json([]); if (!u.includes("search.json")) return json({ description: "A story." });
    return json({ docs: p.get("q") ? [{ key: "/works/OL102360W", title: "Moi qui n'ai pas connu les hommes", author_name: ["Jacqueline Harpman"], ratings_average: 4.3, ratings_count: 26, editions: { docs: [{ title: "I Who Have Never Known Men" }] } }] : [] }); });
  assert.equal(d.ratings[0].count, 26);
});

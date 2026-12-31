import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BOOKS, CATALOG } from "../demo/books.js";

test("the demo's sample books are complete, with no repeats", () => {
  const all = [...BOOKS, ...CATALOG];
  assert.equal(new Set(all.map((b) => b.id)).size, all.length);
  for (const b of all) assert.ok(b.title && b.author && b.pages && b.about && /^(L-?\d+|[AC]-?\d+(:\d+:\d\d)?|F\d+|P[1-4T]\.\w+\.\w+)( |$)/.test(b.has), b.title);
});
test("the demo never mentions a real library address", () => {
  for (const f of ["books.js", "backend.js"]) assert.ok(!/overdrive|libbyapp|biblionix|tlcdelivers|yourcloudlibrary/i.test(fs.readFileSync(new URL(`../demo/${f}`, import.meta.url), "utf8")), f);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFable } from "../public/fable.js";
const page = `Want to Read
598 books
·
Public
Books in this list
First Book
Ann One, Bo Two

A long description of the first book. It goes on for a while and has several sentences in it.

Dark
Moving
84, Second Road
Cy Three

Educational
Thought-provoking
Third: Vol. 1
Dee Four,Dee Four

A description of the third book.

Dark
Mysterious
Clubs
Explore
About
©2026 Fable Group Inc.
`;
test("reads titles, first authors and the list's status", () => {
  const r = readFable(page);
  assert.deepEqual(r.books, [{ title: "First Book", author: "Ann One", people: "Ann One, Bo Two", moods: ["Dark", "Moving"] }, { title: "84, Second Road", author: "Cy Three", people: "Cy Three", moods: ["Educational", "Thought-provoking"] }, { title: "Third: Vol. 1", author: "Dee Four", people: "Dee Four", moods: ["Dark", "Mysterious"] }]);
  assert.equal(r.status, "want_to_read"); assert.equal(r.total, 598);
  assert.equal(readFable(page.replace("Want to Read", "Finished")).status, "finished");
  assert.equal(readFable(page.replace("Want to Read", "Currently Reading")).status, "reading");
  assert.equal(readFable("just some words").books.length, 0);
});

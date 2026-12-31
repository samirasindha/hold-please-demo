// Reads the text you get by copying a Fable list page. Each book looks like:
//   Title
//   Author, Translator
//   (blank)
//   Description
//   (blank)
//   Mood tags, then straight into the next title
export function readFable(text) {
  let t = text.replace(/\r/g, "").replace(/\u00a0/g, " ");
  const start = t.search(/^\s*Books in this list\s*$/m);
  const name = (start >= 0 ? t.slice(0, start) : "").toLowerCase();
  if (start < 0) return { books: [], status: null, total: 0 };
  t = t.slice(start).replace(/^\s*Books in this list[^\n]*\n/, "").replace(/\n\s*Clubs\s*\n\s*Explore\s*\n[\s\S]*$/, "\n");
  const books = [], tagsSeen = new Set(["Dark", "Moving", "Feel-good", "Inspirational", "Thought-provoking", "Funny", "Mysterious", "Educational", "Adventurous", "Suspenseful", "Challenging"]);
  let last = null;
  for (const block of t.split(/\n[ \t]*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2 || lines.some((l) => l.length > 250)) continue; // a description
    const tags = lines.slice(0, -2);
    if (tags.some((l) => l.split(/\s+/).length > 3)) continue; // a description with line breaks
    const [title, people] = lines.slice(-2);
    tags.forEach((x) => tagsSeen.add(x));
    if (books.length) books.at(-1).moods = tags; // tags sit between a book and the next title
    const names = [...new Set(people.split(",").map((n) => n.trim()).filter(Boolean))];
    books.push({ title, author: names[0], people: names.join(", "), moods: [] });
    last = lines;
  }
  // The final book's mood tags have no title after them, so they can look like a book.
  if (last && last.every((l) => tagsSeen.has(l))) { books.pop(); if (books.length) books.at(-1).moods = last; }
  const status = /want to read|to read|tbr/.test(name) ? "want_to_read" : /finished|\bread\b|completed/.test(name) ? "finished" : /reading/.test(name) ? "reading" : null;
  return { books, status, total: Number((name.match(/([\d,]+)\s+books?/) || [])[1]?.replace(/,/g, "")) || 0 };
}

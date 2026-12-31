// What a book is about, and what readers thought of it.
//   Libby         the publisher's summary, and star ratings from library readers
//   Open Library  star ratings from its readers, and a summary if Libby has none
// Goodreads, Fable and Amazon don't share their ratings with other apps, so the
// app links to them instead of guessing a number.
import { sameTitle, sameAuthor, searchWords, searchName, mainTitle } from "./match.js";
import { KEYS } from "./libraries.js";

const THUNDER = "https://thunder.api.overdrive.com/v2";
const json = async (url, fetcher) => {
  const r = await fetcher(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  return r.json();
};

const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…", eacute: "é" };
const HYPE = /best-?sell|book club|finalist|longlist|shortlist|winner|award|best books? of|most anticipated|starred review|indie next|now a (major|netflix)|soon to be|editors.? (choice|pick)|good morning america|gma|also (by|available)|praise for/i;
// Blurbs open with prizes and quotes. Skip those and get to the story.
export function tidy(html = "") {
  const lines = String(html).replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(\w+);/g, (m, n) => ENTITY[n] || m)
    .split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const loud = (l) => { const a = l.replace(/[^A-Za-z]/g, ""); return a.length > 8 && a.replace(/[^A-Z]/g, "").length / a.length > 0.6; };
  const quote = (l) => /^["“'‘].*["”'’]\s*[-—–]+\s*\S/.test(l) || /^[-—–]\s*\S/.test(l);
  const story = lines.filter((l) => !loud(l) && !quote(l) && !(HYPE.test(l) && l.length < 220));
  const out = (story.join(" ").length > 80 ? story : lines).join("\n");
  if (out.length <= 1100) return out;
  const cut = out.slice(0, 1100), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "), cut.lastIndexOf(".\n"));
  return end > 400 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// Open Library ratings for up to 40 books in one request, by ISBN.
// Gives back a Map of book id to { stars, count }. Books it couldn't place are left out.
export async function ratingsByIsbn(books, fetcher = fetch) {
  const q = new URLSearchParams({ q: `isbn:(${books.map((b) => b.isbn).join(" OR ")})`, limit: 100, fields: "key,isbn,ratings_average,ratings_count" });
  const docs = (await json(`https://openlibrary.org/search.json?${q}`, fetcher)).docs || [], out = new Map();
  for (const b of books) {
    const d = docs.filter((x) => x.isbn?.includes(b.isbn)).sort((x, y) => (y.ratings_count || 0) - (x.ratings_count || 0))[0];
    if (d) out.set(b.id, { from: "Open Library", stars: Math.round((d.ratings_average || 0) * 10) / 10, count: d.ratings_count || 0 });
  }
  return out;
}

export async function details(book, fetcher = fetch) {
  const people = book.people || book.author || "", out = { summary: "", ratings: [], answered: 0 };
  const mine = (title, author) => sameTitle(book.title, title || "") && sameAuthor(people, author || "");
  await Promise.all([
    (async () => {
      const found = await json(`${THUNDER}/media/search?${KEYS}&query=${encodeURIComponent(searchWords(book.title, people))}`, fetcher);
      const hits = (Array.isArray(found) ? found : []).filter((i) => ["ebook", "audiobook"].includes(i.type?.id) && mine(i.title, (i.creators || []).map((c) => c.name).join(" ; ") || i.firstCreatorName));
      const rated = hits.filter((i) => i.starRating && i.starRatingCount), n = rated.reduce((s, i) => s + i.starRatingCount, 0);
      if (n) out.ratings.push({ from: "Libby", stars: Math.round((rated.reduce((s, i) => s + i.starRating * i.starRatingCount, 0) / n) * 10) / 10, count: n });
      if (hits.length) {
        const best = hits.find((i) => i.type.id === "ebook") || hits[0], full = await json(`${THUNDER}/media/${encodeURIComponent(best.id)}`, fetcher);
        out.libby = tidy(full.fullDescription || full.description || full.shortDescription || "");
      }
      out.answered++;
    })().catch(() => {}),
    (async () => {
      const last = searchName(book.author), plain = mainTitle(book.title).replace(/['’‘.]/g, "");
      const look = async (by) => {
      const q = new URLSearchParams({ ...by, limit: 20, lang: "en", fields: "key,title,author_name,ratings_average,ratings_count,edition_count,number_of_pages_median,editions,editions.title" });
      return ((await json(`https://openlibrary.org/search.json?${q}`, fetcher)).docs || []).filter((d) => [d.title, d.editions?.docs?.[0]?.title].some((t) => t && mine(t, (d.author_name || []).join(" ; ")))).sort((a, b) => (b.ratings_count || 0) - (a.ratings_count || 0) || (b.edition_count || 0) - (a.edition_count || 0));
      };
      // The title search misses translated books, which are filed under their original title.
      let docs = await look({ title: plain, ...(last && { author: last }) });
      if (!docs.length) docs = await look({ q: [plain, last].filter(Boolean).join(" ") });
      const d = docs[0];
      if (d?.ratings_count) out.ratings.push({ from: "Open Library", stars: Math.round(d.ratings_average * 10) / 10, count: d.ratings_count });
      out.pages = docs.find((x) => x.number_of_pages_median > 10)?.number_of_pages_median || null;
      if (d) { const w = await json(`https://openlibrary.org${d.key}.json`, fetcher); out.open = tidy(typeof w.description === "string" ? w.description : w.description?.value || ""); }
      out.answered++;
    })().catch(() => {}),
  ]);
  out.summary = out.libby || out.open || "";
  out.ratings.sort((a, b) => b.count - a.count);
  return out;
}

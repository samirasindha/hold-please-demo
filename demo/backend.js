// The demo's stand-in for server.js. It answers the same /api addresses from the
// sample list, inside the visitor's own browser. Nothing is sent anywhere, and the
// page's security rule (connect-src 'none') blocks it from calling a library at all.
import { BOOKS, CATALOG } from "./books.js";
import { alike, clean, mainTitle, sameAuthor } from "./match.js";

const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY).toISOString(), pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const BRANCH = { 1: ["waco-1", "Central"], 2: ["waco-2", "East Waco"], 3: ["waco-3", "South Waco"], 4: ["waco-4", "West Waco"], T: ["town", "Town library"] };
const SHELF = { SF: "Science Fiction", MYS: "Mystery", FIC: "Fiction", YA: "Young Adult", JFIC: "Junior Fiction" };
const LINK = "https://example.com/borrow"; // caught below, so it never opens

// "L2 A-21 P1.FIC.JACKSON" -> the same list of copies the real lookups give
function copies(b) {
  const items = (b.has || "").split(" ").filter(Boolean).map((code, n) => {
    const kind = code[0], rest = code.slice(1);
    if (kind === "P") { const [at, section, name] = rest.split("."), [place, placeName] = BRANCH[at]; return { place, placeName, format: "print", ready: true, count: 1, total: 1, call: `${section} ${name}`, shelf: SHELF[section] || "Nonfiction", url: LINK }; }
    if (kind === "F") return { place: "free", placeName: "Project Gutenberg", format: "ebook", ready: true, count: null, total: null, waitDays: 0, kobo: true, url: `https://www.gutenberg.org/ebooks/${rest}` };
    const [amount, ...time] = rest.split(":"), wait = amount.startsWith("-"), audio = kind === "A", cloud = kind === "C";
    return { place: cloud ? "cloud" : "libby", placeName: cloud ? "cloudLibrary" : "Libby", library: cloud ? "Waco" : ["Houston", "Seattle"][(b.title.length + n) % 2], format: audio ? "audiobook" : "ebook",
      ready: !wait, count: wait ? 0 : +amount, total: wait ? 4 : +amount + 2, waitDays: wait ? +amount.slice(1) : 0, holds: wait ? +amount.slice(1) : 0, kobo: !audio, length: time.length ? time.join(":") : null, url: LINK };
  });
  return { checkedAt: new Date().toISOString(), items, problems: [], holds: b.holds || 0, v: 4 };
}
const cover = (b) => (b.cover ? `https://covers.openlibrary.org/b/id/${b.cover}-M.jpg` : null);
const row = (b, i = 0) => ({
  id: b.id, title: b.title, author: b.author, people: b.author, also: b.also, cover_url: cover(b), year: b.year, pages: b.pages, isbn: null, genres: b.genres || [], description: b.about || "",
  ratings: b.stars ? [{ from: "Open Library", stars: b.stars, count: b.count }] : [], rated_at: ago(1), detailed_at: ago(1),
  status: b.status || "want_to_read", owned: b.owned ? 1 : 0, worthy: b.worthy ? 1 : 0, watching: b.watching ? 1 : 0, due_at: b.due ? ago(-b.due).slice(0, 10) : null,
  progress: b.progress || 0, total_pages: b.pages || 0, added_at: ago(i + 1), finished_at: b.done ? ago(b.done) : null, rating: b.rating || null, review_text: b.review || null,
  loan_id: null, snoozed_until: null, availability: copies(b),
});

// Changes last until the tab closes. "Start over" brings the sample list back.
const KEEP = "hold-please-demo";
let books;
const fresh = () => {
  books = BOOKS.map(row);
  const came = books.find((b) => b.watching); // one book on the waiting list has just come in
  if (came) { const i = came.availability.items.find((x) => x.place === "libby" && x.format === "ebook"); Object.assign(i, { ready: true, count: 1, waitDays: 0 }); }
};
try { books = JSON.parse(sessionStorage.getItem(KEEP)); } catch { /* start fresh */ }
if (!Array.isArray(books)) fresh();
for (const b of books) if (b.availability) b.availability.checkedAt = new Date().toISOString();
const save = () => { try { sessionStorage.setItem(KEEP, JSON.stringify(books)); } catch { /* private window */ } };

const no = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
const find = (id) => books.find((b) => b.id === id) || no("That book isn't in your library.");
const known = (b) => [...BOOKS, ...CATALOG].find((x) => x.id === b.id) || [...BOOKS, ...CATALOG].find((x) => alike(x, b));
const words = (s) => clean(s).split(" ").filter(Boolean);

function search(p) {
  const title = p.get("title") || "", author = p.get("author") || "", q = p.get("q") || "";
  const hits = [...BOOKS, ...CATALOG].map((b) => {
    if (title || author) return [b, (title ? words(title).every((w) => words(`${b.title} ${b.also || ""}`).includes(w)) : true) && (author ? sameAuthor(author, b.author) : true) ? 1 : 0];
    const all = words(`${b.title} ${b.also || ""} ${b.author}`), typed = words(q), n = typed.filter((w) => all.some((x) => x.startsWith(w))).length;
    return [b, typed.length && n === typed.length ? 1 + (clean(mainTitle(b.title)) === clean(q)) : 0];
  });
  return hits.filter((h) => h[1]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([b]) => ({ id: b.id, title: b.title, also: b.also, author: b.author, cover_url: cover(b), year: b.year, pages: b.pages, isbn: null }));
}
function add({ book: b = {}, status = "want_to_read", owned }) {
  if (!b.title) no("That book is missing a title.");
  const have = books.find((x) => x.id === b.id) || books.find((x) => alike(x, b));
  if (have) {
    const was = { status: have.status, worthy: !!have.worthy }, moved = !!owned && !have.owned;
    if (owned) { have.owned = 1; have.worthy = 0; if (status === "finished" && have.status !== "finished") Object.assign(have, { status, finished_at: ago(0) }); }
    return { id: have.id, title: have.title, already: true, moved, was };
  }
  const base = known(b) || { id: b.id || `own-${Date.now()}`, title: b.title, author: b.author || "Unknown" };
  books.unshift({ ...row(base), status, owned: owned ? 1 : 0, worthy: 0, watching: 0, due_at: null, progress: 0, rating: null, review_text: null, added_at: ago(0), finished_at: status === "finished" ? ago(0) : null });
  return { id: base.id, title: base.title };
}
function change(b, c) {
  const at = c.progress ?? b.progress, of = c.total_pages ?? b.total_pages, last = c.progress && of && at >= of && (c.status ?? b.status) === "reading";
  if (last) c.status = "finished";
  if (c.status !== undefined) { if (c.status === "finished" && b.status !== "finished") b.finished_at = ago(0); if (c.status !== "finished") b.finished_at = null; if (c.status !== "want_to_read") c.watching = false; b.status = c.status; }
  if (c.owned) c.worthy = false;
  for (const k of ["owned", "worthy", "watching"]) if (c[k] !== undefined) b[k] = c[k] ? 1 : 0;
  for (const k of ["due_at", "review_text", "rating"]) if (c[k] !== undefined) b[k] = c[k] || null;
  for (const k of ["progress", "total_pages"]) if (c[k] !== undefined) b[k] = parseInt(c[k], 10) || 0;
  if (c.cover !== undefined) b.cover_url = c.cover;
  return { ok: true, finished: !!last };
}
function bring({ books: list = [], preview }) {
  const news = []; let updated = 0, skipped = 0;
  list.forEach((n, i) => {
    if (!n.title) return skipped++;
    const old = books.find((x) => alike(x, n)), forward = ["want_to_read", "reading", "finished"];
    if (!old) { news.push(i); if (!preview) { add({ book: n, status: n.status }); Object.assign(books[0], { rating: +n.rating || null, review_text: n.review || null, finished_at: n.date_read || books[0].finished_at }); } return; }
    const moves = forward.indexOf(n.status) > forward.indexOf(old.status), rates = +n.rating && !old.rating;
    if (!moves && !rates) return skipped++;
    updated++; if (!preview) { if (moves) change(old, { status: n.status }); if (rates) old.rating = +n.rating; }
  });
  return preview ? { news, updated, skipped } : { imported: news.length, updated, skipped };
}
const IDLE = { running: false, left: 0, note: "" };
let removed = null;
async function answer(method, url, c) {
  const { pathname, searchParams } = new URL(url, location.href), path = pathname.slice(pathname.indexOf("/api/") + 5), [what, raw, act] = path.split("/"), id = raw && decodeURIComponent(raw);
  if (what === "library" && !id) return method === "POST" ? add(c) : [...books].sort((a, b) => b.added_at.localeCompare(a.added_at));
  if (what === "library" && act === "restore") { if (removed?.id === id) books.push(removed); return { ok: true }; }
  if (what === "library" && act === "snooze") { find(id).snoozed_until = ago(-5); return { ok: true }; }
  if (what === "library" && method === "DELETE") { removed = find(id); books = books.filter((b) => b !== removed); return { removed: { book_id: id } }; }
  if (what === "library") return change(find(id), c);
  if (what === "search") { await pause(350); return search(searchParams); }
  if (what === "availability") { await pause(600); return c.id ? (find(c.id).availability = { ...find(c.id).availability, checkedAt: new Date().toISOString() }) : copies(known(c) || { title: c.title }); }
  if (what === "cover") { const b = find(c.id); return { cover_url: b.cover_url, pages: b.pages || 0, year: b.year }; }
  if (what === "details") { const b = find(c.id); return { description: b.description, ratings: b.ratings, pages: b.pages, detailed_at: b.detailed_at }; }
  if (what === "shelve") { for (const x of c.ids) change(find(x), c.owned ? { owned: true } : { owned: false, worthy: true }); return { ok: true }; }
  if (what === "import") return bring(c);
  if (what === "checkup") return IDLE;
  return {};
}
window.fetch = async (url, o = {}) => {
  let data, status = 200;
  try { data = structuredClone(await answer(o.method || "GET", String(url), o.body ? JSON.parse(o.body) : {})); save(); } catch (e) { status = e.status || 500; data = { error: e.message }; }
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
};

// ---------- What a visitor sees ----------
let timer;
const say = (text) => { const t = document.getElementById("toast"); t.textContent = text; clearTimeout(timer);
  // An open book page covers everything else, so lift the message above it
  t.popover = "manual"; t.style.cssText = "margin:0;top:auto;right:auto"; if (t.matches(":popover-open")) t.hidePopover(); t.showPopover(); timer = setTimeout(() => { if (t.textContent === text) t.textContent = ""; }, 4000); };
document.addEventListener("click", (e) => {
  const a = e.target.closest("a"); if (!a) return;
  if (a.href.startsWith(LINK)) { e.preventDefault(); say("In the real app, this opens the book at the library"); }
  if (a.getAttribute("href") === "/api/export.csv") {
    e.preventDefault();
    const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@\t])/, "'$1").replace(/"/g, '""')}"`, shelf = { want_to_read: "to-read", reading: "currently-reading", finished: "read", dropped: "did-not-finish" };
    const csv = ["Title,Author,My Rating,Date Read,Exclusive Shelf", ...books.map((b) => [b.title, b.author, b.rating || 0, (b.finished_at || "").slice(0, 10).replaceAll("-", "/"), shelf[b.status]].map(cell).join(","))].join("\n");
    const d = document.createElement("a"); d.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); d.download = "hold-please-demo.csv"; d.click();
  }
});
document.getElementById("demo-reset").onclick = () => { try { sessionStorage.removeItem(KEEP); for (const k of ["seen", "at-tonight", "at-listen", "at-take", "both", "top", "kobo", "branch"]) localStorage.removeItem(k); } catch { /* nothing saved */ } location.hash = "home"; location.reload(); };

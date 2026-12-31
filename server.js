import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { checkEverywhere, SOURCES, AUDIO, libbyCovers } from "./libraries.js";
import zlib from "node:zlib";
import { copyLibrary } from "./copy.js";
import { details, ratingsByIsbn } from "./details.js";
import { mainTitle, bookKey, sameTitle, sameAuthor, searchName, clean, alike } from "./match.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1"); // Render sets RENDER when it runs online
const REMOTE = process.env.TURSO_DATABASE_URL;
const PASSCODE = process.env.APP_PASSCODE || "";
if (REMOTE && !PASSCODE) {
  console.error("Set APP_PASSCODE before running this online, so only you can open your library.");
  process.exit(1);
}

// First run: start from the old library if one is in the folder above.
const file = process.env.DB_FILE || path.join(here, "library.db");
if (!REMOTE && !fs.existsSync(file)) {
  const old = path.join(here, "..", "library.db");
  if (!process.env.DB_FILE && fs.existsSync(old)) { fs.copyFileSync(old, file); console.log("Copied your books over from the old app."); }
}
const db = createClient(REMOTE ? { url: REMOTE, authToken: process.env.TURSO_AUTH_TOKEN } : { url: `file:${file}` });
const all = async (sql, args = []) => (await db.execute({ sql, args })).rows.map((r) => ({ ...r }));
const one = async (sql, args) => (await all(sql, args))[0];
const run = (sql, args = []) => db.execute({ sql, args });

await db.executeMultiple(`
  CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT, cover_url TEXT, description TEXT, year INTEGER, isbn TEXT);
  CREATE TABLE IF NOT EXISTS user_books (
    id INTEGER PRIMARY KEY AUTOINCREMENT, book_id TEXT NOT NULL,
    status TEXT CHECK(status IN ('want_to_read','reading','finished')) DEFAULT 'want_to_read',
    owned INTEGER DEFAULT 1, progress INTEGER DEFAULT 0, total_pages INTEGER DEFAULT 0,
    added_at TEXT DEFAULT (datetime('now')), FOREIGN KEY (book_id) REFERENCES books(id));
  CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id TEXT NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5), review_text TEXT, created_at TEXT DEFAULT (datetime('now')), FOREIGN KEY (book_id) REFERENCES books(id));
  CREATE TABLE IF NOT EXISTS loans (id INTEGER PRIMARY KEY AUTOINCREMENT, book_id TEXT NOT NULL, borrower_name TEXT NOT NULL, borrower_contact TEXT, loaned_at TEXT DEFAULT (datetime('now')), due_date TEXT, returned_at TEXT, notes TEXT, FOREIGN KEY (book_id) REFERENCES books(id));
  CREATE TABLE IF NOT EXISTS reading_goals (id INTEGER PRIMARY KEY AUTOINCREMENT, year INTEGER UNIQUE NOT NULL, goal INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS availability (book_id TEXT PRIMARY KEY, payload TEXT NOT NULL, checked_at TEXT NOT NULL);
`);
const cols = (await all("PRAGMA table_info(user_books)")).map((c) => c.name);
if (!cols.includes("owned")) await run("ALTER TABLE user_books ADD COLUMN owned INTEGER DEFAULT 1");
if (!cols.includes("worthy")) await run("ALTER TABLE user_books ADD COLUMN worthy INTEGER DEFAULT 0"); // loved it, wants to buy a copy
if (!cols.includes("watching")) await run("ALTER TABLE user_books ADD COLUMN watching INTEGER DEFAULT 0"); // "tell me when it's in"
if (!cols.includes("due_at")) await run("ALTER TABLE user_books ADD COLUMN due_at TEXT"); // when it goes back to the library
if (!cols.includes("dropped")) await run("ALTER TABLE user_books ADD COLUMN dropped INTEGER DEFAULT 0"); // started it, didn't finish
for (const t of ["user_books", "reviews", "loans"]) await run(`CREATE INDEX IF NOT EXISTS ${t}_book ON ${t} (book_id)`);
if (!cols.includes("finished_at")) {
  await run("ALTER TABLE user_books ADD COLUMN finished_at TEXT");
  await run("UPDATE user_books SET finished_at = added_at WHERE status = 'finished'");
}

const bookCols = (await all("PRAGMA table_info(books)")).map((c) => c.name);
if (!bookCols.includes("genres")) await run("ALTER TABLE books ADD COLUMN genres TEXT"); // moods and genres, as a JSON list
if (!bookCols.includes("pages")) await run("ALTER TABLE books ADD COLUMN pages INTEGER"); // how long it is, for sorting
if (!bookCols.includes("ratings")) await run("ALTER TABLE books ADD COLUMN ratings TEXT"); // reader ratings, as a JSON list
if (!bookCols.includes("detailed_at")) await run("ALTER TABLE books ADD COLUMN detailed_at TEXT");
if (!bookCols.includes("rated_at")) await run("ALTER TABLE books ADD COLUMN rated_at TEXT"); // when Open Library was last asked for its rating
if (!bookCols.includes("people")) await run("ALTER TABLE books ADD COLUMN people TEXT"); // everyone credited, for matching

await run("CREATE TABLE IF NOT EXISTS snoozes (book_id TEXT PRIMARY KEY, until TEXT NOT NULL)");
const list = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
async function addGenres(id, more) {
  if (!more?.length) return;
  const row = await one("SELECT genres FROM books WHERE id = ?", [id]);
  const all = [...new Set([...list(row?.genres), ...more.map((g) => String(g).slice(0, 40))])].slice(0, 25);
  await run("UPDATE books SET genres = ? WHERE id = ?", [JSON.stringify(all), id]);
}

// One rating per place. A newer one replaces the older one from the same place.
const merge = (old, more) => [...list(old).filter((r) => !more.some((m) => m.from === r.from)), ...more].filter((r) => r.stars > 0).sort((a, b) => (b.count || 0) - (a.count || 0));

// ---------- A copy of your library every day ----------
if (!process.env.RENDER) {
  try {
    const dir = path.join(path.dirname(file), "backups"), today = new Date().toLocaleDateString("en-CA");
    fs.mkdirSync(dir, { recursive: true });
    const copy = path.join(dir, `library-${today}.db`);
    if (!fs.existsSync(copy)) {
      if (!REMOTE) await run(`VACUUM INTO '${copy.replaceAll("'", "''")}'`);
      else { const half = `${copy}.part`; fs.rmSync(half, { force: true }); const to = createClient({ url: `file:${half}` }); await copyLibrary(db, to); to.close(); fs.renameSync(half, copy); }
    }
    for (const old of fs.readdirSync(dir).filter((f) => /^library-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -14)) fs.unlinkSync(path.join(dir, old));
  } catch (e) { console.log("Couldn't make today's backup:", e.message); }
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; " +
    "font-src 'self'; img-src 'self' data: https://books.google.com https://covers.openlibrary.org https://archive.org https://*.archive.org https://*.od-cdn.com https://images.yourcloudlibrary.com; " +
    "connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});
app.use(express.json({ limit: "5mb" }));

// ---------- Passcode (only when APP_PASSCODE is set) ----------
const sign = () => crypto.createHmac("sha256", PASSCODE).update("dewey").digest("hex");
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());
const signedIn = (req) => !PASSCODE || same((req.headers.cookie || "").match(/(?:^|; )dewey=([a-f0-9]+)/)?.[1] || "", sign());
const tries = [];
app.post("/api/unlock", (req, res) => {
  const now = Date.now();
  while (tries.length && now - tries[0] > 15 * 60e3) tries.shift();
  if (tries.length >= 10) return res.status(429).json({ error: "Too many tries. Wait 15 minutes." });
  if (!PASSCODE || !same(String(req.body?.passcode || ""), PASSCODE)) { tries.push(now); return res.status(401).json({ error: "That's not the passcode." }); }
  res.setHeader("Set-Cookie", `dewey=${sign()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=15552000${req.secure ? "; Secure" : ""}`);
  res.json({ ok: true });
});
app.use("/api", (req, res, next) => (signedIn(req) ? next() : res.status(401).json({ error: "locked" })));
app.get("/match.js", (req, res) => res.sendFile(path.join(here, "match.js"))); // the page compares books the same way the server does
app.use(express.static(path.join(here, "public")));

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e.status) return res.status(e.status).json({ error: e.message });
  console.error(e); res.status(500).json({ error: "Something went wrong on the server." });
});
const fail = (status, message) => Object.assign(new Error(message), { status });
const text = (v, max = 500) => (v == null ? null : String(v).trim().slice(0, max) || null);
const whole = (v) => { const n = parseInt(v); return Number.isFinite(n) && n >= 0 ? n : null; };
const starsOf = (v) => { const n = Math.round(parseFloat(v) * 4) / 4; return n >= 1 && n <= 5 ? n : null; }; // Fable gives quarter stars
const STATUS = ["want_to_read", "reading", "finished"];

// ---------- Finding books to add ----------
const isbnOf = (ids = []) => (ids.find((i) => i.type === "ISBN_13") || ids.find((i) => i.type === "ISBN_10"))?.identifier || null;
async function google(q, max) {
  const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${max}&printType=books`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Google Books ${r.status}`);
  return ((await r.json()).items || []).map(({ id, volumeInfo: v }) => ({
    id, title: v.title || "Untitled", language: v.language, author: v.authors?.[0] || "Unknown", pages: v.pageCount || null,
    cover_url: v.imageLinks?.thumbnail?.replace("http://", "https://") || null, year: parseInt(v.publishedDate) || null, isbn: isbnOf(v.industryIdentifiers),
  }));
}
async function openLibrary(q, max) {
  const by = typeof q === "string" ? { q } : q; // or { title, author }, which is stricter
  const r = await fetch(`https://openlibrary.org/search.json?${new URLSearchParams(by)}&limit=${max}&lang=en&fields=key,title,author_name,first_publish_year,cover_i,number_of_pages_median,editions,editions.title,editions.language,editions.cover_i`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Open Library ${r.status}`);
  return ((await r.json()).docs || []).map((d) => {
    // Open Library files a translated book under its original title, so use the English edition's.
    const ed = d.editions?.docs?.[0], english = ed?.language?.includes("eng") && ed.title && clean(ed.title) !== clean(d.title) ? ed : null;
    const cover = english?.cover_i || d.cover_i;
    return {
    id: d.key.split("/").pop(), title: english?.title || d.title, also: english ? d.title : undefined, author: d.author_name?.[0] || "Unknown", pages: d.number_of_pages_median || null,
    cover_url: cover ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : null, year: d.first_publish_year || null, isbn: null,
  }; });
}
// Books about the book: summaries, study guides, blank notebooks
const ABOUT = /^(summary|analysis|study guide|a guide|workbook|sparknotes|cliffs ?notes|conversation starters|quicklet|trivia|notebook|review)\b|\b(study guide|sparknotes|bookrags|supersummary|lesson plans?)\b/i;
app.get("/api/search", wrap(async (req, res) => {
  const title = text(req.query.title, 200), author = text(req.query.author, 200), q = [title, author].filter(Boolean).join(" ") || text(req.query.q, 200);
  if (!q) return res.json([]);
  const isbn = q.replace(/[-\s]/g, ""), isIsbn = /^(\d{9}[\dXx]|\d{13})$/.test(isbn), exact = !isIsbn && (title || author);
  const g = isIsbn ? `isbn:${isbn}` : exact ? [title && `intitle:"${title}"`, author && `inauthor:"${author}"`].filter(Boolean).join(" ") : q;
  const o = isIsbn ? `isbn:${isbn}` : exact && !title ? { author } : q; // its title search misses translated titles, so search everything
  const [a, b] = await Promise.allSettled([google(g, 12), openLibrary(o, 12)]);
  if (a.status === "rejected" && b.status === "rejected") throw fail(502, "Couldn't reach Google Books or Open Library. Try again in a minute.");
  if (isIsbn) return res.json([...(a.value || []), ...(b.value || [])].slice(0, 1));
  // The title you typed first, then English books, then the rest.
  const typed = clean(title || q).replace(/^(the|a|an) /, "");
  const points = (x) => {
    const t = clean(mainTitle(x.title)).replace(/^(the|a|an) /, "");
    let n = t === typed ? 6 : typed.startsWith(`${t} `) && typed.slice(t.length).trim().split(" ").some((w) => w.length > 2 && ` ${clean(x.author)} `.includes(` ${w} `)) ? 6 : t.startsWith(typed) ? 2 : 0;
    if (ABOUT.test(x.title) && !ABOUT.test(q)) n -= 5;
    if (x.language && x.language !== "en") n -= 1;
    if (x.cover_url) n += 0.5;
    return n;
  };
  const seen = new Set(), found = [];
  for (const x of [...(a.value || []), ...(b.value || [])]) {
    const k = bookKey(x), twin = found.find((f) => bookKey(f) === k);
    if (twin) { twin.also ||= x.also; twin.cover_url ||= x.cover_url; twin.pages ||= x.pages; continue; }
    if (!seen.has(k)) { seen.add(k); found.push(x); }
  }
  res.json(found.map((x) => [x, points(x)]).sort((x, y) => y[1] - x[1]).map(([x]) => { delete x.language; return x; }).slice(0, 12));
}));

// ---------- Your library ----------
const shape = (b) => {
  let availability = null;
  try { availability = b.payload ? JSON.parse(b.payload) : null; } catch { /* check again */ }
  delete b.payload;
  if (availability) {
    delete availability.genres;
    availability.items = availability.items.filter((i) => ["libby", "cloud", "free"].includes(i.place) || !(i.format === "audiobook" || AUDIO.test(`${i.shelf || ""} ${i.call || ""}`)));
  }
  if (b.dropped) b.status = "dropped"; // saved as its own mark, because the old database only allows three
  return { ...b, genres: list(b.genres), ratings: list(b.ratings), availability };
};
const LIST = `
  SELECT b.*, ub.status, ub.owned, ub.worthy, ub.watching, ub.due_at, ub.dropped, ub.progress, ub.total_pages, ub.added_at, ub.finished_at,
         (SELECT rating FROM reviews WHERE book_id = b.id ORDER BY id DESC LIMIT 1) AS rating,
         (SELECT review_text FROM reviews WHERE book_id = b.id ORDER BY id DESC LIMIT 1) AS review_text,
         l.id AS loan_id, l.borrower_name, l.borrower_contact, l.loaned_at, l.due_date, l.notes AS loan_notes, a.payload, s.until AS snoozed_until
  FROM user_books ub JOIN books b ON b.id = ub.book_id
  LEFT JOIN loans l ON l.id = (SELECT id FROM loans WHERE book_id = b.id AND returned_at IS NULL ORDER BY id DESC LIMIT 1)
  LEFT JOIN availability a ON a.book_id = b.id
  LEFT JOIN snoozes s ON s.book_id = b.id`;
app.get("/api/library", wrap(async (req, res) => {
  const body = JSON.stringify((await all(`${LIST} ORDER BY ub.added_at DESC, ub.id DESC`)).map(shape));
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (!/\bgzip\b/.test(req.headers["accept-encoding"] || "")) return res.send(body);
  res.setHeader("Content-Encoding", "gzip"); // much quicker on a phone
  res.end(await new Promise((ok, no) => zlib.gzip(body, (e, z) => (e ? no(e) : ok(z)))));
}));

const byHand = (b) => `own-${crypto.createHash("sha1").update(bookKey(b)).digest("hex").slice(0, 16)}`; // typed in, so no catalog gave it an id
app.post("/api/library", wrap(async (req, res) => {
  const b = req.body?.book || {};
  const title = text(b.title), id = text(b.id, 100) || byHand({ title: title || "", author: text(b.author) || "" }), status = req.body.status || "want_to_read";
  if (!title || !STATUS.includes(status)) throw fail(400, "That book is missing a title.");
  const have = (await all("SELECT b.id, b.title, b.author, b.people FROM user_books ub JOIN books b ON b.id = ub.book_id")).find((x) => x.id === id || alike(x, b));
  if (have) {
    // Already on the list, and now it's on the shelf at home too.
    const old = await one("SELECT status, owned, worthy, dropped FROM user_books WHERE book_id = ?", [have.id]);
    if (req.body.owned) await run("UPDATE user_books SET owned = 1, worthy = 0 WHERE book_id = ?", [have.id]);
    if (req.body.owned && status === "finished" && old.status !== "finished") await run("UPDATE user_books SET status = 'finished', finished_at = ? WHERE book_id = ?", [new Date().toISOString(), have.id]);
    return res.json({ id: have.id, title: have.title, already: true, moved: !!req.body.owned && !old.owned, was: { status: old.dropped ? "dropped" : old.status, worthy: !!old.worthy } });
  }
  await run("INSERT OR IGNORE INTO books (id, title, author, cover_url, year, isbn, pages) VALUES (?,?,?,?,?,?,?)", [id, title, text(b.author) || "Unknown", text(b.cover_url, 1000), whole(b.year), text(b.isbn, 20), whole(b.pages) || null]);
  await run("UPDATE books SET cover_url = COALESCE(cover_url, ?), isbn = COALESCE(isbn, ?) WHERE id = ?", [text(b.cover_url, 1000), text(b.isbn, 20), id]);
  await run("INSERT INTO user_books (book_id, status, owned, total_pages, finished_at) VALUES (?,?,?,?,?)", [id, status, req.body.owned ? 1 : 0, whole(b.pages) || 0, status === "finished" ? new Date().toISOString() : null]);
  res.json({ id, title });
}));

app.patch("/api/library/:id", wrap(async (req, res) => {
  const id = req.params.id, b = req.body || {};
  const now = await one("SELECT status, progress, total_pages FROM user_books WHERE book_id = ?", [id]);
  if (!now) throw fail(404, "That book isn't in your library.");
  // "Didn't finish" goes back to the list with a mark, so he never suggests it again.
  const dropped = b.status === "dropped"; if (dropped) b.status = "want_to_read";
  // Reaching the last page finishes the book by itself.
  const at = whole(b.progress), of = b.total_pages !== undefined ? whole(b.total_pages) : now.total_pages;
  const lastPage = at && of && at >= of && (b.status ?? now.status) === "reading" && now.status !== "finished";
  if (lastPage) b.status = "finished";
  const sets = [], args = [];
  const put = (c, v) => { sets.push(`${c} = ?`); args.push(v); };
  if (b.status !== undefined) {
    if (!STATUS.includes(b.status)) throw fail(400, "Unknown status.");
    put("status", b.status); put("dropped", dropped ? 1 : 0);
    if (dropped || b.status !== "want_to_read") b.watching = 0;
    if (b.status === "finished" && now.status !== "finished") put("finished_at", new Date().toISOString());
    if (b.status !== "finished") put("finished_at", null);
  }
  if (b.cover !== undefined) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.cover) || b.cover.length > 300000) throw fail(400, "That picture didn't work. Try a different one.");
    await run("UPDATE books SET cover_url = ? WHERE id = ?", [b.cover, id]);
  }
  if (b.watching !== undefined) put("watching", b.watching ? 1 : 0);
  if (b.due_at !== undefined) {
    if (b.due_at && !/^\d{4}-\d\d-\d\d$/.test(b.due_at)) throw fail(400, "That date didn't work.");
    put("due_at", b.due_at || null);
  }
  if (b.owned) b.worthy = 0; // bought it
  if (b.owned !== undefined) put("owned", b.owned ? 1 : 0);
  if (b.worthy !== undefined) put("worthy", b.worthy ? 1 : 0);
  if (b.progress !== undefined) put("progress", whole(b.progress) || 0);
  if (b.total_pages !== undefined) put("total_pages", whole(b.total_pages) || 0);
  if (sets.length) await run(`UPDATE user_books SET ${sets.join(", ")} WHERE book_id = ?`, [...args, id]);
  if (b.rating !== undefined || b.review_text !== undefined) {
    const old = await one("SELECT rating, review_text FROM reviews WHERE book_id = ? ORDER BY id DESC LIMIT 1", [id]);
    const rating = b.rating !== undefined ? starsOf(b.rating) : old?.rating ?? null;
    const review = b.review_text !== undefined ? text(b.review_text, 10000) : old?.review_text ?? null;
    await run("DELETE FROM reviews WHERE book_id = ?", [id]);
    if (rating || review) await run("INSERT INTO reviews (book_id, rating, review_text) VALUES (?,?,?)", [id, rating, review]);
  }
  res.json({ ok: true, finished: !!lastPage });
}));

// Removing keeps the book's row, review and loan history, so undo restores it.
app.delete("/api/library/:id", wrap(async (req, res) => {
  const row = await one("SELECT * FROM user_books WHERE book_id = ?", [req.params.id]);
  await run("DELETE FROM user_books WHERE book_id = ?", [req.params.id]);
  res.json({ removed: row || null });
}));
app.post("/api/library/:id/restore", wrap(async (req, res) => {
  const r = req.body || {}, id = req.params.id;
  if (!(await one("SELECT id FROM books WHERE id = ?", [id])) || !STATUS.includes(r.status)) throw fail(400, "Couldn't bring that book back.");
  if (!(await one("SELECT id FROM user_books WHERE book_id = ?", [id])))
    await run("INSERT INTO user_books (book_id, status, owned, worthy, watching, dropped, due_at, progress, total_pages, added_at, finished_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", [id, r.status, r.owned ? 1 : 0, r.worthy ? 1 : 0, r.watching ? 1 : 0, r.dropped ? 1 : 0, text(r.due_at, 10), whole(r.progress) || 0, whole(r.total_pages) || 0, text(r.added_at, 40) || new Date().toISOString(), text(r.finished_at, 40)]);
  res.json({ ok: true });
}));

// Several books at once: "I own these" or "I want to buy these"
app.post("/api/shelve", wrap(async (req, res) => {
  const { ids, owned } = req.body || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 2000) throw fail(400, "Pick at least one book.");
  await db.batch(ids.map((id) => ({ sql: "UPDATE user_books SET owned = ?, worthy = ? WHERE book_id = ?", args: [owned ? 1 : 0, owned ? 0 : 1, String(id)] })), "write");
  res.json({ ok: true });
}));

// An Amazon wish list, kept in .env so the link never ends up in the code
const WISHLIST = /^https:\/\/www\.amazon\.com\/hz\/wishlist\/ls\/\w+$/.test(process.env.AMAZON_WISHLIST || "") ? process.env.AMAZON_WISHLIST : "";
app.get("/api/wishlist", (req, res) => res.json({ url: WISHLIST }));

// "Not tonight": he won't suggest it again for a few days.
app.post("/api/library/:id/snooze", wrap(async (req, res) => {
  await run("INSERT OR REPLACE INTO snoozes (book_id, until) VALUES (?,?)", [req.params.id, new Date(Date.now() + 5 * 864e5).toISOString()]);
  res.json({ ok: true });
}));

// Add preview: true to find out what would happen without changing anything.
app.post("/api/import/goodreads", wrap(async (req, res) => {
  const books = req.body?.books, preview = !!req.body?.preview;
  if (!Array.isArray(books) || books.length > 5000) throw fail(400, "That file doesn't look like a Goodreads export.");
  const have = await all(`SELECT b.id, b.title, b.author, b.people, b.isbn, b.ratings, ub.status, ub.finished_at, r.id AS review_id, r.rating, r.review_text FROM user_books ub JOIN books b ON b.id = ub.book_id
    LEFT JOIN reviews r ON r.id = (SELECT id FROM reviews WHERE book_id = b.id ORDER BY id DESC LIMIT 1)`);
  const byKey = new Map(have.map((b) => [bookKey(b), b])), byId = new Map(have.map((b) => [b.id, b])), byIsbn = new Map(have.filter((b) => b.isbn).map((b) => [b.isbn, b]));
  let updated = 0, skipped = 0;
  const batch = [], moods = [], news = [];
  books.forEach((b, i) => {
    const title = text(b.title);
    if (!title || !STATUS.includes(b.status)) { skipped++; return; }
    const isbn = text(b.isbn, 20), people = text(b.people), stars = starsOf(b.rating), review = text(b.review, 10000), read = b.status === "finished" ? text(b.date_read, 40) : null;
    const goodreads = +b.average > 0 && +b.average <= 5 ? [{ from: "Goodreads", stars: +b.average, count: 0 }] : [];
    const id = isbn ? `isbn-${isbn}` : `gr-${crypto.createHash("sha1").update(bookKey(b)).digest("hex").slice(0, 16)}`;
    const old = byIsbn.get(isbn) || byId.get(id) || byKey.get(bookKey(b)) || have.find((x) => alike(x, b));
    if (Array.isArray(b.moods) && b.moods.length) moods.push([old?.id || id, b.moods]);
    if (old) {
      // Already here: fill in what's missing. Moves forward (want to read, reading, finished), never back.
      let changed = false;
      const set = (sql, args) => { batch.push({ sql, args }); changed = true; };
      if (STATUS.indexOf(b.status) > STATUS.indexOf(old.status)) {
        old.finished_at = b.status === "finished" ? read || new Date().toISOString() : null; old.status = b.status;
        set("UPDATE user_books SET status = ?, dropped = 0, watching = 0, finished_at = ? WHERE book_id = ?", [b.status, old.finished_at, old.id]);
      } else if (read && old.status === "finished" && (!old.finished_at || String(old.finished_at).length > 10 || read > old.finished_at)) { /* a real date beats the moment it was added */ old.finished_at = read; set("UPDATE user_books SET finished_at = ? WHERE book_id = ?", [read, old.id]); }
      if ((stars && !old.rating) || (review && !old.review_text)) {
        old.rating ||= stars; old.review_text ||= review;
        set("DELETE FROM reviews WHERE book_id = ?", [old.id]);
        set("INSERT INTO reviews (book_id, rating, review_text) VALUES (?,?,?)", [old.id, old.rating || null, old.review_text || null]);
      }
      if ((isbn && !old.isbn) || (people && !old.people)) { old.isbn ||= isbn; old.people ||= people; set("UPDATE books SET isbn = ?, people = ?, rated_at = NULL WHERE id = ?", [old.isbn || null, old.people || null, old.id]); }
      if (goodreads.length && !list(old.ratings).some((r) => r.from === "Goodreads" && r.stars === goodreads[0].stars)) { old.ratings = JSON.stringify(merge(old.ratings, goodreads)); set("UPDATE books SET ratings = ? WHERE id = ?", [old.ratings, old.id]); }
      changed ? updated++ : skipped++;
      return;
    }
    const added = { id, title, author: text(b.author) || "Unknown", people, isbn, status: b.status, finished_at: read, rating: stars, review_text: review };
    have.push(added); byKey.set(bookKey(added), added); byId.set(id, added); if (isbn) byIsbn.set(isbn, added);
    batch.push({ sql: "INSERT OR IGNORE INTO books (id, title, author, year, isbn, people) VALUES (?,?,?,?,?,?)", args: [id, title, added.author, whole(b.year), isbn, people] });
    if (goodreads.length) batch.push({ sql: "UPDATE books SET ratings = ? WHERE id = ?", args: [JSON.stringify(goodreads), id] });
    batch.push({ sql: "INSERT INTO user_books (book_id, status, owned, total_pages, added_at, finished_at) VALUES (?,?,?,?,?,?)", args: [id, b.status, b.owned ? 1 : 0, whole(b.pages) || 0, text(b.date_added, 40) || new Date().toISOString(), read] });
    batch.push({ sql: "DELETE FROM reviews WHERE book_id = ?", args: [id] });
    if (stars || review) batch.push({ sql: "INSERT INTO reviews (book_id, rating, review_text) VALUES (?,?,?)", args: [id, stars, review] });
    news.push(i);
  });
  if (preview) return res.json({ news, updated, skipped });
  for (let i = 0; i < batch.length; i += 200) await db.batch(batch.slice(i, i + 200), "write");
  for (const [id, m] of moods) await addGenres(id, m);
  if (batch.length) startCheckup();
  res.json({ imported: news.length, updated, skipped });
}));

// A file Goodreads and Fable can both read.
app.get("/api/export.csv", wrap(async (req, res) => {
  const cell = (v) => { let t = String(v ?? ""); if (/^[=+\-@\t]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const shelf = { dropped: "did-not-finish", want_to_read: "to-read", reading: "currently-reading", finished: "read" };
  const date = (d) => (d ? String(d).slice(0, 10).replaceAll("-", "/") : "");
  const rows = (await all(`${LIST} ORDER BY ub.added_at DESC`)).map((b) => {
    if (b.dropped) b.status = "dropped";
    const n = b.isbn || "";
    return [b.title, b.author, n.length === 10 ? n : "", n.length === 13 ? n : "", b.rating || 0, b.total_pages || b.pages || "", b.year || "", date(b.finished_at), date(b.added_at), shelf[b.status], shelf[b.status], b.review_text, b.owned ? 1 : 0].map(cell).join(",");
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="hold_please_export.csv"');
  res.send(["Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Year Published,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review,Owned Copies", ...rows].join("\r\n"));
}));

// ---------- Covers and page counts ----------
// Imported books arrive without a picture. '' means we looked and found none.
app.post("/api/cover", wrap(async (req, res) => {
  const b = await one("SELECT * FROM books WHERE id = ?", [text(req.body?.id, 100) || ""]);
  if (!b) throw fail(404, "That book isn't in your library.");
  const done = () => res.json({ cover_url: b.cover_url, pages: b.pages, year: b.year });
  if (b.cover_url && b.pages !== null) return done();
  const name = `${mainTitle(b.title)} ${b.author === "Unknown" ? "" : b.author}`.trim(), tries = [];
  if (b.isbn) tries.push([google, `isbn:${b.isbn}`, 1], [openLibrary, `isbn:${b.isbn}`, 1]);
  const last = searchName(b.author), plain = mainTitle(b.title).replace(/['’‘.]/g, "");
  tries.push([openLibrary, { title: plain, ...(last && { author: last }) }, 20], [openLibrary, name, 20], [() => libbyCovers({ title: b.title, author: b.people || b.author }), "", 0], [google, name, 6]);
  let answered = 0, asked = false, cover = b.cover_url, pages = b.pages, year = b.year;
  for (const [look, q, max] of tries) {
    if (cover && pages) break;
    try {
      const same = (await look(q, max)).filter((f) => (sameTitle(b.title, f.title) || (f.also && sameTitle(b.title, f.also))) && sameAuthor(b.people || b.author || "", f.author));
      answered++; if (look === openLibrary) asked = true;
      cover ||= same.find((f) => f.cover_url)?.cover_url; pages ||= same.find((f) => f.pages)?.pages; year ||= same.find((f) => f.year)?.year;
    } catch { /* try the next place */ }
  }
  // Empty means "looked, and there isn't one". Null means "ask again another day".
  b.cover_url = cover || (answered === tries.length ? "" : null); b.pages = whole(pages) || (asked ? 0 : null); b.year = whole(year) || null;
  await run("UPDATE books SET cover_url = COALESCE(NULLIF(cover_url, ''), ?), pages = ?, year = ? WHERE id = ?", [b.cover_url, b.pages, b.year, b.id]);
  done();
}));

// ---------- What's it about, and is it any good? ----------
app.post("/api/details", wrap(async (req, res) => {
  const b = await one("SELECT * FROM books WHERE id = ?", [text(req.body?.id, 100) || ""]);
  if (!b) throw fail(404, "That book isn't in your library.");
  const stale = !b.detailed_at || Date.now() - new Date(b.detailed_at) > 60 * 864e5;
  if (stale) {
    const d = await details(b);
    if (d.answered) {
      b.description = d.summary || b.description || ""; b.ratings = JSON.stringify(merge(b.ratings, d.ratings));
      b.detailed_at = d.answered === 2 ? new Date().toISOString() : null; // ask again if one didn't answer
      b.pages = b.pages || whole(d.pages) || b.pages;
      await run("UPDATE books SET description = ?, ratings = ?, detailed_at = ?, pages = ? WHERE id = ?", [b.description, b.ratings, b.detailed_at, b.pages, b.id]);
    }
  }
  res.json({ description: b.description || "", ratings: list(b.ratings), detailed_at: b.detailed_at, pages: b.pages });
}));

// ---------- Can I borrow it right now? ----------
async function checkBook(book) {
  const result = await checkEverywhere({ title: book.title, author: book.people || book.author }, undefined, { wantGenres: list(book.genres).length < 3 });
  const { ratings } = result; delete result.ratings;
  if (!book.id) return result;
  if (ratings.length) { const now = await one("SELECT ratings FROM books WHERE id = ?", [book.id]); await run("UPDATE books SET ratings = ? WHERE id = ?", [JSON.stringify(merge(now?.ratings, ratings)), book.id]); }
  result.v = VERSION;
  // If no library answered at all, keep the older answer.
  if (result.problems.length < Object.keys(SOURCES).length) await run("INSERT OR REPLACE INTO availability (book_id, payload, checked_at) VALUES (?,?,?)", [book.id, JSON.stringify(result), result.checkedAt]);
  await addGenres(book.id, result.genres);
  const cover = result.items.find((i) => i.cover)?.cover;
  if (!book.cover_url && cover) { await run("UPDATE books SET cover_url = ? WHERE id = ?", [cover, book.id]); result.cover_url = cover; }
  return result;
}
app.post("/api/availability", wrap(async (req, res) => {
  const { id } = req.body || {};
  const saved = id ? await one("SELECT * FROM books WHERE id = ?", [id]) : null;
  const book = saved || { title: text(req.body?.title), author: text(req.body?.author) || "" };
  if (!book.title) throw fail(400, "Which book?");
  res.json(await checkBook(book));
}));

// ---------- The daily checkup ----------
// Goes through the want-to-read list quietly, two books at a time with a pause
// in between, so the library sites never get a flood of requests.
const FRESH = 20 * 36e5;
const VERSION = 4; // raise this when a lookup is fixed, so every book is checked again
const checkup = { running: false, stopped: false, left: 0, note: "" };
const waitingBooks = () => all(`SELECT b.* FROM user_books ub JOIN books b ON b.id = ub.book_id LEFT JOIN availability a ON a.book_id = b.id
  WHERE ub.status = 'want_to_read' AND ub.owned = 0 AND ub.dropped = 0 AND (a.checked_at IS NULL OR (ub.watching = 1 AND a.checked_at < ?) OR a.checked_at < ? OR a.payload NOT LIKE '%"v":${VERSION}%' OR (a.payload LIKE '%"problems":[{%' AND a.checked_at < ?)) ORDER BY ub.watching DESC, a.checked_at IS NOT NULL, a.checked_at, ub.id DESC`, [new Date(Date.now() - 2 * 36e5).toISOString(), new Date(Date.now() - FRESH).toISOString(), new Date(Date.now() - 6e5).toISOString()]);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function startCheckup() {
  if (checkup.running) { checkup.again = true; return; }
  Object.assign(checkup, { running: true, stopped: false, note: "", again: false });
  try {
    const queue = await waitingBooks();
    checkup.left = queue.length;
    let silent = 0;
    const worker = async () => {
      while (queue.length && !checkup.stopped) {
        const r = await checkBook(queue.shift());
        checkup.left = queue.length;
        silent = r.problems.length >= Object.keys(SOURCES).length ? silent + 1 : 0;
        if (silent >= 3) { checkup.stopped = true; checkup.note = "None of the libraries are answering. Check your internet, then try again."; }
        await pause(Number(process.env.CHECK_PAUSE ?? 500));
      }
    };
    await Promise.all([worker(), worker()]);
  } catch (e) { console.error(e); checkup.note = "The checkup hit a problem and stopped."; }
  checkup.running = false;
  if (checkup.again && !checkup.stopped) startCheckup(); else rateBooks();
}

// ---------- Ratings for the whole list ----------
// Libby's stars come along with the daily checkup. This asks Open Library for
// its stars once a month: 40 books at a time by ISBN, and the rest one by one.
let rating = false;
async function rateBooks() {
  if (rating) return; rating = true;
  try {
    const due = await all("SELECT b.* FROM user_books ub JOIN books b ON b.id = ub.book_id WHERE ub.status != 'finished' AND ub.dropped = 0 AND (b.rated_at IS NULL OR b.rated_at < ?)", [new Date(Date.now() - 30 * 864e5).toISOString()]);
    const save = async (b, found) => run("UPDATE books SET ratings = ?, rated_at = ? WHERE id = ?", [JSON.stringify(merge((await one("SELECT ratings FROM books WHERE id = ?", [b.id]))?.ratings, found)), new Date().toISOString(), b.id]);
    const coded = due.filter((b) => /^(\d{13}|\d{9}[\dXx])$/.test(b.isbn || "")), rest = due.filter((b) => !coded.includes(b)), gap = Number(process.env.CHECK_PAUSE ?? 1000);
    for (let i = 0; i < coded.length; i += 40) {
      const some = coded.slice(i, i + 40), found = await ratingsByIsbn(some);
      for (const b of some) found.has(b.id) ? await save(b, [found.get(b.id)]) : rest.push(b);
      await pause(gap);
    }
    for (const b of rest) {
      const d = await details(b);
      if (d.answered < 2) { if (!d.answered) break; continue; } // try again next time
      await save(b, d.ratings); await pause(gap);
    }
  } catch (e) { console.log("Ratings will try again later:", e.message); }
  rating = false;
}
const checkupState = () => ({ running: checkup.running, left: checkup.left, note: checkup.note });
app.get("/api/checkup", (req, res) => res.json(checkupState()));
app.post("/api/checkup", wrap(async (req, res) => {
  if (req.body?.stop) checkup.stopped = true; else startCheckup();
  await pause(50);
  res.json(checkupState());
}));
if (process.env.AUTO_CHECK !== "0") { setTimeout(startCheckup, 2000); setInterval(() => { if (!checkup.stopped) startCheckup(); }, 36e5); }

// ---------- Lending to friends ----------
app.post("/api/loans", wrap(async (req, res) => {
  const b = req.body || {}, name = text(b.borrower_name, 100);
  if (!name) throw fail(400, "Who's borrowing it?");
  if (!(await one("SELECT id FROM books WHERE id = ?", [b.book_id ?? ""]))) throw fail(404, "That book isn't in your library.");
  if (await one("SELECT id FROM loans WHERE book_id = ? AND returned_at IS NULL", [b.book_id])) throw fail(400, "That one is already lent out.");
  await run("INSERT INTO loans (book_id, borrower_name, due_date, notes) VALUES (?,?,?,?)", [b.book_id, name, text(b.due_date, 10), text(b.notes)]);
  res.json({ ok: true });
}));
app.patch("/api/loans/:id/return", wrap(async (req, res) => { await run("UPDATE loans SET returned_at = datetime('now') WHERE id = ?", [req.params.id]); res.json({ ok: true }); }));

// ---------- Reading goal ----------
app.get("/api/goal/:year", wrap(async (req, res) => res.json({ goal: (await one("SELECT goal FROM reading_goals WHERE year = ?", [whole(req.params.year)]))?.goal || null })));
app.post("/api/goal/:year", wrap(async (req, res) => {
  const goal = whole(req.body?.goal), year = whole(req.params.year);
  if (!goal || !year) throw fail(400, "Pick a number of books.");
  await run("INSERT INTO reading_goals (year, goal) VALUES (?,?) ON CONFLICT(year) DO UPDATE SET goal = excluded.goal", [year, goal]);
  res.json({ goal });
}));

app.listen(PORT, HOST, () => {
  console.log(`\nHold Please is open: http://localhost:${PORT}`);
  if (HOST === "0.0.0.0" && !REMOTE) for (const n of Object.values(os.networkInterfaces()).flat()) if (n.family === "IPv4" && !n.internal) console.log(`On your phone (same Wi-Fi): http://${n.address}:${PORT}`);
  console.log("Press Control+C here to close it.\n");
});

// Looks up one book in every library listed in config.js.
//   Print         Waco-McLennan County Library (four branches), and one Biblionix library
//   Libby         several library systems in one request
//   cloudLibrary  one request for each library
//   Free          classics in the public domain, from Project Gutenberg
//
// These are the same public catalog pages a browser uses. None of them needs a
// card number, and this app never asks for one. They are not official,
// documented APIs, so a site redesign can break one; each library is checked
// separately so one breaking never hides the others.

import { sameTitle, sameAuthor, searchWords, mainTitle, searchName } from "./match.js";
import { LIBBY, CLOUD, TOWN } from "./config.js";

const TIMEOUT = 15000;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) DeweyPersonalLibrary/3.0";

async function get(url, opts = {}, fetcher = fetch) {
  const r = await fetcher(url, {
    ...opts,
    headers: { "User-Agent": UA, ...(opts.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  return r;
}

const NOT_A_BOOK = /dvd|blu|video|music|micro|game|kit|magazine|newspaper|periodical|e-?book|electronic|projected|map/i;
// Books to pick up in person are paper only. Audiobooks come from Libby and
// cloudLibrary. Waco lists its CD audiobooks as "Book", so check the shelf
// and call number too.
export const AUDIO = /audio|playaway|pl[ay]*wy|wonderbook|\bcds?\b/i;
function printFormat(name = "", shelf = "") {
  if (AUDIO.test(name) || AUDIO.test(shelf)) return null;
  if (NOT_A_BOOK.test(name)) return null;
  return /large print/i.test(name) ? "large print" : "print";
}

// ---------- Waco ----------
const WACO = "https://waco.tlcdelivers.com";

export async function waco(book, fetcher) {
  const headers = {
    "Content-Type": "application/json", Accept: "application/json",
    "Ls2pac-config-type": "pac", "Ls2pac-config-name": "pac",
  };
  const words = searchWords(book.title, book.author);
  const found = await (await get(`${WACO}/search`, {
    method: "POST", headers,
    body: JSON.stringify({
      searchTerm: words, hitsPerPage: 24, startIndex: 0, sortCriteria: "Relevancy",
      facetFilters: [], branchFilters: ["1", "2", "3", "4"], audienceCharacteristicsFilters: [], addToHistory: false,
    }),
  }, fetcher)).json();
  if (!Array.isArray(found.resources)) throw new Error("changed its search page");

  const copies = [];
  for (const r of found.resources) {
    if (!printFormat(r.format) || !sameTitle(book.title, r.shortTitle || "") || !sameAuthor(book.author, r.shortAuthor || "")) continue;
    for (const h of r.holdingsInformations || []) {
      const format = printFormat(r.format, `${h.collectionName || ""} ${h.formattedCallNumber || ""}`);
      if (h.hideFromPublic || !h.barcode || !format) continue;
      copies.push({ r: r.id, barcode: h.barcode, branch: h.branchIdentifier, name: h.branchName, call: h.formattedCallNumber, shelf: h.collectionName || "", format });
    }
  }
  if (!copies.length) return [];

  const status = await (await get(`${WACO}/availability?_=${Date.now()}`, {
    method: "POST", headers,
    body: JSON.stringify(copies.map((c) => ({ resourceId: c.r, itemIdentifier: c.barcode }))),
  }, fetcher)).json();
  if (!Array.isArray(status.itemAvailabilities)) throw new Error("wouldn't say what is checked in");
  const byCode = new Map(status.itemAvailabilities.map((s) => [s.itemIdentifier, s]));

  const groups = new Map();
  for (const c of copies) {
    const s = byCode.get(c.barcode);
    const k = `${c.branch}|${c.format}`;
    if (!groups.has(k)) {
      groups.set(k, {
        place: `waco-${c.branch}`, placeName: c.name.replace(/ Library$/, "") + (/central/i.test(c.name) ? " (Waco)" : ""),
        format: c.format, ready: false, count: 0, total: 0, call: c.call, shelf: c.shelf, due: null,
        url: `${WACO}/#/search/ls?term=${encodeURIComponent(words)}&view=list`,
      });
    }
    const g = groups.get(k);
    g.total++;
    if (s?.available && !s.nonCirculating && !s.onOrder) {
      if (!g.count) { g.call = c.call; g.shelf = c.shelf; }
      g.count++; g.ready = true;
    } else if (s?.dueDate && (!g.due || s.dueDate < g.due)) g.due = s.dueDate;
  }
  return [...groups.values()];
}

// ---------- A Biblionix library ----------
const BIBLIONIX = `https://${TOWN}.biblionix.com/catalog`;
const unxml = (s = "") => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\u00ad/g, "");
const attr = (tag, name) => unxml((tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1] || "");

export async function town(book, fetcher) {
  const words = searchWords(book.title, book.author);
  const setup = await (await get(`${BIBLIONIX}/ajax_backend/search_setup.xml.pl?search=${encodeURIComponent("keyword:" + words)}&filter=`, {}, fetcher)).text();
  const id = attr(setup, "search_id");
  if (!id) throw new Error("changed its search page");
  const xml = await (await get(`${BIBLIONIX}/ajax_backend/perform_search.xml.pl`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ search_id: Number(id), catalog_version: "2026-01-16.01", allow_on_the_fly: true }),
  }, fetcher)).text();
  if (!/<result\b/.test(xml)) throw new Error("changed its search page");

  const groups = new Map();
  for (const [, head, body] of xml.matchAll(/(<s\s[^>]*>)([\s\S]*?)<\/s>/g)) {
    const medium = attr(head, "m"), shelf = attr(head, "sl"), call = attr(head, "c");
    const format = AUDIO.test(`${shelf} ${call}`) ? null : medium ? printFormat(medium) : /^LP\b/i.test(call) ? "large print" : "print";
    const title = [attr(head, "l"), attr(head, "t")].filter(Boolean).join(" ");
    if (!format || !sameTitle(book.title, title) || !sameAuthor(book.author, attr(head, "a"))) continue;
    const g = groups.get(format) || { place: "town", placeName: "Town library", format, ready: false, count: 0, total: 0, call, shelf, due: null, url: `${BIBLIONIX}/` };
    for (const [h] of body.matchAll(/<h\s[^>]*>/g)) {
      g.total++;
      if (attr(h, "available") === "1") { if (!g.count) { g.call = call; g.shelf = shelf; } g.count++; g.ready = true; }
    }
    groups.set(format, g);
  }
  return [...groups.values()].filter((g) => g.total);
}

// ---------- Libby ----------
const THUNDER = "https://thunder.api.overdrive.com/v2";
export const KEYS = Object.keys(LIBBY).map((k) => `libraryKey=${k}`).join("&");

// Lots of libraries can have the same book. Keep up to three you can have now,
// or if there are none, the two shortest waits.
const best = (list) => {
  const out = [];
  for (const format of new Set(list.map((i) => i.format))) {
    const of = list.filter((i) => i.format === format), ready = of.filter((i) => i.ready).sort((a, b) => !!b.kobo - !!a.kobo || (b.count || 0) - (a.count || 0));
    out.push(...(ready.length ? ready.slice(0, 3) : of.sort((a, b) => (a.waitDays ?? 9999) - (b.waitDays ?? 9999)).slice(0, 2)));
  }
  return out;
};

// Libby has a cover for nearly everything it carries, even books that Open Library doesn't.
export async function libbyCovers(book, fetcher) {
  const found = await (await get(`${THUNDER}/media/search?${KEYS}&query=${encodeURIComponent(searchWords(book.title, book.author))}`, {}, fetcher)).json();
  return (Array.isArray(found) ? found : []).filter((i) => !i.languages?.length || i.languages.some((l) => l.id === "en"))
    .map((i) => ({ title: i.title || "", author: (i.creators || []).map((c) => c.name).join(" ; ") || i.firstCreatorName || "", cover_url: i.covers?.cover300Wide?.href || null }));
}

export async function libby(book, fetcher, { wantGenres = false } = {}) {
  const found = await (await get(`${THUNDER}/media/search?${KEYS}&query=${encodeURIComponent(searchWords(book.title, book.author))}`, {}, fetcher)).json();
  if (!Array.isArray(found)) throw new Error("changed its search");
  const hits = found.filter((i) => ["ebook", "audiobook"].includes(i.type?.id)
    && (!i.languages?.length || i.languages.some((l) => l.id === "en"))
    && sameTitle(book.title, i.title || "") && sameAuthor(book.author, (i.creators || []).map((c) => c.name).join(" ; ") || i.firstCreatorName || ""));
  const items = [];
  const add = (i, key, name, s) => {
    if (!(s.ownedCopies > 0 || s.availabilityType === "always" || s.isAvailable)) return;
    items.push({
      place: "libby", placeName: "Libby", library: name, format: i.type.id, ready: !!s.isAvailable,
      count: s.availableCopies ?? null, total: s.ownedCopies ?? null, holds: s.holdsCount ?? 0, waitDays: s.isAvailable ? 0 : s.estimatedWaitDays ?? null,
      kindle: (s.formats || []).some((f) => f.id === "ebook-kindle"), kobo: (s.formats || []).some((f) => f.id === "ebook-kobo"),
      length: i.formats?.find((f) => f.duration)?.duration || null, // "08:36:13", audiobooks only
      cover: i.covers?.cover300Wide?.href || null, url: `https://share.libbyapp.com/title/${encodeURIComponent(i.id)}#library-${key}`,
    });
  };
  for (const i of hits) for (const [key, s] of Object.entries(i.siteAvailabilities || {})) if (LIBBY[key]) add(i, key, LIBBY[key], s);

  let genres = [];
  const owned = wantGenres && hits.find((h) => Object.keys(h.siteAvailabilities || {}).some((k) => LIBBY[k]));
  if (owned) {
    try {
      const key = Object.keys(owned.siteAvailabilities).find((k) => LIBBY[k]);
      const more = await (await get(`${THUNDER}/libraries/${key}/media?titleIds=${owned.id}`, {}, fetcher)).json();
      const m = more.items?.[0];
      genres = [...(m?.subjects || []).map((x) => x.name), ...fromBisac(m?.bisacCodes)];
    } catch { /* genres are a nice extra */ }
  }
  // Star ratings from library readers come with the same answer, so there's no extra lookup.
  const rated = hits.filter((i) => i.starRating && i.starRatingCount), n = rated.reduce((s, i) => s + i.starRatingCount, 0);
  const rating = n ? { from: "Libby", stars: Math.round((rated.reduce((s, i) => s + i.starRating * i.starRatingCount, 0) / n) * 10) / 10, count: n } : null;
  // How many people are waiting for it across every Libby library here: a good sign of what's popular right now.
  const holds = hits.reduce((s, i) => s + Object.entries(i.siteAvailabilities || {}).reduce((n, [k, a]) => n + (LIBBY[k] ? a.holdsCount || 0 : 0), 0), 0);
  return Object.assign(best(items), { genres, rating, holds });
}

// Bookstore subject codes, which both Libby and cloudLibrary use
const BISAC = { FIC004: "Classics", FIC009: "Fantasy", FIC014: "Historical", FIC015: "Horror", FIC016: "Humor", FIC019: "Literary", FIC022: "Mystery", FIC027: "Romance", FIC028: "Science Fiction", FIC030: "Thriller", FIC031: "Thriller", HUM: "Humor", BIO: "Biography", SEL: "Self-help", PSY: "Psychology", BUS: "Business", HIS: "History", PHI: "Philosophy", POE: "Poetry", REL: "Religion", SOC: "Society" };
export const fromBisac = (codes = []) => [...new Set((codes || []).map((c) => BISAC[String(c).slice(0, 6)] || BISAC[String(c).slice(0, 3)]).filter(Boolean))];

// ---------- cloudLibrary ----------
// The site gives every visitor an anonymous session cookie on the first
// request and redirects, exactly as it does for a browser.
const jars = {};
async function cloudGet(slug, url, fetcher = fetch) {
  let next = url;
  for (let hop = 0; hop < 6; hop++) {
    const r = await fetcher(next, { redirect: "manual", headers: { "User-Agent": UA, ...(jars[slug] ? { Cookie: jars[slug] } : {}) }, signal: AbortSignal.timeout(TIMEOUT) });
    const set = r.headers.getSetCookie?.() || [];
    if (set.length) {
      const jar = new Map((jars[slug] || "").split("; ").filter(Boolean).map((c) => [c.split("=")[0], c]));
      for (const c of set) { const pair = c.split(";")[0]; jar.set(pair.split("=")[0], pair); }
      jars[slug] = [...jar.values()].join("; ");
    }
    const to = r.headers.get("x-remix-redirect") || (r.status >= 300 && r.status < 400 ? r.headers.get("location") : null);
    if (!to) {
      if (!r.ok) throw new Error(`answered ${r.status}`);
      return r;
    }
    const dest = new URL(to, next);
    if (dest.hostname !== "ebook.yourcloudlibrary.com") throw new Error("sent us to a different site");
    next = url; // the cookie is set now, so ask for the same search again
    if (hop && !set.length) next = dest.href;
  }
  throw new Error("kept redirecting");
}

const cloud = (slug, name) => async (book, fetcher) => {
  const q = new URLSearchParams({ title: mainTitle(book.title), authors: searchName(book.author), series: "", isbn: "", category: "", format: "", available: "any", language: "", sort: "", orderBy: "relevence", owned: "yes" });
  const page = `https://ebook.yourcloudlibrary.com/library/${slug}/search?${q}`;
  const text = await (await cloudGet(slug, `${page}&_data=${encodeURIComponent("routes/library.$name.search")}`, fetcher)).text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("changed its search page"); }
  const search = data?.results?.search;
  if (!search) throw new Error("changed its search page");
  const hits = (search.items || []).filter((i) => (!i.language || i.language.startsWith("en")) && sameTitle(book.title, i.title || "") && sameAuthor(book.author, (i.authors || []).join(" ; ")));
  const items = hits.filter((i) => i.totalCopies > 0 || i.currentlyAvailable > 0).map((i) => ({
    place: "cloud", placeName: "cloudLibrary", library: name, format: i.format === "audio" ? "audiobook" : "ebook",
    ready: i.currentlyAvailable > 0, count: i.currentlyAvailable ?? null, total: i.totalCopies ?? null,
    length: i.format === "audio" && i.duration ? `${Math.floor(i.duration / 36e5)}:${Math.floor((i.duration % 36e5) / 6e4)}` : null, // it answers in milliseconds
    holds: i.currentlyReserved ?? 0, cover: i.imageLinkThumbnail || null, url: page,
  }));
  return Object.assign(best(items), { genres: fromBisac(hits.flatMap((i) => i.subjects || [])) });
};
export const clouds = Object.entries(CLOUD).map(([slug, name]) => [slug, name, cloud(slug, name)]);

// ---------- Free classics ----------
// Out of copyright in the United States. Each page was checked on Dec 24, 2026.
const CLASSICS = [["Jane Eyre", "Brontë", 1260], ["Pride and Prejudice", "Austen", 1342], ["Emma", "Austen", 158], ["Persuasion", "Austen", 105], ["Northanger Abbey", "Austen", 121], ["Mansfield Park", "Austen", 141], ["Wuthering Heights", "Brontë", 768], ["Villette", "Brontë", 9182], ["Frankenstein", "Shelley", 84], ["The Picture of Dorian Gray", "Wilde", 174], ["A Tale of Two Cities", "Dickens", 98], ["A Christmas Carol", "Dickens", 46], ["Crime and Punishment", "Dostoevsky", 2554], ["Notes from Underground", "Dostoevsky", 600], ["Anna Karenina", "Tolstoy", 1399], ["The Secret Garden", "Burnett", 113], ["The Great Gatsby", "Fitzgerald", 64317], ["The Call of the Wild", "London", 215], ["The Odyssey", "Homer", 1727], ["Meditations", "Aurelius", 2680], ["The Trial", "Kafka", 7849], ["Eugene Onegin", "Pushkin", 23997], ["White Nights", "Dostoevsky", 36034], ["Matilda", "Shelley", 15238]];
export function free(book) {
  const hit = CLASSICS.find(([t, a]) => sameTitle(book.title, t) && !/spanish edition/i.test(book.title) && sameAuthor(a, book.author || ""));
  return hit && book.author ? [{ place: "free", placeName: "Project Gutenberg", format: "ebook", ready: true, count: null, total: null, waitDays: 0, kobo: true, url: `https://www.gutenberg.org/ebooks/${hit[2]}` }] : [];
}

export const SOURCES = {
  waco: ["Waco", waco],
  ...(TOWN && { town: ["Town library", town] }),
  libby: ["Libby", libby],
  ...Object.fromEntries(clouds.map(([slug, name, look]) => [`cloud-${slug}`, [`${name}'s cloudLibrary`, look]])),
};

export async function checkEverywhere(book, fetcher, options) {
  const names = Object.keys(SOURCES);
  const results = await Promise.allSettled(names.map((n) => SOURCES[n][1](book, fetcher, options)));
  const out = { checkedAt: new Date().toISOString(), items: free(book), problems: [], genres: [], ratings: [] };
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      out.items.push(...r.value); out.genres.push(...(r.value.genres || []));
      if (r.value.holds) out.holds = r.value.holds;
      if (r.value.rating) out.ratings.push(r.value.rating);
    } else out.problems.push({ library: SOURCES[names[i]][0], why: r.reason?.name === "TimeoutError" ? "took too long" : String(r.reason?.message || "couldn't be reached") });
  });
  out.genres = [...new Set(out.genres)];
  return out;
}

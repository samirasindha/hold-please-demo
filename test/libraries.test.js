import test from "node:test";
import assert from "node:assert/strict";
import { sameTitle, sameAuthor, mainTitle, searchWords } from "../match.js";
import { waco, town, libby, clouds, free, checkEverywhere, SOURCES } from "../libraries.js";
const cloudWaco = clouds.find(([slug]) => slug === "wmcl")[2];

// Response shapes copied from the real sites on Dec 24, 2026.
const json = (o, init) => new Response(JSON.stringify(o), init);
const evans = { title: "The Correspondent", author: "Virginia Evans" };

test("titles match across catalog styles", () => {
  assert.ok(sameTitle("The Correspondent", "The correspondent : a novel"));
  assert.ok(sameTitle("Dune (Dune, #1)", "Dune"));
  assert.ok(sameTitle("Hero", "He who fights with monsters — Book 3 — Hero"));
  assert.ok(sameTitle("Harry Potter and the Prisoner of Azkaban", "Harry Potter and the prisoner of Azkaban: the illustrated edition"));
  assert.ok(!sameTitle("The Housemaid", "The Housemaid's Secret"));
  assert.ok(!sameTitle("The Housemaid", "The Housemaid Is Watching"));
  assert.ok(!sameTitle("The Correspondent", "Cold War correspondent"));
  assert.ok(sameTitle("1984", "1984"));
  assert.ok(sameTitle("The Unselected Journals of Emma M. Lion: Vol. 1", "The unselected journals of Emma M. Lion"));
  assert.ok(sameTitle("The Unselected Journals of Emma M. Lion: Vol. 2", "The Unselected Journals of Emma M. Lion: Volume 2"));
  assert.ok(!sameTitle("The Unselected Journals of Emma M. Lion: Vol. 1", "The Unselected Journals of Emma M. Lion: Vol. 2"));
  assert.ok(sameTitle("Dune Messiah (Dune, #2)", "Dune Messiah"));
  assert.equal(mainTitle("Educated: A Memoir"), "Educated");
});
test("authors match in either order", () => {
  assert.ok(sameAuthor("Virginia Evans", "Evans, Virginia"));
  assert.ok(sameAuthor("J. K. Rowling", "Rowling, J.K."));
  assert.ok(!sameAuthor("Virginia Evans", "Greste, Peter"));
  assert.ok(sameAuthor("Gabriel García Márquez", "Garcia Marquez, Gabriel"));
  assert.equal(searchWords("The Housemaid's Secret (The Housemaid, #2)", "Freida McFadden"), "the secret mcfadden");
});
test("quirks from a real 598-book list", () => {
  assert.ok(sameTitle("On the Calculation of Volume (Book I): Shortlisted for the 2025 International Booker Prize", "On the calculation of volume. I"));
  assert.ok(!sameTitle("On the Calculation of Volume (Book I): Shortlisted", "On the Calculation of Volume (Book II)"));
  assert.ok(sameTitle("The Hobbit, Part One", "The Hobbit"));
  assert.ok(sameTitle("White Nights (Penguin Little Black Classics) by Fyodor Dostoyevsky (2016-03-03)", "White nights"));
  assert.ok(sameTitle("Daughter of Light and Dark (Rings and Chains Book 1)", "Daughter of Light and Dark"));
  assert.ok(sameTitle("Pachinko (National Book Award Finalist)", "Pachinko"));
  assert.ok(!sameTitle("The Women", "The Women of Troy"));
  assert.ok(sameAuthor("Fyodor Dostoevsky", "Dostoyevsky, Fyodor"));
  assert.ok(sameAuthor("نجيب محفوظ", "Mahfouz, Naguib"));
  assert.ok(sameAuthor("Rumi (Jalal ad-Din Muhammad ar-Rumi)", "Jalāl al-Dīn Rūmī"));
  assert.ok(sameAuthor("Janet Mills, don Miguel Ruiz", "Ruiz, Miguel"));
  assert.ok(!sameAuthor("Marissa Meyer", "Meyer".slice(0, 4) + "s, Carolyn"));
  assert.equal(searchWords("Notes from Underground", "Fyodor Dostoevsky"), "notes from underground");
  assert.equal(searchWords("Don't Look Back", "نجيب محفوظ"), "look back");
});
test("Waco groups copies by branch and reads due dates", async () => {
  const h = (b, n, code, x = {}) => ({ branchIdentifier: b, branchName: n, barcode: code, formattedCallNumber: "FICTION EVANS", collectionName: "Adult Fiction", hideFromPublic: false, ...x });
  const items = await waco(evans, async (u) => String(u).includes("/availability") ? json({ itemAvailabilities: [
    { itemIdentifier: "1", available: true, dueDate: null }, { itemIdentifier: "2", available: false, dueDate: "2027-01-08" }, { itemIdentifier: "3", available: false, dueDate: "2027-01-06" }] })
    : json({ resources: [
      { id: 1, shortTitle: "The correspondent : a novel", shortAuthor: "Evans, Virginia", format: "Book", holdingsInformations: [h("1", "Central Library", "1"), h("4", "West Waco Library", "2"), h("4", "West Waco Library", "3")] },
      { id: 2, shortTitle: "The correspondent", shortAuthor: "", format: "DVD", holdingsInformations: [h("1", "Central Library", "9")] }] }));
  assert.equal(items.length, 2);
  assert.deepEqual([items[0].placeName, items[0].ready, items[0].count], ["Central (Waco)", true, 1]);
  assert.deepEqual([items[1].placeName, items[1].ready, items[1].due, items[1].total], ["West Waco", false, "2027-01-06", 2]);
});
test("Biblionix reads soft hyphens, articles and copies", async () => {
  const xml = `<root><result description="x" matches="2"/><s b="1" c="Lariat 2026" t="cor\u00adre\u00adspon\u00adden\u00adt: a nov\u00adel" a="Evan\u00ads, Vir\u00adginia" l="The" sl="" m="" la="eng"><ol><br id="1"><hs><h id="1" available="0" /></hs></br></ol></s><s b="1" c="FIC EVA" t="cor\u00adre\u00adspon\u00adden\u00adt: a nov\u00adel" a="Evan\u00ads, Vir\u00adginia" l="The" sl="" m="" la="eng"><ol><br id="1"><hs><h id="2" available="0" /><h id="3" available="1" /><h id="4" available="1" /></hs></br></ol></s><s b="2" c="DVD R" t="correspondent" a="" l="The" sl="New" m="DVD"><h id="9" available="1" /></s></root>`;
  const items = await town(evans, async (u) => new Response(String(u).includes("setup") ? '<root search_id="118"></root>' : xml));
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].call, items[0].count, items[0].total, items[0].ready], ["FIC EVA", 2, 4, true]);
});
test("in person means paper only: Waco files CD audiobooks as Book", async () => {
  const copy = (barcode, collectionName) => ({ branchIdentifier: "1", branchName: "Central Library", barcode, formattedCallNumber: "FIC EVANS", collectionName });
  const items = await waco(evans, async (u) => String(u).includes("/search") ? json({ resources: [{ id: 1, format: "Book", shortTitle: "The Correspondent", shortAuthor: "Evans, Virginia", holdingsInformations: [{ ...copy("e", "Adult Display"), formattedCallNumber: "CD FICTION EVANS" }, copy("a", "Adult Audio Fiction"), copy("b", "Juv Plywy Fiction"), copy("c", "YA Plwy Fiction"), copy("d", "Adult Fiction")] }] })
    : json({ itemAvailabilities: ["a", "b", "c", "d", "e"].map((x) => ({ itemIdentifier: x, available: x !== "d", dueDate: x === "d" ? "2027-01-08" : null })) }));
  assert.equal(items.length, 1); assert.equal(items[0].total, 1); assert.equal(items[0].ready, false);
});
test("Libby covers every card at once", async () => {
  const base = { type: { id: "ebook" }, title: "Project Hail Mary", creators: [{ name: "Andy Weir" }] };
  const items = await libby({ title: "Project Hail Mary", author: "Andy Weir" }, async (u) => json([
    { ...base, id: "1", siteAvailabilities: { houstonlibrary: { ownedCopies: 13, isAvailable: false, estimatedWaitDays: 30 }, spl: { ownedCopies: 350, isAvailable: true, availableCopies: 4, formats: [{ id: "ebook-kobo" }] }, lapl: { ownedCopies: 9, isAvailable: true, availableCopies: 9 } } },
    { ...base, id: "2", title: "Proyecto Hail Mary", siteAvailabilities: { houstonlibrary: { ownedCopies: 1, isAvailable: true, availableCopies: 1 } } }]));
  assert.deepEqual(items.map((i) => i.library), ["Seattle"]);
  assert.equal(items[0].kobo, true); assert.match(items[0].url, /title\/1#library-spl$/);
});
test("Libby shows the two shortest waits when nothing is free", async () => {
  const site = (d) => ({ ownedCopies: 1, isAvailable: false, estimatedWaitDays: d });
  const items = await libby(evans, async (u) => json([{ id: "9", type: { id: "ebook" }, title: "The Correspondent", creators: [{ name: "Virginia Evans" }], siteAvailabilities: { houstonlibrary: site(90), spl: site(7) } }, { id: "10", type: { id: "ebook" }, title: "The Correspondent", creators: [{ name: "Virginia Evans" }], siteAvailabilities: { houstonlibrary: site(40) } }]));
  assert.deepEqual(items.map((i) => i.waitDays), [7, 40]);
});
test("free classics match the right author only", () => {
  assert.equal(free({ title: "Matilda", author: "Mary Wollstonecraft Shelley" }).length, 1);
  assert.equal(free({ title: "Matilda", author: "Roald Dahl" }).length, 0);
  assert.equal(free({ title: "Notes from Underground", author: "Fyodor Dostoyevsky" }).length, 1);
  assert.equal(free({ title: "White Night (Spanish Edition)", author: "Fyodor Dostoevsky" }).length, 0);
});
test("cloudLibrary picks up its session cookie, then searches", async () => {
  const seen = [];
  const items = await cloudWaco(evans, async (u, o) => {
    seen.push(o.headers.Cookie || "");
    if (!o.headers.Cookie) return new Response(null, { status: 204, headers: { "x-remix-redirect": "https://ebook.yourcloudlibrary.com/library/wmcl/search", "set-cookie": "__session=abc; Path=/; HttpOnly" } });
    return json({ results: { search: { items: [
      { title: "The Correspondent", authors: ["Evans, Virginia"], format: "audio", language: "eng", currentlyAvailable: 0, totalCopies: 5 },
      { title: "The Correspondent", authors: ["Greste, Peter"], format: "epub", language: "eng", currentlyAvailable: 1, totalCopies: 1 }] } } });
  });
  assert.deepEqual(seen, ["", "__session=abc"]);
  assert.equal(items.length, 1); assert.equal(items[0].format, "audiobook"); assert.equal(items[0].ready, false);
});
test("one library failing is reported, not shown as unavailable", async () => {
  const r = await checkEverywhere(evans, async (u) => { if (String(u).includes("overdrive")) return json([]); throw new Error("down"); });
  assert.equal(r.problems.length, Object.keys(SOURCES).length - 1); assert.equal(r.items.length, 0); // all but Libby
});
test("a pen name written with or without spaces is one author", async () => {
  const { sameAuthor } = await import("../match.js");
  assert.equal(sameAuthor("Sen Lin Yu", "SenLinYu"), true);
  assert.equal(sameAuthor("Freida McFadden", "Christopher Pike"), false);
});

test("summaries skip the prizes and get to the story", async () => {
  const { tidy, details } = await import("../details.js");
  const t = tidy("<p>* AN INSTANT NEW YORK TIMES BESTSELLER * NPR BEST PICK *</p><p>\u201cA thrill.\u201d \u2014Kirkus</p><p>When Springville residents tell the story of what happened on prom night, they all blame the same girl, &amp; none of them agree on why.</p>");
  assert.match(t, /^When Springville/); assert.match(t, / & none/);
  const d = await details({ title: "The Weight of Blood", author: "Tiffany D. Jackson" }, async (u) => {
    u = String(u);
    if (u.includes("/media/search")) return json([{ id: "1", title: "The Weight of Blood", type: { id: "ebook" }, creators: [{ name: "Tiffany D. Jackson" }], starRating: 4, starRatingCount: 80 }, { id: "2", title: "The Weight of Blood", type: { id: "audiobook" }, creators: [{ name: "Tiffany D. Jackson" }], starRating: 4.2, starRatingCount: 120 }, { id: "3", title: "Blood in the Water", type: { id: "ebook" }, creators: [{ name: "Tiffany D. Jackson" }], starRating: 1, starRatingCount: 900 }]);
    if (u.includes("/media/1")) return json({ fullDescription: "<p>When Springville residents tell the story of what happened on prom night, they all blame the same girl and nobody agrees.</p>" });
    return json({ docs: [] });
  });
  assert.deepEqual(d.ratings, [{ from: "Libby", stars: 4.1, count: 200 }]); assert.match(d.summary, /^When/); assert.equal(d.answered, 2);
});

test("the sun sets in Waco when it really does", async () => {
  const { sunTimes, skyAt } = await import("../public/sky.js");
  const near = (d, iso) => Math.abs(d - new Date(iso)) < 4 * 6e4;
  assert.ok(near(sunTimes(new Date(2026, 11, 24)).set, "2026-12-24T17:30:00-06:00"));
  assert.ok(near(sunTimes(new Date(2026, 5, 21)).set, "2026-06-21T20:36:00-05:00"));
  assert.ok(near(sunTimes(new Date(2026, 5, 21)).rise, "2026-06-21T06:23:00-05:00"));
  const set = sunTimes(new Date(2026, 11, 24)).set;
  assert.ok(skyAt(new Date(+set - 5 * 6e4)).sun < 0.2); assert.equal(skyAt(new Date(+set + 90 * 6e4)).sun, null); assert.equal(skyAt(new Date(+set + 90 * 6e4)).dark, 1);
});
test("cloudLibrary audiobooks say how long they are", async () => {
  const item = { title: "The Housemaid", authors: ["McFadden, Freida"], format: "audio", language: "eng", totalCopies: 1, currentlyAvailable: 1, duration: 34894000 };
  const [i] = await cloudWaco({ title: "The Housemaid", author: "Freida McFadden" }, async () => json({ results: { search: { items: [item] } } }));
  assert.equal(i.length, "9:41");
});
test("Libby adds up everyone who's waiting, for Trending", async () => {
  const hit = (id, type) => ({ id, type: { id: type }, title: "The Correspondent", creators: [{ name: "Virginia Evans" }], siteAvailabilities: { spl: { ownedCopies: 1, holdsCount: 200 }, houstonlibrary: { ownedCopies: 1, holdsCount: 16 }, lapl: { ownedCopies: 1, holdsCount: 999 } } });
  const got = await libby(evans, async (u) => json([hit("1", "ebook"), hit("2", "audiobook")]));
  assert.equal(got.holds, 432);
});

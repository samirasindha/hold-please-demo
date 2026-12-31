import { sprite, room, bell, skyAt, NIGHT_SKY } from "./pixels.js";
import { ding, wake } from "./bell.js";
import { readFable } from "./fable.js";
import { MOODS, greeting, isNight, partOfDay, clock } from "./moods.js";
import { alike } from "./match.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const link = (u) => (/^https:\/\//.test(u || "") ? esc(u) : "");
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const LABEL = { want_to_read: "Want to read", reading: "Reading", finished: "Finished", dropped: "Didn't finish" };
const FORMAT = { print: "book", "large print": "large print", ebook: "ebook", audiobook: "audiobook" };
const BRANCH = { "waco-1": "Central", "waco-2": "East Waco", "waco-3": "South Waco", "waco-4": "West Waco", town: "Town library" };
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch { /* private window */ } return v || ""; };

let books = [], results = [], quick = null, status = "", say = "", mood = "sleepy", drawRoom = () => {};
let format = "", where = "", branch = BRANCH[remember("branch")] ? remember("branch") : "";
let sound = remember("sound") !== "0";
// Night mode: "" follows the clock (dark at 9), "on" is always dark, "off" is never dark
let nightMode = ["on", "off"].includes(remember("night")) ? remember("night") : "";
const darkNow = () => (nightMode ? nightMode === "on" : isNight());
const scene = () => (nightMode === "on" && !isNight() ? "night" : partOfDay());
function paint() {
  const dark = darkNow();
  document.documentElement.dataset.time = dark ? "night" : "day";
  $("meta[name=theme-color]").content = dark ? "#5f3d59" : "#ffe3ed";
  $("#night").innerHTML = sprite(dark ? "sun" : "moon"); $("#night").setAttribute("aria-label", dark ? "Turn night mode off" : "Turn night mode on");
}
let both = remember("both") === "1"; // immersive reading: the book and its audiobook at the same time
let checkup = { running: false, left: 0, note: "" };
const shown = {};
let kobo = remember("kobo") === "1"; // tonight's ebook has to work on a Kobo
let top = remember("top") === "1"; // only the books other readers loved
// at: the book on the page now. trail: the ones before it, for going back.
const picks = { tonight: { mood: "any", at: null, trail: [], gone: new Set() }, listen: { mood: "any", at: null, trail: [], gone: new Set() }, take: { mood: "any", at: null, trail: [], gone: new Set() } };
for (const k in picks) { const [id, when] = remember(`at-${k}`).split("|"); if (Date.now() - when < 20 * 6e4) picks[k].at = id; } // phones reload pages a lot, so hold the place for a bit
let seen = {}; try { seen = JSON.parse(remember("seen") || "{}") || {}; } catch { /* start fresh */ }

async function api(url, method = "GET", body) {
  let r;
  try { r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Hold Please isn't running. Start it again in Terminal with npm start."); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && data.error === "locked") { lock(); throw new Error("Locked"); }
  if (!r.ok) throw new Error(data.error || "That didn't work.");
  return data;
}
let toastTimer;
function toast(msg, action, fn) {
  const t = $("#toast"); t.textContent = msg; clearTimeout(toastTimer);
  if (action) { const b = document.createElement("button"); b.textContent = action; b.onclick = () => { t.textContent = ""; fn(); }; t.append(b); }
  toastTimer = setTimeout(() => (t.textContent = ""), action ? 8000 : 4000);
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { if (e.message !== "Locked") toast(e.message); } };
const book = (id) => books.find((b) => b.id === id);
const patch = (id, data) => api(`/api/library/${encodeURIComponent(id)}`, "PATCH", data);
function lock() {
  $("main").innerHTML = `<form class="lock"><h1>Hold Please</h1><label for="code">Passcode</label><input id="code" type="password" autocomplete="current-password"><button class="go">Open my library</button></form>`;
  $(".lock").onsubmit = guard(async (e) => { e.preventDefault(); await api("/api/unlock", "POST", { passcode: $("#code").value }); location.reload(); });
}

// ---------- Covers ----------
const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const TINT = ["#ffd0e0", "#ffedb8", "#d3f0df", "#ffdcc6", "#ecd9f5", "#ffe3ed"], MOTIF = ["heart", "star", "flower", "moon", "paw"];
const drawn = (title) => `<div class="cover" aria-hidden="true" style="--c:${TINT[hash(title) % TINT.length]}">${sprite(MOTIF[(hash(title) >>> 4) % MOTIF.length])}<span>${esc(title.split(/[:(]/)[0].trim().slice(0, 44))}</span></div>`;
const big = (u) => link(u).replace(/(covers\.openlibrary\.org\/b\/id\/\d+)-M/, "$1-L");
const own = (u) => (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u || "") ? u : "");
const cover = (b) => link(b.cover_url) || own(b.cover_url) ? `<img class="cover" src="${own(b.cover_url) || big(b.cover_url)}" alt="" loading="lazy" data-t="${esc(b.title)}">` : drawn(b.title);
document.addEventListener("error", (e) => { if (e.target.matches?.("img.cover")) e.target.outerHTML = drawn(e.target.dataset.t); }, true);
// Some catalogs answer with a tiny blank or a logo instead of a cover.
document.addEventListener("load", (e) => { const t = e.target; if (t.matches?.("img.cover") && (t.naturalWidth < 70 || t.naturalWidth > t.naturalHeight * 1.3)) t.outerHTML = drawn(t.dataset.t); }, true);
let hunting = false;
// Fills in covers, page counts and years, one book at a time.
async function findCovers() {
  if (hunting) return; hunting = true;
  const redraw = () => { if ($("#sheet").open) return; if (view() === "shelf") renderShelf(); if (view() === "own") renderOwn(); };
  let n = 0, misses = 0;
  for (let b; (b = books.find((x) => !x.hunted && (x.cover_url === null || x.pages === null))); n++) {
    b.hunted = true;
    try { Object.assign(b, await api("/api/cover", "POST", { id: b.id })); } catch { break; }
    misses = b.pages === null ? misses + 1 : 0;
    if (misses >= 5) break; // the book sites are busy, so try again next time
    if (n % 12 === 0) redraw();
  }
  hunting = false; if (n) redraw();
}

// ---------- What's available ----------
const isPrint = (i) => i.format === "print" || i.format === "large print";
const online = (i) => ["libby", "cloud", "free"].includes(i.place);
// What each pick page is looking for
const suits = { tonight: (i) => online(i) && i.format === "ebook" && (!kobo || i.kobo || i.place !== "libby"), listen: (i) => online(i) && i.format === "audiobook", take: (i) => i.call && (!branch || i.place === branch) };
// Reaches a Kobo over Wi-Fi. cloudLibrary has had "Send to Kobo" since October 2026, for about 96% of its ebooks. Gutenberg books need a cable.
const airs = (i) => (i.place === "libby" && !!i.kobo) || i.place === "cloud";
const hours = (t) => { const [h, m] = String(t || "").split(":").map(Number); return h || m ? [h && `${h} hr`, m && `${m} min`].filter(Boolean).join(" ") : ""; };
const day = (s) => new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
function waitOf(i) {
  if (i.ready) return 0;
  if (i.due) return Math.max(1, Math.round((new Date(`${i.due}T12:00`) - Date.now()) / 864e5));
  return i.waitDays ?? 999;
}
const whose = (i) => (i.library ? `${i.placeName}, ${i.library}` : i.placeName);
function placeLine(i) {
  let s;
  if (i.ready) s = `<span class="yes">${i.call ? `${i.count} on the shelf` : i.place === "free" ? "Free to keep" : "Borrow now"}</span>${i.call ? ` <span class="call">${esc(i.call)}</span>` : ""}${/new|lucky/i.test(i.shelf || "") ? `<span>${esc(i.shelf)} section</span>` : ""}`;
  else s = `<span class="no">${i.call ? (i.due ? `Checked out, next one due ${day(i.due)}` : "Checked out") : i.waitDays ? `About a ${i.waitDays}-day wait` : "All copies out"}</span>`;
  const go = link(i.url);
  return `<li><b>${esc(whose(i))}</b><span>${FORMAT[i.format] || esc(i.format)}</span>${s}${go ? `<a href="${go}" target="_blank" rel="noopener noreferrer">${i.ready ? (i.call ? "See it" : i.place === "free" ? "Download" : "Borrow") : "Place a hold"}</a>` : ""}</li>`;
}
const problems = (a) => a?.problems?.length ? `<p class="warn">Couldn't check ${a.problems.map((p) => esc(p.library)).join(" or ")}, so it may still be there.</p>` : "";
function placeList(items) {
  // One of each first: a paper copy, an ebook, an audiobook. Large print only leads if it's all there is.
  items = [...items].sort((x, y) => waitOf(x) - waitOf(y) || (x.format === "large print") - (y.format === "large print"));
  const kind = (i) => (isPrint(i) ? "print" : i.format), now = items.filter((i) => i.ready), firsts = now.filter((i, n) => now.findIndex((x) => kind(x) === kind(i)) === n);
  const best = [...firsts, ...now.filter((i) => !firsts.includes(i))].slice(0, 3), show = best.length ? best : items.slice(0, 1), rest = items.filter((i) => !show.includes(i));
  return `<ul class="places">${show.map(placeLine).join("")}</ul>${rest.length ? `<details><summary>${plural(rest.length, "more option")}</summary><ul class="places">${rest.map(placeLine).join("")}</ul></details>` : ""}`;
}

// ---------- Front desk ----------
// By itself the bell keeps quiet at night. A tap always rings it.
const YOU_RANG = ["You rang?", "Front desk!", "Yes? How can I help?", "I heard you, I heard you.", "Ding! That's my favorite sound."];
let rang = 0, awake = 0, sayNow = () => greeting(), lightOut;
// After 9 the lamp is off and he naps. Ringing turns it on for half a minute.
const asleep = () => ["night", "late"].includes(scene()) && Date.now() >= awake;
function ring(tapped = false) {
  bell.until = Date.now() + 1200; awake = Date.now() + (["night", "late"].includes(scene()) ? 30000 : 3600); drawRoom();
  if (["night", "late"].includes(scene())) { clearTimeout(lightOut); lightOut = setTimeout(() => { drawRoom(); if (view() === "home") $("#headline").textContent = sayNow(); }, 30050); } setTimeout(() => drawRoom(), 1300);
  if (sound && (tapped || !isNight())) ding(tapped ? 0.35 : 0.22);
}
$("#bell").onclick = () => {
  const woke = asleep(); ring(true); $("#headline").textContent = woke ? greeting() : YOU_RANG[rang++ % YOU_RANG.length];
  clearTimeout(ring.back); ring.back = setTimeout(() => { if (view() === "home") $("#headline").textContent = sayNow(); }, 3500);
};
addEventListener("pointerdown", wake, { once: true });
const want = () => books.filter((b) => b.status === "want_to_read" && !b.owned);
const listens = (b) => (b.availability?.items || []).filter((i) => i.ready && i.format === "audiobook" && ["libby", "cloud"].includes(i.place));
// Read in one app, listen in the other: the two can't both be on Libby, or both on cloudLibrary.
// With a Kobo you read there and listen on your phone, so both can come from the same app.
const partner = (b, i) => listens(b).find((a) => a.place !== i.place || (kobo && airs(i)));
const pairs = (kind, b) => listens(b).length > 0 && (kind === "take" || b.availability.items.some((i) => i.ready && suits.tonight(i) && partner(b, i)));
const pairing = (kind) => both && kind !== "listen"; // an audiobook on its own has nothing to pair with
const ready = (kind, pair = pairing(kind), best = top) => want().filter((b) => (!pair || pairs(kind, b)) && (!best || isTop(b))).filter((b) => !(b.snoozed_until > new Date().toISOString()) && (b.availability?.items || []).some((i) => i.ready && suits[kind](i)));
const checkLine = () => checkup.running ? `Checking your libraries, ${plural(checkup.left, "book")} to go. <button data-checkup="stop">Stop</button>`
  : checkup.note ? `${esc(checkup.note)} <button data-checkup="go">Try again</button>`
  : want().some((b) => !b.availability) ? `${plural(want().filter((b) => !b.availability).length, "book")} not checked yet. <button data-checkup="go">Check them</button>` : "";
const daysTo = (d) => Math.round((new Date(`${d}T12:00`) - new Date(new Date().toDateString() + " 12:00")) / 864e5);
function dueText(b) {
  if (!b.due_at) return "";
  const n = daysTo(b.due_at);
  return `<em class="${n < 0 ? "late" : n < 4 ? "soon" : ""}">${n < 0 ? `${plural(-n, "day")} overdue` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due ${day(b.due_at)}`}</em>`;
}
const cameIn = (b) => (b.availability?.items || []).filter((i) => i.ready);
function askDue(b) {
  sheet(`<div class="top">${cover(b)}<div><h2>When is it due?</h2><div class="by">${esc(b.title)}</div></div><button class="x" data-close aria-label="Close">&times;</button></div><p>It's on your receipt or in your library account. Dewey will remind you on the front desk.</p><label class="lab" for="d-at">Due back</label><input id="d-at" type="date"><div class="foot"><button data-close>Skip</button><button class="red" id="d-go">Remind me</button></div>`);
  $("#d-go").onclick = guard(async () => { const v = $("#d-at").value; if (!v) return toast("Pick a date, or tap Skip"); await patch(b.id, { due_at: v }); $("#sheet").close(); await load(); toast("Got it, I'll remind you"); });
}
function renderHome() {
  const now = books.filter((b) => b.status === "reading").sort((a, b) => (a.due_at || "9").localeCompare(b.due_at || "9")), few = shown.now ??= 2, t = ready("tonight", false, false).length, k = ready("take", false, false).length, l = ready("listen", false, false).length;
  const none = !want().length;
  const watched = want().filter((b) => b.watching), arrived = watched.filter((b) => cameIn(b).length), waiting = watched.filter((b) => !cameIn(b).length), back = books.filter((b) => b.due_at && b.status !== "reading");
  mood = checkup.running && !t && !k ? "busy" : t || k || l ? "happy" : "sleepy";
  $("#headline").textContent = (sayNow = () => asleep() && !arrived.length && !none ? "Zzz... ring the bell if you need me." : say || (arrived.length ? `${arrived[0].title.split(/[:(]/)[0].trim().slice(0, 40)} is in!` : none ? "Front desk, Dewey speaking! What are we reading?" : checkup.running && !t && !k ? "Hold please, checking your libraries..." : greeting()))();
  drawRoom();
  const tonight = `<a class="big" href="#tonight">${sprite("moon")}<strong>Read one tonight</strong><span>${t ? `${plural(t, "book")} with no wait` : "No waiting, start right away"}</span></a>`;
  const take = `<a class="big" href="#take">${sprite("paw")}<strong>Take one home</strong><span>${k ? `${plural(k, "book")} on the shelf` : "On the shelf near you"}</span></a>`;
  const listen = `<a class="big" href="#listen">${sprite("ears")}<strong>Listen to one now</strong><span>${l ? `${plural(l, "audiobook")} with no wait` : "Audiobooks, right away"}</span></a>`;
  $("#desk").innerHTML = none
    ? `<div class="blank">${sprite("heart")}<h2>Your list is empty</h2><p>Add the books you want to read, and Dewey will look for every one of them in all your libraries.</p><a class="btn red" href="#add">Add books</a></div>`
    : `${arrived.map((b) => { const i = cameIn(b).sort((x, y) => (x.format === "audiobook") - (y.format === "audiobook"))[0]; return `<div class="now in">${cover(b)}<div><small>${i.call ? "On the shelf at" : i.format === "audiobook" ? "Audiobook free now on" : "Free now on"} ${esc(whose(i))}</small><strong>${esc(b.title)}</strong></div><button class="red" data-open="${esc(b.id)}">Go get it</button></div>`; }).join("")}
      <div class="bigs">${isNight() || partOfDay() === "evening" ? tonight + listen + take : take + tonight + listen}</div>
      ${now.slice(0, few).map((b) => `<div class="now">${cover(b)}<div><small>You're reading ${dueText(b)}</small><strong>${esc(b.title)}</strong></div><div class="acts"><button data-done="${esc(b.id)}">I finished it</button><button data-dnf="${esc(b.id)}">Not for me</button></div></div>`).join("")}${now.length > few ? `<p class="progress">You're reading ${plural(now.length - few, "more book")}. <button data-more="now">Show ${now.length - few === 1 ? "it" : "them"}</button></p>` : ""}
      ${back.map((b) => `<div class="now">${cover(b)}<div><small>Goes back to the library ${dueText(b)}</small><strong>${esc(b.title)}</strong></div><button data-back="${esc(b.id)}">I returned it</button></div>`).join("")}
      ${waiting.length ? `<p class="progress">Watching for ${waiting.slice(0, 4).map((b) => `<button data-open="${esc(b.id)}">${esc(b.title)}</button>`).join("")}${waiting.length > 4 ? ` and ${waiting.length - 4} more` : ""}</p>` : ""}
      <p class="progress" aria-live="polite">${checkLine()}</p>`;
}

// ---------- What it's about ----------
// One average from every place that has ratings. A place with more readers counts for more.
// Goodreads files don't say how many readers, so it counts as 200.
function ratingOf(b) {
  let n = 0, sum = 0, count = 0;
  for (const r of b.ratings || []) { const w = r.count || (r.from === "Goodreads" ? 200 : 0); n += w; sum += r.stars * w; count += r.count || 0; }
  return n ? { stars: sum / n, n, count } : null;
}
const isTop = (b) => { const r = ratingOf(b); return !!r && r.n >= 10 && r.stars >= 3.95; }; // shows as 4.0 or more
const topScore = (b) => { const r = ratingOf(b); return r ? (r.stars * r.n + 3.8 * 25) / (r.n + 25) : 0; }; // so one 5-star vote doesn't win
const ratingLine = (b) => { const r = ratingOf(b); return r ? `${r.stars.toFixed(1)} of 5 <span>(${r.count ? `${plural(r.count, "rating").replace(/^\d+/, (x) => (+x).toLocaleString("en-US"))}, ` : ""}${b.ratings.map((x) => esc(x.from)).join(" and ")})</span>` : ""; };
const seek = (b) => `${b.title.split(/[:(|]/)[0].trim()} ${b.author === "Unknown" ? "" : b.author}`.trim();
function about(b) {
  const long = (b.description || "").length > 300, pages = pagesOf(b);
  const facts = [pages ? plural(pages, "page") : "", ratingLine(b)].filter(Boolean);
  const out = (name, url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${name}</a>`;
  return `<div class="about" data-about="${esc(b.id)}">${facts.length ? `<p class="facts">${facts.map((f) => `<b>${f}</b>`).join("")}</p>` : ""}
    ${b.description ? `<p class="sum${long && !b.wide ? " short" : ""}">${esc(b.description).replace(/\n/g, "<br>")}</p>${long ? `<button class="morelink" data-wide="${esc(b.id)}">${b.wide ? "Show less" : "Read more"}</button>` : ""}` : `<p class="sum none">${b.detailed_at ? "No summary found for this one." : b.asking ? "Finding out what it's about..." : ""}</p>`}
    <p class="reviews">Reviews: ${out("Goodreads", `https://www.goodreads.com/search?${new URLSearchParams({ q: seek(b) })}`)} ${out("Amazon", amazon(b))} ${out("Fable", `https://www.google.com/search?${new URLSearchParams({ q: `${seek(b)} site:fable.co` })}`)}</p></div>`;
}
const redrawAbout = (b) => { for (const el of document.querySelectorAll("[data-about]")) if (el.dataset.about === b.id) el.outerHTML = about(b); };
async function learn(b) {
  if (b.detailed_at || b.asked) return;
  b.asking = b.asked = true; redrawAbout(b);
  try { Object.assign(b, await api("/api/details", "POST", { id: b.id })); } catch { /* the rest of the page still works */ }
  b.asking = false; redrawAbout(b);
}

// ---------- One pick at a time ----------
const salt = Math.random(); // a new shuffle every time the app opens
const seenAt = (kind, b) => seen[`${kind}:${b.id}`] || 0;
function pool(kind) {
  const p = picks[kind], test = MOODS.find((m) => m[0] === p.mood)[2];
  // Books he hasn't shown yet come first, then the ones from longest ago.
  let list = ready(kind).filter((b) => !p.gone.has(b.id) && test(b));
  // For the Kobo, only offer one that needs a cable when there's nothing that syncs by itself.
  if (kobo && kind === "tonight") { const easy = list.filter((b) => goodFor(kind, b).some(airs)); if (easy.length) list = easy; }
  return list.sort((a, b) => seenAt(kind, a) - seenAt(kind, b) || hash(a.id + salt + kind) - hash(b.id + salt + kind));
}
function choose(kind, list) {
  const p = picks[kind], here = list.find((b) => b.id === p.at);
  if (here || !list.length) return here;
  // Try not to give the same author or kind of book twice in a row.
  const last = book(p.trail.at(-1)), fresh = list.filter((b) => !seenAt(kind, b));
  const b = (last && fresh.slice(0, 15).find((x) => x.author !== last.author && !x.genres.slice(0, 2).some((g) => last.genres.slice(0, 2).includes(g)))) || list[0];
  if (!fresh.length && p.trail.length && !p.around) { p.around = true; toast("That's all of them, so I'm starting over"); }
  p.at = b.id; seen[`${kind}:${b.id}`] = Date.now();
  const all = Object.entries(seen); if (all.length > 1500) seen = Object.fromEntries(all.sort((x, y) => y[1] - x[1]).slice(0, 1200));
  remember("seen", JSON.stringify(seen)); remember(`at-${kind}`, `${b.id}|${Date.now()}`);
  return b;
}
const startOver = () => { for (const k in picks) Object.assign(picks[k], { at: null, trail: [], around: false, took: null }); };
const goodFor = (kind, b) => (b.availability?.items || []).filter((i) => i.ready && suits[kind](i) && (kind !== "tonight" || !both || partner(b, i)))
  .sort((a, b) => (kobo ? airs(b) - airs(a) : 0) || (a.format !== "ebook") - (b.format !== "ebook") || (a.place === "free") - (b.place === "free") || (b.count || 0) - (a.count || 0));
// Drawing the page again would slide the mood row back to the start, so put it back where it was.
function renderPick(kind) {
  const row = () => $(`#v-${kind} .chips`), at = row()?.scrollLeft || 0;
  drawPick(kind);
  if (at && row()) row().scrollLeft = at;
}
function drawPick(kind) {
  const p = picks[kind], out = $(`#v-${kind} .out`), all = ready(kind), list = pool(kind), b = choose(kind, list);
  const chips = MOODS.map(([id, name, test]) => [id, name, want().some(test)]).filter(([id, , n]) => n || id === "any" || id === p.mood)
    .map(([id, name]) => `<button data-mood="${id}" aria-pressed="${id === p.mood}">${name}</button>`).join("");
  const where = kind === "take" ? `<div class="bar"><label for="branch">I'm at</label><select id="branch"><option value="">any library</option>${Object.entries(BRANCH).map(([k, v]) => `<option value="${k}" ${k === branch ? "selected" : ""}>${v}</option>`).join("")}</select></div>` : "";
  const both = pairing(kind), e = kobo && kind === "tonight";
  const pair = `<div class="pair">${kind === "listen" ? "" : `<button data-both aria-pressed="${both}">Immersive</button>`}<button data-top aria-pressed="${top}">Top rated</button>${kind === "tonight" ? `<button data-kobo aria-pressed="${kobo}">Kobo</button>` : ""}${both || top || e ? `<span>${[both && (kind === "take" ? "Paper book here, audiobook ready online" : e ? "Read on your Kobo, listen on your phone" : "Read in one app, listen in the other"), e && !both && "Ebooks that work on your Kobo", top && "Readers gave these 4 or more out of 5"].filter(Boolean).join(". ")}</span>` : ""}</div>`;
  // How many there would be without the two buttons above
  if (e) kobo = false; // counted without the Kobo button, then put back
  const wide = both || top || e ? ready(kind, false, false).filter((x) => MOODS.find((m) => m[0] === p.mood)[2](x) && !p.gone.has(x.id)).length : 0;
  if (e) kobo = true;
  const widen = `<button class="red" data-plain>Show ${wide === 1 ? "it" : "them"} anyway</button>`, off = [both && "immersive reading", top && "top rated", e && "the Kobo button"].filter(Boolean).join(" and ");
  if (!b && all.length) {
    // Say why this mood is empty, and offer the nearest thing that isn't.
    const [, name, test] = MOODS.find((m) => m[0] === p.mood), mine = want().filter(test);
    const nowhere = mine.filter((x) => x.availability && !x.availability.items.length).length;
    out.innerHTML = `${where}${pair}<div class="chips" role="group" aria-label="Mood">${chips}</div><div class="blank">${sprite("moon")}<h2>Nothing in ${name} right now</h2>
      <p>${wide ? `But ${plural(wide, "book")} ${wide === 1 ? "is" : "are"} ready if you turn off ${off}.` : `You have ${plural(mine.length, "book")} like this on your list${nowhere ? `, and no library has ${nowhere === mine.length ? "them" : `${nowhere} of them`}` : ""}.`}</p>${wide ? widen : `<button data-mood="any">Surprise me</button>`}</div>`;
    return;
  }
  if (!b) {
    out.innerHTML = `${where}${pair}${all.length ? `<div class="chips">${chips}</div>` : ""}<div class="blank">${sprite("moon")}<h2>${all.length ? "Nothing in that mood" : wide ? "Nothing like that right now" : checkup.running ? "Still checking" : both ? "No matching pairs right now" : "Nothing's in right now"}</h2><p>${all.length ? "Try another mood, or let Dewey surprise you." : wide ? `${plural(wide, "book")} ${wide === 1 ? "is" : "are"} ready if you turn off ${off}.${top && want().some((x) => !x.rated_at) ? " Dewey is still looking up some of the ratings, too." : ""}` : checkup.running ? `Dewey has ${plural(checkup.left, "book")} left to look up. This page updates by itself.` : both ? "No book on your list has both ready in two different apps. Turn off immersive reading to see the rest." : kind === "take" && branch ? `Nothing on your list is on the shelf at ${BRANCH[branch]}. Try another library.` : "Dewey checks again every day."}</p>${!all.length && wide ? widen : ""}</div>`;
    return;
  }
  const items = goodFor(kind, b), i = items[0], from = i.place === "free" ? "Free to keep from Project Gutenberg" : kind !== "take" ? `Free now on ${i.placeName} with your ${i.library} card${e && airs(i) ? i.place === "cloud" ? ". Tap Send to Kobo when you borrow it" : ". Sync your Kobo after you borrow it" : ""}` : `On the shelf at ${i.placeName}`;
  const ear = both && partner(b, i);
  const listen = ear ? `<a class="btn" href="${link(ear.url)}" target="_blank" rel="noopener noreferrer">Audiobook on ${esc(ear.placeName)}</a>` : "";
  const read = `<a class="btn red" data-took="${esc(b.id)}" href="${link(i.url)}" target="_blank" rel="noopener noreferrer">${i.place === "free" ? both ? "Download the ebook" : "Download it" : `${both ? "Ebook" : kind === "listen" ? "Listen" : "Borrow"} on ${i.placeName}`}</a>`;
  const next = b.checking ? `<button class="red" disabled>Making sure it's still there</button>`
    : p.took === b.id ? `${both ? read + listen : ""}<p><b>${both ? "Did you get them both?" : "Did you get it?"}</b></p><div class="acts"><button class="red" data-status="reading" data-id="${esc(b.id)}">Yes, I'm ${kind === "listen" ? "listening to" : "reading"} it</button><button data-untake>Not yet</button></div>`
    : kind !== "take" ? read + listen
    : `<button class="red" data-status="reading" data-id="${esc(b.id)}">Got it, taking it home</button>${listen}`;
  out.innerHTML = `${where}${pair}<div class="chips" role="group" aria-label="Mood">${chips}</div>
    <article class="pick">${cover(b)}<div><h2>${esc(b.title)}</h2><p class="by">${esc(b.author)}</p>
      <p class="from">${esc(from)}${kind === "listen" && hours(i.length) ? `. ${hours(i.length)} long` : ""}</p>${e && !airs(i) ? `<p class="from cable">Getting this one on your Kobo takes your Mac and a cable</p>` : ""}${ear ? `<p class="from">Audiobook free now on ${esc(ear.placeName)} with your ${esc(ear.library)} card</p>` : ""}${kind === "take" ? `<p class="shelfmark"><span class="call">${esc(i.call)}</span>${/new|lucky/i.test(i.shelf || "") ? ` ${esc(i.shelf)} section` : ""}</p>` : ""}
      <p class="tags">${esc(b.genres.slice(0, 4).join(", "))}</p>${about(b)}<div class="cta">${next}${list.length > 1 ? `<button data-next>Pick another</button>` : ""}</div>
      <div class="small">${p.trail.length ? `<button data-prev>Go back one</button>` : ""}<button data-snooze="${esc(b.id)}">Not ${kind === "tonight" ? "tonight" : "today"}</button><button data-drop="${esc(b.id)}">Take it off my list</button></div></div></article>
    ${kind === "take" ? shelfList(list.filter((x) => x !== b)) : ""}`;
  learn(b);
  if (!b.checking && Date.now() - new Date(b.availability.checkedAt) > 15 * 6e4) recheck(kind, b);
}
// The checkup can be hours old, so look again before promising a book is there.
async function recheck(kind, b) {
  b.checking = true; renderPick(kind);
  try { b.availability = await api("/api/availability", "POST", { id: b.id }); } catch { b.availability.checkedAt = new Date().toISOString(); }
  b.checking = false;
  if (!goodFor(kind, b).length || (pairing(kind) && !pairs(kind, b))) toast(`${b.title} just got checked out, so here's another`);
  if (view() === kind) renderPick(kind);
}
function shelfList(list) {
  const n = shown.shelf ??= 15;
  const rows = list.map((b) => [b, goodFor("take", b)[0]]).sort((a, b) => a[1].placeName.localeCompare(b[1].placeName) || a[1].call.localeCompare(b[1].call, undefined, { numeric: true }));
  return rows.length ? `<h2 class="sub">Also on the shelf</h2><ul class="walk">${rows.slice(0, n).map(([b, i]) => `<li><button data-open="${esc(b.id)}">${esc(b.title)}</button><span class="by">${esc(b.author)}</span><span class="call">${esc(i.call)}</span>${branch ? "" : `<span>${esc(i.placeName)}</span>`}</li>`).join("")}</ul>${rows.length > n ? `<button data-more="shelf">Show more</button>` : ""}` : "";
}

// ---------- Can I get it? ----------
$("#quick").onsubmit = guard(async (e) => {
  e.preventDefault(); const q = $("#quick-q").value.trim(), out = $("#quick-out"); if (!q) return;
  out.innerHTML = `<p class="note">Hold please, looking for it...</p>`;
  try {
    const found = (await api(`/api/search?q=${encodeURIComponent(q)}`)).slice(0, 6);
    if (!found.length) { quick = null; out.innerHTML = noneForm("quick", q, "Couldn't find that one"); return; }
    quick = { found, at: 0, q }; await runQuick();
  } catch (err) { out.innerHTML = ""; throw err; }
});
async function runQuick() {
  const q = quick, b = q.found[q.at], n = q.at;
  b.busy = true; renderQuick();
  try { b.availability = await api("/api/availability", "POST", { title: b.title, author: b.author }); } finally { b.busy = false; }
  if (quick === q && q.at === n) { renderQuick(); if ((b.availability?.items || []).some((i) => i.ready)) ring(); }
}
function renderQuick() {
  if (!quick) return;
  const b = quick.found[quick.at], have = mine(b), items = (b.availability?.items || []).sort((x, y) => waitOf(x) - waitOf(y));
  $("#quick-out").innerHTML = `<div class="group"><h2>${b.busy ? "Checking everywhere" : items.some((i) => i.ready) ? "Yes, you can get it" : items.length ? "Not right now" : "No library has it"}</h2>${slip({ ...b, status: null, genres: [] }, `${have ? `<button data-open="${esc(have.id)}">${have.owned ? "You own this one" : "On your list"}</button>` : `<button class="red" data-quickadd>Add to my list</button>${b.busy || items.some((i) => i.ready) ? "" : `<button data-quickwatch>Tell me when it's in</button>`}`}${have && have.status === "want_to_read" && !have.owned && !items.some((i) => i.ready) ? watchButton(have) : ""}<button data-clear>Clear</button>`)}
    ${quick.none ? noneForm("quick", quick.q) : `<p class="note">${quick.found.length > 1 ? "Meant a different one?" : "Not the right book?"}</p><div class="tools">${quick.found.map((f, i) => i === quick.at ? "" : `<button data-q="${i}">${esc(f.title.slice(0, 50))}, ${esc(f.author)}</button>`).join("")}<button data-none="quick">None of these</button></div>`}</div>`;
}
const norm = (s) => { const t = String(s || "").toLowerCase(), v = t.split("(")[0].match(/\b(?:vol(?:ume)?|book|part)\.?\s*(\d+)\b/); return t.split(/[:(]/)[0].replace(/[^\p{L}\p{N}]+/gu, "") + (v ? `v${v[1]}` : ""); };
const mine = (b) => books.find((x) => x.id === b.id) || books.find((x) => alike(x, b));

// ---------- None of these ----------
// Search again by title and author, or just use what was typed.
const noneForm = (where, q = "", head = "Let's try it another way") => { const code = /^[\dXx\s-]{10,17}$/.test(q); return `<form class="byhand quick" data-where="${where}"><h2 class="sub">${head}</h2>
  <label class="lab" for="h-title">Title</label><input id="h-title" type="search" autocomplete="off" value="${code ? "" : esc(q)}"><label class="lab" for="h-author">Author</label><input id="h-author" type="search" autocomplete="off">
  <div class="acts"><button class="red">Search again</button><button type="button" data-hand>${where === "quick" ? "Check exactly this" : "Add it myself"}</button></div></form>`; };
const spotFor = { quick: "#quick-out", add: "#results", own: "#own-out" };
document.addEventListener("submit", guard(async (e) => {
  const f = e.target.closest(".byhand"); if (!f) return;
  e.preventDefault(); const title = $("#h-title").value.trim(), author = $("#h-author").value.trim(), where = f.dataset.where;
  if (!title && !author) return toast("Type a title or an author");
  $(".red", f).disabled = true; let found;
  try { found = await api(`/api/search?${new URLSearchParams({ title, author })}`); } finally { if (f.isConnected) $(".red", f).disabled = false; }
  if (!found.length) return toast(`Still no luck. Tap "${$("[data-hand]", f).textContent}" to use what you typed`);
  await useFound(where, found, title || author);
}));
async function useFound(where, found, q) {
  if (where === "quick") { quick = { found: found.slice(0, 6), at: 0, q }; await runQuick(); }
  else if (where === "add") { results = found; searched = q; renderResults(); }
  else { choices = found.slice(0, 6); asked = q; none = false; drawOwn(); }
}
async function useTyped(f) {
  const title = $("#h-title").value.trim(), author = $("#h-author").value.trim(), where = f.dataset.where;
  if (!title) return toast("Type the title first");
  if (where === "own") { choices = []; asked = ""; none = false; await shelve({ title, author }, $("#own-read").checked); drawOwn(); }
  else await useFound(where, [{ title, author }], title);
}
const watchButton = (b, cls = "") => `<button type="button" class="${cls}" data-watch="${esc(b.id)}" aria-pressed="${!!b.watching}">${b.watching ? "Stop watching" : "Tell me when it's in"}</button>`;

// ---------- Everything on the list ----------
const fits = (i) => (!format || (format === "print" ? isPrint(i) : i.format === format)) && (!where || (where === "home" ? ["libby", "cloud", "free"].includes(i.place) : i.place === where));
function slip(b, acts) {
  const a = b.availability, items = (a?.items || []).filter(b.status ? fits : () => true).sort((x, y) => waitOf(x) - waitOf(y)), now = items.some((i) => i.ready);
  const stamp = b.busy ? `<div class="stamp wait">Checking</div>` : !a || now ? "" : items.length ? `<div class="stamp wait">${waitOf(items[0]) < 999 ? plural(waitOf(items[0]), "day") : "Checked out"}</div>` : a.problems?.length ? `<div class="stamp wait">Not sure</div>` : "";
  return `<article class="slip">${cover(b)}<div class="body"><h3>${b.status ? `<button data-open="${esc(b.id)}">${esc(b.title)}</button>` : esc(b.title)}</h3><div class="by">${esc(b.author)}</div>${a ? `${placeList(items)}${problems(a)}` : ""}</div>${stamp}<div class="acts">${acts}</div></article>`;
}
function renderAll() {
  const list = want(), of = (b) => (b.availability?.items || []).filter(fits), nearest = (b) => Math.min(...of(b).map(waitOf));
  const now = list.filter((b) => of(b).some((i) => i.ready)), wait = list.filter((b) => b.availability && !now.includes(b) && of(b).length).sort((a, b) => nearest(a) - nearest(b)), none = list.filter((b) => b.availability && !of(b).length);
  const group = (name, sub, l) => { const n = shown[name] ??= 10; return l.length ? `<div class="group"><h2>${name}<small>${plural(l.length, "book")}${sub ? `, ${sub}` : ""}</small></h2>${l.slice(0, n).map((b) => slip(b, `<button data-status="reading" data-id="${esc(b.id)}">I got it</button><button data-check="${esc(b.id)}">Check again</button>${of(b).some((i) => i.ready) ? "" : watchButton(b)}`)).join("")}${l.length > n ? `<button data-more="${name}">Show ${Math.min(l.length - n, 20)} more</button>` : ""}</div>` : ""; };
  $("#all-progress").innerHTML = checkLine();
  $("#all-list").innerHTML = group("Ready now", "", now) + group("Worth the wait", "soonest first", wait) + group(where || format ? "Not with those filters" : "No library has it", where || format ? "" : "ask your library about interlibrary loan", none);
}

// ---------- My books ----------
const ICON = { want_to_read: "heart", reading: "mark", finished: "star", dropped: "moon" };
const pagesOf = (b) => b.total_pages || b.pages || 0, surname = (b) => (b.author || "").replace(/,? (jr|sr|ph\.?d|md)\.?$/i, "").split(" ").pop();
const byTitle = (a, b) => a.title.replace(/^(the|an?) /i, "").localeCompare(b.title.replace(/^(the|an?) /i, ""), undefined, { numeric: true });
// Books that don't have the number yet always go last, whichever way it's sorted.
const byNumber = (of, way) => (a, b) => !of(a) - !of(b) || (of(a) - of(b)) * way || byTitle(a, b);
const pagesTag = (b) => pagesOf(b) && plural(pagesOf(b), "page"), date = (s) => (s ? Date.parse(String(s).replace(" ", "T")) || 0 : 0);
const canGet = (b) => { const l = b.availability?.items || []; return !b.availability ? 5e3 : l.length ? Math.min(...l.map(waitOf)) : 4e3; };
let dice = Math.random();
const SORTS = {
  recent: [], oldest: [(a, b) => books.indexOf(b) - books.indexOf(a)], title: [byTitle], author: [(a, b) => surname(a).localeCompare(surname(b)) || byTitle(a, b)],
  short: [byNumber(pagesOf, 1), pagesTag], long: [byNumber(pagesOf, -1), pagesTag], newest: [byNumber((b) => b.year, -1), (b) => b.year], classic: [byNumber((b) => b.year, 1), (b) => b.year],
  soon: [(a, b) => canGet(a) - canGet(b) || byTitle(a, b)], top: [byNumber(topScore, -1), (b) => { const r = ratingOf(b); return r && `${r.stars.toFixed(1)} of 5`; }], rating: [byNumber((b) => b.rating, -1), (b) => b.rating && `You gave it ${b.rating}`], done: [byNumber((b) => date(b.finished_at), -1)], shuffle: [(a, b) => hash(a.id + dice) - hash(b.id + dice)],
};
function renderShelf() {
  const q = norm($("#shelf-q").value), sort = SORTS[$("#sort").value] ? $("#sort").value : "recent", [by, tag] = SORTS[sort];
  const list = books.filter((b) => !b.owned && (!status || b.status === status) && (!q || norm(b.title).includes(q) || norm(b.author).includes(q)));
  if (by) list.sort(by);
  const missing = tag ? list.filter((b) => !tag(b)).length : 0, what = sort === "short" || sort === "long" ? "page count" : sort === "top" || sort === "rating" ? "rating" : "year";
  $("#sort-note").textContent = missing ? hunting && what !== "rating" ? `Dewey is still looking up ${plural(missing, what)}. Those books are at the end for now.` : `${plural(missing, "book")} with no ${what} ${missing === 1 ? "is" : "are"} at the end.` : "";
  const n = shown.grid ??= 60;
  $("#bookcase").innerHTML = list.length ? list.slice(0, n).map((b) => {
    const pct = b.status === "reading" && b.total_pages ? Math.min(100, Math.round((b.progress / b.total_pages) * 100)) : null;
    return `<button class="tile" data-open="${esc(b.id)}">${cover(b)}<strong>${esc(b.title)}</strong><small>${esc(b.author)}</small>${tag?.(b) ? `<small class="fact">${tag(b)}</small>` : ""}${b.loan_id ? `<small>Lent to ${esc(b.borrower_name)}</small>` : ""}${pct === null ? "" : `<div class="hp"><i style="width:${pct}%"></i></div><small>${pct}% read</small>`}${sprite(ICON[b.status])}<span hidden>${LABEL[b.status]}</span></button>`;
  }).join("") + (list.length > n ? `<button data-more="grid" style="align-self:center">Show more</button>` : "") : `<div class="blank" style="grid-column:1/-1">${sprite("star")}<h2>${books.some((b) => !b.owned) ? "No books match" : "No books yet"}</h2><p>${books.some((b) => !b.owned) ? "Try another filter." : "Add your first book, or import your list."}</p></div>`;
}

// ---------- My shelf: the books at home ----------
function renderOwn() {
  const all = books.filter((b) => b.owned), show = $("#own-show").value, by = SORTS[$("#own-sort").value][0], unread = all.filter((b) => b.status === "want_to_read").length;
  const list = all.filter((b) => !show || (show === "finished" ? b.status === "finished" : b.status === "want_to_read"));
  if (by) list.sort(by);
  renderToBuy(); $("#own-choose").hidden = !books.some((b) => b.status === "finished" && !b.owned);
  $("#own-count").textContent = all.length ? `${plural(all.length, "book")} at home${unread ? `, ${unread} not read yet` : ""}` : "";
  $("#own-bar").hidden = !all.length; $("#own-pick").hidden = !unread;
  $("#case").innerHTML = list.map((b) => `<button class="spot" data-open="${esc(b.id)}" aria-label="${esc(b.title)} by ${esc(b.author)}${b.status === "want_to_read" ? "" : `, ${LABEL[b.status]}`}" title="${esc(b.title)}">${cover(b)}${b.status === "want_to_read" ? "" : sprite(ICON[b.status])}</button>`).join("")
    || `<p class="bare">${all.length ? "Nothing here with that filter" : "Only the worthy ones go here. Choose from the books you've read, or scan one."}</p>`;
}
// A web app like this has no way into an Amazon wish list, so open the book there, one tap from "Add to List".
const amazon = (b) => `https://www.amazon.com/s?${new URLSearchParams({ k: seek(b), i: "stripbooks" })}`;
const amazonLink = (b, cls = "btn") => `<a class="${cls}" href="${esc(amazon(b))}" target="_blank" rel="noopener noreferrer">Find on Amazon</a>`;
let wishlist = "";
// Read from the library, loved it, not bought yet
function renderToBuy() {
  const l = books.filter((b) => b.worthy && !b.owned);
  const wish = link(wishlist) ? `<div class="wish"><a class="btn" href="${link(wishlist)}" target="_blank" rel="noopener noreferrer">My Amazon wish list</a><button data-share>Share it</button></div>` : "";
  $("#tobuy").innerHTML = l.length || wish ? `<h2 class="sub">Worthy, but not bought yet</h2>${wish}${l.map((b) => `<div class="now">${cover(b)}<div><small>${esc(b.author)}</small><strong>${esc(b.title)}</strong></div><div class="acts">${amazonLink(b)}<button class="red" data-bought="${esc(b.id)}">I have it now</button><button data-unworthy="${esc(b.id)}">Never mind</button></div></div>`).join("")}` : "";
}
$("#own-choose").onclick = () => {
  const l = books.filter((b) => b.status === "finished" && !b.owned).sort(byTitle), on = new Set();
  sheet(`<div class="top" style="grid-template-columns:1fr 44px"><h2>Which ones are worthy?</h2><button class="x" data-close aria-label="Close">&times;</button></div><p>Tap the books, then say if you own them or want to buy them.</p>
    <div class="choose">${l.map((b) => `<button type="button" data-w="${esc(b.id)}" aria-pressed="false" aria-label="${esc(b.title)} by ${esc(b.author)}" title="${esc(b.title)}">${cover(b)}${sprite("heart")}</button>`).join("") || "<p>No finished books here yet.</p>"}</div>
    <div class="foot stick"><button id="w-buy" disabled>Want to buy</button><button id="w-own" class="red" disabled>I own these</button></div>`);
  $(".choose").onclick = (e) => { const t = e.target.closest("[data-w]"); if (!t) return; const id = t.dataset.w, now = !on.has(id); now ? on.add(id) : on.delete(id); t.setAttribute("aria-pressed", now); $("#w-buy").disabled = $("#w-own").disabled = !on.size; $("#w-own").textContent = on.size ? `I own these ${on.size}` : "I own these"; if (on.size === 1) $("#w-own").textContent = "I own this one"; };
  const go = (owned) => guard(async () => { await api("/api/shelve", "POST", { ids: [...on], owned }); $("#sheet").close(); await load(); toast(owned ? `${plural(on.size, "book")} earned a spot on your shelf` : `${plural(on.size, "book")} added to your buy list`); });
  $("#w-own").onclick = go(true); $("#w-buy").onclick = go(false);
};
$("#own-show").onchange = $("#own-sort").onchange = renderOwn;
$("#own-pick").onclick = () => { const l = books.filter((b) => b.owned && b.status === "want_to_read"); openBook(l[Math.random() * l.length | 0].id); };
// A handheld scanner types the number and presses Enter, so books can be scanned
// one after another without waiting. Each one takes its turn in line.
let line = Promise.resolve(), scanned = [], choices = [], asked = "", none = false; // asked: what was typed; none: "None of these" was tapped
const drawOwn = () => { $("#own-out").innerHTML = `${none ? noneForm("own", asked, choices.length ? undefined : "Couldn't find that one") : choices.map((b, i) => `<article class="slip">${cover(b)}<div class="body"><h3>${esc(b.title)}</h3><div class="by">${esc(b.author)}</div></div><div class="acts"><button class="red" data-shelve="${i}">Put on my shelf</button></div></article>`).join("") + (choices.length ? `<div class="tools"><button data-none="own">None of these</button><button data-ownclear>Never mind</button></div>` : "")}${scanned.length ? `<ul class="log">${scanned.slice(0, 8).map((s, i) => `<li>${esc(s.text || s)}${s.undo ? ` <button class="textlink" data-unshelve="${i}">Undo</button>` : ""}</li>`).join("")}</ul>` : ""}`; };
async function shelve(b, read) {
  const r = await api("/api/library", "POST", { book: b, status: read ? "finished" : "want_to_read", owned: true });
  scanned.unshift(!r.already ? { text: `Added ${r.title}`, undo: () => api(`/api/library/${encodeURIComponent(r.id)}`, "DELETE") }
    : r.moved ? { text: `Moved ${r.title} from your list to your shelf`, undo: () => patch(r.id, { owned: false, ...r.was }) } : { text: `${r.title} is already on your shelf` });
  await load(); findCovers();
}
$("#own-add").onsubmit = (e) => {
  e.preventDefault(); const q = $("#own-q").value.trim(), read = $("#own-read").checked, code = q.replace(/[-\s]/g, ""), isbn = /^(97[89]\d{10}|\d{9}[\dXx])$/.test(code);
  if (!q) return; $("#own-q").value = ""; $("#own-q").focus();
  line = line.then(async () => {
    try {
      const found = await api(`/api/search?q=${encodeURIComponent(q)}`);
      none = false; asked = q;
      if (isbn && found.length) { choices = []; await shelve({ ...found[0], isbn: code }, read); }
      else if (found.length) choices = found.slice(0, 5);
      else { choices = []; none = true; }
    } catch (err) { if (err.message !== "Locked") scanned.unshift(`${q}: ${err.message}`); }
    drawOwn();
  });
};

function sheet(html) { const d = $("#sheet"); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; }
const hearts = (n) => `${n % 1 ? `<p class="quarter">You gave it ${n}. Tap a heart to change it.</p>` : ""}<div class="stars" id="e-stars">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-n="${i}" aria-label="${plural(i, "heart")}" class="${i <= Math.round(n) ? "on" : ""}">${sprite("heart")}</button>`).join("")}</div>`;
function bindHearts(set) { let v = set.start; $("#e-stars").onclick = (e) => { const n = +e.target.closest("button")?.dataset.n; if (!n) return; v = v === n ? 0 : n; for (const x of e.currentTarget.children) x.classList.toggle("on", x.dataset.n <= v); set.to(v); }; }
function openBook(id) {
  const b = book(id); if (!b) return;
  let rating = b.rating || 0, st = b.status;
  sheet(`<div class="top">${cover(b)}<div><h2>${esc(b.title)}</h2><div class="by">${esc(b.author)}${b.year ? `, ${esc(b.year)}` : ""}</div></div><button class="x" data-close aria-label="Close">&times;</button></div>
    ${b.owned ? `<div class="seg offshelf"><button id="e-off">Take it off my shelf</button><button id="e-gone">Delete it</button></div>` : ""}${about(b)}${st === "want_to_read" && b.availability?.items?.length ? placeList([...b.availability.items].sort((x, y) => waitOf(x) - waitOf(y))) : ""}
    <form id="edit"><span class="lab">Status</span><div class="seg" id="e-status">${Object.entries(LABEL).map(([k, v]) => `<button type="button" data-v="${k}" aria-pressed="${k === st}">${v}</button>`).join("")}</div>
    <div class="two" id="e-pages" ${st === "reading" ? "" : "hidden"}><div><label class="lab" for="e-at">Page I'm on</label><input id="e-at" type="number" min="0" inputmode="numeric" value="${b.progress || ""}"></div><div><label class="lab" for="e-of">Out of</label><input id="e-of" type="number" min="0" inputmode="numeric" value="${b.total_pages || ""}"></div></div>
    <div id="e-duebox" ${st === "reading" || b.due_at ? "" : "hidden"}><label class="lab" for="e-due">Due back at the library</label><input id="e-due" type="date" value="${esc(b.due_at || "")}"></div>
    <span class="lab">My rating</span>${hearts(rating)}
    <label class="lab" for="e-review">My notes</label><textarea id="e-review" rows="3">${esc(b.review_text)}</textarea>
    ${b.owned ? "" : `<label class="tick"><input id="e-own" type="checkbox">It's on my shelf at home</label><label class="tick"><input id="e-worthy" type="checkbox" ${b.worthy ? "checked" : ""}>Worthy of my shelf, I want to buy it</label>`}</form>
    <div class="small"><label class="textlink">${b.cover_url ? "Use a different picture" : "Add a picture of the cover"}<input id="e-pic" type="file" accept="image/*"></label>${b.owned ? "" : amazonLink(b, "textlink")}${st === "want_to_read" && !b.owned ? watchButton(b, "textlink") : ""}</div>
    ${b.loan_id ? `<p class="lab">Lent to ${esc(b.borrower_name)} on ${day(b.loaned_at)}${b.due_date ? `, due back ${day(b.due_date)}` : ""}</p><div class="seg"><button id="l-back">It's back</button></div>` : ""}
    <div class="foot">${b.owned ? "" : `<button id="e-remove">Delete it</button>`}<button class="red" form="edit">Save</button></div>`);
  learn(b);
  $("#e-status").onclick = (e) => { const v = e.target.dataset.v; if (!v) return; st = v; for (const x of e.currentTarget.children) x.setAttribute("aria-pressed", x.dataset.v === v); $("#e-pages").hidden = v !== "reading"; $("#e-duebox").hidden = v !== "reading" && !$("#e-due").value; };
  bindHearts({ start: rating, to: (v) => (rating = v) });
  $("#edit").onsubmit = guard(async (e) => {
    e.preventDefault(); const was = b.status;
    const saved = await patch(id, { status: st, due_at: $("#e-due").value, rating, review_text: $("#e-review").value, worthy: !!$("#e-worthy")?.checked, owned: $("#e-own")?.checked, progress: $("#e-at").value, total_pages: $("#e-of").value });
    $("#sheet").close(); await load();
    if (saved.finished || (st === "finished" && was === "reading")) finished(b.title); else toast("Saved");
  });
  $("#e-pic").onchange = guard(async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let pic; try { pic = await createImageBitmap(f); } catch { throw new Error("That picture didn't work. Try a JPG or PNG."); }
    const c = document.createElement("canvas"), k = Math.min(1, 400 / pic.width, 640 / pic.height);
    c.width = Math.round(pic.width * k); c.height = Math.round(pic.height * k); c.getContext("2d").drawImage(pic, 0, 0, c.width, c.height);
    await patch(id, { cover: c.toDataURL("image/jpeg", 0.82) }); await load(); openBook(id); toast("Looks good!");
  });
  const gone = $("#e-remove") || $("#e-gone"); gone.onclick = guard(async () => { $("#sheet").close(); await remove(id); });
  if ($("#e-off")) $("#e-off").onclick = guard(async () => {
    await patch(id, { owned: false }); $("#sheet").close(); await load();
    toast(`Took ${b.title} off your shelf. It's still in My list`, "Undo", guard(async () => { await patch(id, { owned: true }); await load(); }));
  });
  if ($("#l-back")) $("#l-back").onclick = guard(async () => { await api(`/api/loans/${b.loan_id}/return`, "PATCH"); $("#sheet").close(); toast("Welcome back, book"); await load(); });
}
async function remove(id) {
  const b = book(id), { removed } = await api(`/api/library/${encodeURIComponent(id)}`, "DELETE");
  await load();
  if (removed) toast(`Deleted ${b.title}`, "Undo", guard(async () => { await api(`/api/library/${encodeURIComponent(id)}/restore`, "POST", removed); await load(); }));
}
// Finished one? Straight on to the next.
function finished(title) { startOver(); $("#tonight-title").textContent = "Nice! What are you in the mood for next?"; location.hash = "tonight"; toast(`You finished ${title}!`); show(); }
function finishSheet(id) {
  const b = book(id); let v = b.rating || 0;
  sheet(`<div class="top">${cover(b)}<div><h2>You finished it!</h2><div class="by">${esc(b.title)}</div></div><button class="x" data-close aria-label="Close">&times;</button></div><span class="lab">How was it?</span>${hearts(v)}<label class="tick" ${b.owned ? "hidden" : ""}><input id="f-worthy" type="checkbox">Worthy of my shelf, I want to buy it</label><div class="foot"><button class="red" id="f-go">Find my next book</button></div>`);
  bindHearts({ start: v, to: (n) => (v = n) });
  $("#f-go").onclick = guard(async () => { await patch(id, { status: "finished", rating: v, ...($("#f-worthy").checked && { worthy: true }) }); $("#sheet").close(); await load(); finished(b.title); });
}

// ---------- Adding ----------
$("#search").onsubmit = guard(async (e) => { e.preventDefault(); const q = $("#search-q").value.trim(); if (q) await find(q); });
let searched = "";
async function find(q) {
  searched = q;
  $("#results").innerHTML = `<p class="note">Searching</p>`;
  try { results = await api(`/api/search?q=${encodeURIComponent(q)}`); } catch (e) { $("#results").innerHTML = ""; throw e; }
  renderResults();
}
function renderResults() {
  $("#results").innerHTML = results.length ? results.map((b, i) => { const have = mine(b); return `<article class="slip">${cover(b)}<div class="body"><h3>${esc(b.title)}</h3><div class="by">${esc(b.author)}${b.year ? `, ${esc(b.year)}` : ""}</div></div><div class="acts">${have ? `<button data-open="${esc(have.id)}">On your ${have.owned ? "shelf" : "list"}</button>${have.owned ? "" : `<button data-own="${i}">I own it</button>`}` : `<button class="red" data-add="${i}" data-st="want_to_read">Want to read</button><button data-add="${i}" data-st="reading">Reading</button><button data-add="${i}" data-st="finished">Finished</button><button data-own="${i}">I own it</button>`}</div></article>`; }).join("") + `<div class="tools"><button data-none="add">None of these</button></div>` : noneForm("add", searched, "Couldn't find that one");
}
async function add(b, st) {
  const r = await api("/api/library", "POST", { book: b, status: st }); await load();
  toast(r.already ? "You already have that one" : `Added ${b.title}`); findCovers();
  if (!r.already && st === "want_to_read") watchCheckup(await api("/api/checkup", "POST", {}));
}
const splitNames = (s) => { const out = []; for (const n of String(s || "").split(",").map((x) => x.trim()).filter(Boolean)) /^(jr|sr|ii|iii|iv|ph\.?d|m\.?d)\.?$/i.test(n) && out.length ? (out[out.length - 1] += ` ${n}`) : out.push(n); return [...new Set(out)]; };
// Shows what's new before anything changes, so deleted books don't sneak back in.
async function reviewImport(list) {
  const r = await api("/api/import/goodreads", "POST", { books: list, preview: true });
  if (!r.news.length && !r.updated) return toast("Everything was already up to date");
  sheet(`<div class="top" style="grid-template-columns:1fr 44px"><h2>${r.news.length ? plural(r.news.length, "new book") : "Nothing new to add"}</h2><button class="x" data-close aria-label="Close">&times;</button></div>
    <p>${r.updated ? `Dewey will also fill in details for ${plural(r.updated, "book")} you already have, like your ratings and the dates you finished.` : ""}${r.news.length ? " Uncheck any you don't want." : ""}</p>
    ${r.news.map((i) => `<label class="tick"><input type="checkbox" checked value="${i}"><span>${esc(list[i].title)}, <span class="by">${esc(list[i].author)}</span></span></label>`).join("")}<div class="foot stick"><button data-close>Cancel</button><button class="red" id="i-go">Import</button></div>`);
  $("#i-go").onclick = guard(async () => { const no = new Set([...document.querySelectorAll("#sheet .tick input:not(:checked)")].map((x) => +x.value)); $("#i-go").disabled = true; $("#i-go").textContent = "Importing"; try { await importBooks(list.filter((_, i) => !no.has(i))); $("#sheet").close(); location.hash = "home"; } catch (e) { $("#i-go").disabled = false; $("#i-go").textContent = "Import"; throw e; } });
}
async function importBooks(list) {
  const r = await api("/api/import/goodreads", "POST", { books: list });
  await load();
  toast([r.imported && `Added ${plural(r.imported, "book")}`, r.updated && `${r.imported ? "updated" : "Updated"} ${plural(r.updated, "book")}`].filter(Boolean).join(", ") || "Everything was already up to date");
  findCovers(); watchCheckup(await api("/api/checkup"));
}
// A real CSV reader: reviews can contain commas, quotes and line breaks.
function csv(t) {
  const rows = [[""]]; let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i], row = rows.at(-1);
    if (quoted) { if (c === '"' && t[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') quoted = false; else row[row.length - 1] += c; }
    else if (c === '"') quoted = true; else if (c === ",") row.push(""); else if (c === "\n") rows.push([""]); else if (c !== "\r") row[row.length - 1] += c;
  }
  const head = rows.shift().map((h) => h.replace(/^\ufeff/, "").trim());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}
$("#import").onclick = () => $("#csv").click();
$("#csv").onchange = guard(async (e) => {
  const f = e.target.files[0]; if (!f) return; const rows = csv(await f.text()); e.target.value = "";
  if (!rows[0] || !("Exclusive Shelf" in rows[0])) throw new Error("That file isn't a Goodreads-style book list.");
  const date = (s) => (s ? s.replaceAll("/", "-") : null), st = { read: "finished", "currently-reading": "reading" };
  const code = (v) => (v || "").replace(/[^\dXx]/g, "");
  await reviewImport(rows.reverse().map((b) => {
    const names = splitNames([b.Author, b["Additional Authors"]].filter(Boolean).join(","));
    return { title: b.Title, author: names[0], people: names.join(", "), isbn: code(b.ISBN13) || code(b.ISBN) || null, year: b["Original Publication Year"] || b["Year Published"], pages: b["Number of Pages"], rating: b["My Rating"], average: b["Average Rating"], review: (b["My Review"] || "").replace(/<br\s*\/?>/g, "\n"), owned: +b["Owned Copies"] > 0, date_added: date(b["Date Added"]), date_read: date(b["Date Read"]), status: st[b["Exclusive Shelf"]] || "want_to_read", moods: (b.Moods || "").split(", ").filter(Boolean) };
  }));
});
$("#paste").onclick = () => {
  let st = "want_to_read", picked = false, fable = null;
  sheet(`<div class="top" style="grid-template-columns:1fr 44px"><h2>Paste from Fable</h2><button class="x" data-close aria-label="Close">&times;</button></div>
    <p>Open a list on Fable, scroll to the end, select everything, copy it, and paste it here. Dewey adds the new ones and updates the ones you already have.</p>
    <span class="lab">These books are</span><div class="seg" id="p-status">${Object.entries(LABEL).map(([k, v]) => `<button data-v="${k}" aria-pressed="${k === st}">${v}</button>`).join("")}</div>
    <label class="lab" for="p-text">Pasted list</label><textarea id="p-text" rows="6"></textarea><div id="p-found"></div><div class="foot"><button class="red" id="p-go" disabled>Update my books</button></div>`);
  const RANK = ["want_to_read", "reading", "finished"], mark = () => { for (const x of $("#p-status").children) x.setAttribute("aria-pressed", x.dataset.v === st); };
  const look = () => {
    const l = readFable($("#p-text").value); fable = l.books.length ? l : null;
    if (!fable) { $("#p-found").innerHTML = $("#p-text").value.trim() ? `<p><b>Dewey can't find any books in that.</b> Copy the whole list page, starting from the list's name.</p>` : ""; $("#p-go").disabled = true; return; }
    if (!picked && l.status) { st = l.status; mark(); }
    const news = [], moves = [];
    l.books.forEach((b, i) => { const have = mine(b); if (!have) news.push(i); else if (RANK.indexOf(st) > RANK.indexOf(have.status)) moves.push(i); });
    $("#p-found").innerHTML = `<p><b>${plural(l.books.length, "book")} found${news.length ? `, ${news.length} new` : ""}${moves.length ? `, ${moves.length} to update` : ""}</b></p>${l.total > l.books.length ? `<p class="warn">This list has ${l.total} books, so ${l.total - l.books.length} didn't copy. You can still add these.</p>` : ""}${[...moves, ...news].map((i) => `<label class="tick"><input type="checkbox" checked value="${i}"><span>${esc(l.books[i].title)}, <span class="by">${esc(l.books[i].author)}</span></span></label>`).join("")}`;
    $("#p-go").disabled = !(news.length + moves.length);
  };
  $("#p-text").oninput = look;
  $("#p-status").onclick = (e) => { const v = e.target.dataset.v; if (!v) return; st = v; picked = true; mark(); look(); };
  $("#p-go").onclick = guard(async () => { const ids = [...document.querySelectorAll("#p-found input:checked")].map((x) => +x.value); $("#sheet").close(); await importBooks(ids.reverse().map((i) => ({ ...fable.books[i], status: st }))); });
};
let scanning = false;
$("#scan").onclick = guard(async () => {
  if (scanning) return stopScan();
  if (!navigator.mediaDevices) throw new Error("The camera only works on this computer or over https.");
  if (!window.Quagga) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/quagga/0.12.1/quagga.min.js"; s.onload = ok; s.onerror = () => no(new Error("Couldn't load the scanner.")); document.head.append(s); });
  $("#scanner").hidden = false;
  Quagga.init({ inputStream: { type: "LiveStream", target: $("#camera"), constraints: { facingMode: "environment" } }, decoder: { readers: ["ean_reader"] }, locate: true }, (err) => {
    if (err) { $("#scanner").hidden = true; return toast("Couldn't open the camera. Check that it's allowed."); }
    scanning = true; $("#scan").textContent = "Stop scanning"; Quagga.start();
  });
  let seen = "", times = 0;
  Quagga.offDetected(); Quagga.onDetected((r) => { const c = r.codeResult.code; if (!/^97[89]/.test(c)) return; times = c === seen ? times + 1 : 1; seen = c; if (times >= 3) { stopScan(); guard(find)(c); } });
});
function stopScan() { if (scanning) Quagga.stop(); scanning = false; $("#scanner").hidden = true; $("#scan").textContent = "Scan a barcode"; }

// ---------- The daily checkup ----------
let watching = null, lastLeft = -1;
function watchCheckup(state) {
  checkup = state; clearTimeout(watching);
  if (state.running) watching = setTimeout(guard(async () => {
    const s = await api("/api/checkup"); checkup = s;
    if ((!s.running || Math.abs(lastLeft - s.left) >= 25) && !$("#sheet").open) { lastLeft = s.left; await load(); } else if (view() === "home") $("#desk .progress") && ($("#desk .progress").innerHTML = checkLine());
    watchCheckup(s);
  }), 3000);
}

// ---------- Getting around ----------
const VIEWS = { home: renderHome, tonight: () => renderPick("tonight"), listen: () => renderPick("listen"), take: () => renderPick("take"), all: renderAll, shelf: renderShelf, own: renderOwn, add: () => {}, more: () => { $("#sound").checked = sound; $("#night-mode").value = nightMode; } };
const view = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "home");
function show() {
  const v = view(); if (!$("#v-home")) return;
  paint();
  for (const k in VIEWS) $(`#v-${k}`).hidden = k !== v;
  for (const a of document.querySelectorAll("nav a")) a.hash === `#${v}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  if (v !== "add" && scanning) stopScan();
  VIEWS[v]();
}
addEventListener("hashchange", () => { if (view() !== "tonight") $("#tonight-title").textContent = "Read one tonight"; show(); scrollTo(0, 0); });
document.addEventListener("click", guard(async (e) => {
  const took = e.target.closest("[data-took]");
  if (took) { const k = view(); if (picks[k]) { picks[k].took = took.dataset.took; setTimeout(() => renderPick(k), 400); } return; }
  const t = e.target.closest("button"); if (!t) { if (e.target === $("#sheet")) $("#sheet").close(); return; }
  const d = t.dataset, kind = view(), p = picks[kind];
  if ("close" in d) $("#sheet").close();
  else if (d.open) openBook(d.open);
  else if (d.wide) { const b = book(d.wide); b.wide = !b.wide; redrawAbout(b); }
  else if (d.watch) {
    const b = book(d.watch), on = !b.watching; await patch(b.id, { watching: on }); await load();
    toast(on ? "I'll put it on the front desk when it's in" : "Okay, I stopped watching for it");
    if ($("#sheet").open) t.outerHTML = watchButton(book(b.id), "textlink"); else if (quick) renderQuick();
  }
  else if ("quickwatch" in d) { await add(quick.found[quick.at], "want_to_read"); const b = mine(quick.found[quick.at]); if (b) { await patch(b.id, { watching: true }); await load(); toast("I'll put it on the front desk when it's in"); } renderQuick(); }
  else if (d.dnf) { const b = book(d.dnf); await patch(b.id, { status: "dropped" }); await load(); toast("Life's too short. I won't suggest it again", "Undo", guard(async () => { await patch(b.id, { status: "reading" }); await load(); })); }
  else if (d.back) { await patch(d.back, { due_at: "" }); await load(); toast("Thanks for bringing it back"); }
  else if (d.bought) { const b = book(d.bought); await patch(b.id, { owned: true }); await load(); toast(`${b.title} earned a spot on your shelf`); ring(); }
  else if ("share" in d) {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: "Books I'd love for my shelf", url: wishlist }); } catch { /* changed their mind */ } }
    else { try { await navigator.clipboard.writeText(wishlist); toast("Link copied. Paste it to whoever's asking"); } catch { toast(wishlist); } }
  }
  else if (d.unworthy) { await patch(d.unworthy, { worthy: false }); await load(); }
  else if (d.done) finishSheet(d.done);
  else if (d.status) { const b = book(d.id); await patch(d.id, { status: d.status }); const home = kind === "take" || (kind === "all" && (b.availability?.items || []).some((i) => i.call && i.ready)); await load(); location.hash = "home"; toast(`Enjoy ${b.title}!`); if (home) askDue(book(b.id)); }
  else if (d.mood) { Object.assign(p, { mood: d.mood, at: null, trail: [], around: false, took: null }); renderPick(kind); }
  else if ("both" in d) { both = !both; remember("both", both ? "1" : "0"); startOver(); renderPick(kind); }
  else if ("kobo" in d) { kobo = !kobo; remember("kobo", kobo ? "1" : "0"); startOver(); renderPick(kind); }
  else if ("top" in d) { top = !top; remember("top", top ? "1" : "0"); startOver(); renderPick(kind); }
  else if ("plain" in d) { both = top = false; if (kind === "tonight") { kobo = false; remember("kobo", "0"); } remember("both", "0"); remember("top", "0"); startOver(); renderPick(kind); }
  else if ("next" in d) { if (p.at) p.trail.push(p.at); p.at = null; p.took = null; renderPick(kind); scrollTo({ top: 0, behavior: "smooth" }); }
  else if ("prev" in d) { p.at = p.trail.pop(); p.took = null; renderPick(kind); scrollTo({ top: 0, behavior: "smooth" }); }
  else if ("untake" in d) { p.took = null; renderPick(kind); }
  else if (d.snooze) { p.gone.add(d.snooze); await api(`/api/library/${encodeURIComponent(d.snooze)}/snooze`, "POST", {}); renderPick(kind); toast("Okay, I'll bring it back in a few days"); }
  else if (d.drop) await remove(d.drop);
  else if (d.checkup) { watchCheckup(await api("/api/checkup", "POST", d.checkup === "stop" ? { stop: true } : {})); show(); }
  else if (d.check) { const b = book(d.check); b.busy = true; renderAll(); try { b.availability = await api("/api/availability", "POST", { id: b.id }); } finally { b.busy = false; renderAll(); } }
  else if (d.own) { await shelve(results[d.own]); toast(scanned[0].text); renderResults(); }
  else if (d.none) { if (d.none === "quick") { quick.none = true; renderQuick(); } else if (d.none === "add") $("#results").innerHTML = noneForm("add", searched); else { none = true; drawOwn(); } const f = $(".byhand"); f.scrollIntoView({ block: "center", behavior: "smooth" }); $("#h-author").focus({ preventScroll: true }); }
  else if ("hand" in d) await useTyped(t.closest(".byhand"));
  else if ("ownclear" in d) { choices = []; none = false; drawOwn(); }
  else if (d.unshelve) { const s = scanned[d.unshelve]; await s.undo(); scanned.splice(d.unshelve, 1); await load(); drawOwn(); toast("Undone"); }
  else if (d.shelve) { const b = choices[d.shelve]; choices = []; await shelve(b, $("#own-read").checked); drawOwn(); $("#own-q").focus(); }
  else if (d.add) { await add(results[d.add], d.st); renderResults(); }
  else if ("quickadd" in d) { await add(quick.found[quick.at], "want_to_read"); renderQuick(); }
  else if ("clear" in d) { quick = null; $("#quick-out").innerHTML = ""; $("#quick-q").value = ""; }
  else if (d.q) { quick.at = +d.q; quick.none = false; await runQuick(); }
  else if (d.more) { shown[d.more] += d.more === "grid" ? 120 : 20; show(); }
}));
document.addEventListener("change", (e) => {
  const v = e.target.value;
  if (e.target.id === "branch") { branch = v; remember("branch", v); startOver(); renderPick("take"); }
  if (e.target.id === "night-mode") { nightMode = v; remember("night", v || "auto"); paint(); drawRoom(); toast(v === "on" ? "Always night" : v === "off" ? "Always light" : "Night mode comes on at 9 PM"); }
  if (e.target.id === "sound") { sound = e.target.checked; remember("sound", sound ? "1" : "0"); if (sound) ding(); toast(sound ? "Bell on" : "Bell off"); }
  if (e.target.id === "where") { where = v; renderAll(); }
  if (e.target.id === "formats") { format = v; renderAll(); }
  if (e.target.id === "status") { status = v; renderShelf(); }
  if (e.target.id === "sort") { remember("sort", v); if (v === "shuffle") dice = Math.random(); shown.grid = 60; renderShelf(); }
});
status = $("#status").value; // opens on Want to read, with Everything last
$("#shelf-q").oninput = renderShelf;
if (SORTS[remember("sort")]) $("#sort").value = remember("sort");

async function load() {
  const old = new Map(books.map((b) => [b.id, b]));
  const fresh = await api("/api/library");
  // Nothing on CD or audio player in person. Libby and cloudLibrary audiobooks are fine.
  for (const b of fresh) if (b.availability) b.availability.items = b.availability.items.filter((i) => !i.call || !(i.format === "audiobook" || /audio|playaway|pl[ay]*wy|wonderbook|\bcds?\b/i.test(`${i.shelf || ""} ${i.call}`)));
  books = fresh.map((b) => { const o = old.get(b.id); return o ? Object.assign(o, b) : b; });
  // Recently added and Trending. The list arrives newest first.
  const list = want(), waiting = (b) => b.availability?.holds ?? (b.availability?.items || []).reduce((n, i) => n + (i.holds || 0), 0);
  const isNew = new Set(list.slice(0, 40)), isHot = new Set(list.filter((b) => waiting(b) >= 20).sort((a, b) => waiting(b) - waiting(a)).slice(0, 60));
  for (const b of books) { b.isNew = isNew.has(b); b.isHot = isHot.has(b); }
  show();
}
$(".logo").insertAdjacentHTML("afterbegin", sprite("paw"));
paint(); setInterval(paint, 60000); // goes dark at 9 even if the app is already open
drawRoom = room($("#room"), () => (asleep() ? "sleepy" : mood === "sleepy" && Date.now() < awake ? "awake" : mood), scene, () => !asleep(), () => (nightMode === "on" && !isNight() ? NIGHT_SKY : skyAt(clock())));
$("#night").onclick = () => {
  const want = darkNow() ? "off" : "on"; nightMode = (want === "on") === isNight() ? "" : want; remember("night", nightMode || "auto");
  awake = 0; paint(); drawRoom(); if (view() === "home") $("#headline").textContent = sayNow(); if (view() === "more") VIEWS.more();
  toast(!nightMode ? "Back to following the clock" : nightMode === "on" ? "Night mode on" : "Night mode off");
};
guard(async () => { wishlist = (await api("/api/wishlist").catch(() => ({}))).url || ""; await load(); watchCheckup(await api("/api/checkup")); show(); findCovers(); })();

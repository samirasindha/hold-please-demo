// What are you in the mood for? Matches Fable's mood tags and the libraries' genres.
const has = (b, re) => b.genres.some((g) => re.test(g));
export const MOODS = [
  ["any", "Surprise me", () => true],
  ["horror", "Horror", (b) => has(b, /horror|ghost|haunted/i) || /haunting of|\bhorror\b/i.test(b.title)],
  ["new", "Recently added", (b) => !!b.isNew], // the 40 newest on the list, marked in app.js
  ["hot", "Trending", (b) => !!b.isHot], // the ones the most people are waiting for
  ["cozy", "Feel-good", (b) => has(b, /feel-good|cozy|heartwarming|hopeful/i)],
  ["dark", "Dark/Heavy", (b) => has(b, /^dark$|gothic/i)],
  ["twisty", "Mystery/Thriller", (b) => has(b, /myster|thriller|suspens|crime/i)],
  ["romantic", "Romance", (b) => has(b, /romance|romantic/i)],
  ["magical", "Fantasy/Sci-fi", (b) => has(b, /fantasy|science fiction|magic/i)],
  ["funny", "Funny", (b) => has(b, /funny|humou?r/i)],
  ["cry", "Sad/Moving", (b) => has(b, /moving|sad|emotional/i)],
  ["think", "Deep/Literary", (b) => has(b, /thought|literary|literature|philosophy|society|challenging/i)],
  ["learn", "Learning", (b) => has(b, /educational|inspirational|self-|psychology|business|history$|biography|nonfiction/i)],
  ["classic", "Classics", (b) => has(b, /^classics?/i) || (b.availability?.items || []).some((i) => i.place === "free")],
];

// ---------- What time is it? ----------
const forced = new URLSearchParams(location.search).get("hour"); // ?hour=23 to peek at another time of day
export const hour = () => (forced !== null ? Math.floor(Number(forced)) : new Date().getHours());
export const clock = () => { const d = new Date(); if (forced !== null) d.setHours(0, Math.round(Number(forced) * 60), 0, 0); return d; };
export const partOfDay = (h = hour()) => (h >= 22 || h < 5 ? "late" : h < 11 ? "morning" : h < 17 ? "day" : h < 21 ? "evening" : "night");
export const isNight = () => ["night", "late"].includes(partOfDay());
const LINES = {
  morning: ["Good morning! Front desk is open.", "Morning! Coffee first, then books."],
  day: ["Front desk, how can I help?", "Hi! Looking for something good?"],
  evening: ["Good evening! Long day?", "Evening! Let's find you something."],
  night: ["Getting cozy? I've got just the thing.", "Night shift. What are we reading?"],
  late: ["Still up? One more chapter won't hurt.", "Late night reading? I won't tell."],
};
export function greeting(now = new Date()) {
  const p = partOfDay(), d = now.getDay();
  const extra = d === 6 && p === "day" ? ["Saturday! Library day?"] : d === 0 && isNight() ? ["Something cozy before Monday?"] : d === 5 && p === "evening" ? ["It's the weekend! Pick something fun."] : [];
  const all = [...extra, ...LINES[p]];
  return all[now.getDate() % all.length];
}

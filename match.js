// Deciding whether a catalog record is really the book you asked for.
// Catalogs write titles differently ("The correspondent : a novel",
// "Harry Potter — 3 — ..."), so compare cleaned-up versions.

const LEAD = /^(the|a|an) /;

export function clean(s = "") {
  return String(s)
    .replace(/\u00ad/g, "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const N = "(\\d+|one|two|three|four|five|six|viii|vii|vi|iv|ix|iii|ii|i|v|x)";
const KIND = "(?:vol(?:ume)?|book|part)";
const lastParens = (t) => t.replace(/\s*[([][^)\]]*[)\]]\s*$/g, "").trim();

// "Dune (Dune, #1)" -> "Dune";  "Educated: A Memoir" -> "Educated"
export function mainTitle(title = "") {
  const t = title.replace(/([)\]])\s+by\s+.+$/i, "$1"); // "White Nights (Classics) by Fyodor ..."
  const main = lastParens(lastParens(t).split(/\s*[:;=/]\s*|\s+[-–—]\s+/)[0]);
  return main || title.trim();
}

// "Emma M. Lion: Vol. 2" and "Calculation of Volume (Book II)" -> "2".
// Series notes don't count: "Dune Messiah (Dune, #2)" is a book of its own.
export function volume(title = "") {
  const t = title.replace(/[([]([^)\]]*)[)\]]/g, (_, inside) => (new RegExp(`^\\s*${KIND}\\b`, "i").test(inside) ? ` ${inside} ` : " "));
  const n = (t.match(new RegExp(`\\b${KIND}\\.?\\s*${N}\\b`, "i")) || [])[1];
  return n ? String(NUM[n.toLowerCase()] || Number(n)) : "";
}

const key = (s) => clean(s).replace(LEAD, "");
// The same title with its volume number left off, both ways catalogs write it
const bare = (k) => [k, k.replace(new RegExp(` ${N}$`), ""), k.replace(new RegExp(` ${KIND} ${N}$`), "")];

// One key per book, for spotting duplicates
export const bookKey = (b) => `${clean(mainTitle(b.title || ""))}|${volume(b.title || "")}|${lastName(b.author || "")}`;

// The same, without the author. Remembered, because a long list gets compared a lot.
const keys = new Map();
const titleKey = (t = "") => { let k = keys.get(t); if (k === undefined) { k = clean(mainTitle(t)).replace(LEAD, "") + "|" + volume(t); if (keys.size > 5000) keys.clear(); keys.set(t, k); } return k; };
// Is this the same book? "also" is a translated book's original title.
export const alike = (mine, found) => [found.title, found.also].some((t) => t && titleKey(t) === titleKey(mine.title)) && sameAuthor(mine.people || mine.author || "", found.people || found.author || "");

export function sameTitle(wanted, found) {
  const v = volume(wanted), f = volume(found);
  if (v && (f || "1") !== v) return false;
  const spell = (t, vol) => { const k = [key(mainTitle(t)), key(lastParens(t))]; return vol ? k.flatMap(bare) : k; };
  const want = new Set(spell(wanted, v).filter(Boolean));
  const whole = lastParens(found), pieces = whole.split(/\s+—\s+/);
  const options = [...spell(whole, f), ...(pieces.length > 1 ? pieces.slice(1).map((p) => key(mainTitle(p))) : [])];
  return options.some((k) => k && want.has(k));
}

export function lastName(author = "") {
  const a = author.replace(/\s*\([^)]*\)/g, "").replace(/[\u200b-\u200f\ufeff]/g, "").split(/;|\band\b|&/)[0].trim();
  const base = a.includes(",") ? a.split(",")[0] : a.replace(/,?\s+(jr|sr|ii|iii|phd|md)\.?$/i, "").split(/\s+/).pop();
  return clean(base || "").replace(/^(al|ar|an|as|el) (?=\S)/, "");
}

// Authors we can't use to narrow a search: missing, or in a different alphabet from the catalogs
const unusable = (last) => !last || last === "unknown" || last === "anonymous" || !/[a-z]/.test(last);
// Translated names that every catalog spells its own way
const MANY = /^(dosto|tolst|ghaz|nawaw|pushkin|mahf)/;
const close = (a, b) => {
  if (a === b) return true;
  if (a.length < 7 || a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1);
};

// wanted can list several people ("Janet Mills, don Miguel Ruiz"): any one will do
export function sameAuthor(wanted, found) {
  const names = String(wanted || "").split(/,\s*/).map(lastName);
  if (unusable(names[0])) return true;
  const there = ` ${clean(found)} `, words = there.trim().split(" ");
  // "Sen Lin Yu" and "SenLinYu" are the same person
  const squash = (x) => clean(x).replace(/ /g, "");
  if (String(wanted || "").split(/,\s*/).some((n) => squash(n).length > 5 && words.includes(squash(n)))) return true;
  return names.some((n) => !unusable(n) && (there.includes(` ${n} `) || words.some((w) => close(n, w))));
}

export const searchName = (author) => { const last = lastName(String(author || "").split(",")[0]); return unusable(last) || MANY.test(last) ? "" : last; };

// Words to type into a catalog's search box
export function searchWords(title, author) {
  const words = mainTitle(title).split(/\s+/);
  const plain = words.filter((w) => !/['’]/.test(w));
  return [clean((plain.length ? plain : words).join(" ")), searchName(author)].filter(Boolean).join(" ");
}

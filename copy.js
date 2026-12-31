// Copies a whole library from one database to another, table by table.
export async function copyLibrary(from, to) {
  const rows = async (sql) => (await from.execute(sql)).rows;
  const tables = await rows("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\'");
  const count = {};
  // Books first, because the other tables point at them.
  for (const t of [...tables].sort((a, b) => (b.name === "books") - (a.name === "books"))) {
    await to.execute(t.sql.replace(/^CREATE TABLE (?!IF NOT EXISTS)/i, "CREATE TABLE IF NOT EXISTS "));
    const all = await rows(`SELECT * FROM "${t.name}"`);
    count[t.name] = all.length;
    if (!all.length) continue;
    const cols = Object.keys(all[0]).filter((c) => Number.isNaN(Number(c)));
    const sql = `INSERT OR REPLACE INTO "${t.name}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`;
    for (let i = 0; i < all.length; i += 100) await to.batch(all.slice(i, i + 100).map((r) => ({ sql, args: cols.map((c) => r[c]) })), "write");
  }
  return count;
}

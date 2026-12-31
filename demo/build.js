// Makes the demo site in demo/site: the real pages, with demo/backend.js answering
// instead of the server. The app's own files are copied as they are.
//   npm run demo
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, ".."), out = path.join(here, "site");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, "public"), out, { recursive: true });
for (const f of ["backend.js", "books.js", "demo.css"]) fs.copyFileSync(path.join(here, f), path.join(out, f));
fs.copyFileSync(path.join(root, "match.js"), path.join(out, "match.js"));
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`index.html changed: ${a}`); return s.replace(a, b); };
let page = fs.readFileSync(path.join(out, "index.html"), "utf8");
page = swap(page, '<link rel="stylesheet" href="style.css">', `<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="demo.css">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://covers.openlibrary.org https://archive.org https://*.archive.org; worker-src blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'">`);
page = swap(page, "<body>", `<body>
<p class="demobar"><span>Demo with made-up library answers</span><button id="demo-reset">Start over</button></p>`);
page = swap(page, '<script src="app.js" type="module"></script>', '<script src="backend.js" type="module"></script>\n<script src="app.js" type="module"></script>');
fs.writeFileSync(path.join(out, "index.html"), page);
console.log(`Demo built in ${path.relative(process.cwd(), out) || "."}`);

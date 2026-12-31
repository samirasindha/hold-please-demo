import { mix, skyAt, NIGHT_SKY } from "./sky.js";
// All of Dewey's pixel art, drawn from little text grids.
const C = { k: "#6b3a55", o: "#ffc796", a: "#e8982a", s: "#f0a565", p: "#ffbdd3", w: "#fffaf5", e: "#5c3049", c: "#ffb3c9", n: "#e07a9e", r: "#f58fb3", g: "#4fb286", d: "#2f8a63", y: "#ffe08a", b: "#c9743f", t: "#e39a63" };

const ART = {
  heart: ["..kk...kk..", ".krrk.krrk.", "krwrrkrrrrk", "krwrrrrrrrk", "krrrrrrrrrk", ".krrrrrrrk.", "..krrrrrk..", "...krrrk...", "....krk....", ".....k....."],
  mark: [".kkkkkkk.", ".kyyyyyk.", ".kywyyyk.", ".kywyyyk.", ".kyyyyyk.", ".kyyyyyk.", ".kyyyyyk.", ".kyykyyk.", ".kyk.kyk.", ".kk...kk."],
  star: [".....k.....", "....kyk....", "....kyk....", "kkkkyyykkkk", ".kyywyyyyk.", "..kyyyyyk..", "..kyyyyyk..", ".kyyykyyyk.", ".kykk.kkyk.", ".kk.....kk."],
  flower: ["...kkk...", "..kpppk..", ".kkpppkk.", "kppkykppk", "kppyyyppk", "kppkykppk", ".kkpppkk.", "..kpppk..", "...kkk..."],
  sun: ["y....y....y", ".y...y...y.", "...yyyyy...", "..yywwyyy..", "..ywyyyyy..", "yyyyyyyyyyy", "..yyyyyyy..", "..yyyyyyy..", "...yyyyy...", ".y...y...y.", "y....y....y"],
  moon: ["...kkkk..", ".kkyykk..", ".kyyk....", "kyyk.....", "kyyk.....", "kyyyk...k", ".kyyykkyk", ".kkyyyyk.", "...kkkk.."],
  ears: ["...kkkkk...", "..kyyyyyk..", ".kykkkkkyk.", ".kyk...kyk.", ".kyk...kyk.", "kkkk...kkkk", "kppk...kppk", "krpk...krpk", "krrk...krrk", ".kk.....kk."],
  paw: ["..kk.kk..", ".kppkppk.", "kkppkppkk", "kpkkkkkpk", "kpkpppkpk", ".kpppppk.", ".kpppppk.", "..kkkkk.."],
};
const CAT = ['...kk..........kk...', '..kook........kook..', '..kopokkkkkkkkopok..', '.koooooosoosooooook.', 'kooooooosoosoooooook', 'kooooooooooooooooook', 'koooeeeooooooeeeoook', 'ksooeeeooooooeeeoosk', 'koooeeeooooooeeeoook', 'kccoooowwnnwwoooocck', 'ksooowwwwkkwwwwooosk', 'kooooowwwwwwwwoooook', '.kkkkkrrrrrrrrkkkkk.', '.koooorrrrrrrrooook.', '.ksoowwwwwwwwwwoosk.', '.kooowwwwwwwwwwoook.', '.ksoowwwwwwwwwwoosk.', '.kookkwwwwwwwwkkook.', '.kkkwwkkkkkkkkwwkkk.', '...kk..........kk...'];

export function sprite(name, cls = "") {
  const a = ART[name];
  return `<svg class="px ${cls}" viewBox="0 0 ${a[0].length} ${a.length}" shape-rendering="crispEdges" aria-hidden="true">${a.map((row, y) => [...row].map((c, x) => (C[c] ? `<path fill="${C[c]}" d="M${x} ${y}h1v1h-1z"/>` : "")).join("")).join("")}</svg>`;
}

// The room Dewey sits in. mood: "happy", "busy", "sleepy"
export const bell = { until: 0 }; // someone just tapped it
export { skyAt, NIGHT_SKY };
export function room(canvas, getMood, getTime = () => "evening", getLit = () => true, getSky = () => skyAt(new Date())) {
  const g = canvas.getContext("2d"), Z = 3; let t = 0;
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const put = (rows, x, y, s = 1, swap = {}) => rows.forEach((row, j) => [...row].forEach((ch, i) => { const c = swap[ch] || C[ch]; if (c) box(x + i * s, y + j * s, s, s, c); }));
  function draw() {
    const W = Math.ceil(canvas.clientWidth / Z), H = Math.ceil(canvas.clientHeight / Z); if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const mood = getMood(), time = getTime(), dark = time === "night" || time === "late", wall = dark ? "#8a5f80" : "#ffe3ed", heart = dark ? "#946a8a" : "#ffeef4", floor = H - 22, small = W < 200;
    box(0, 0, W, H, wall);
    for (let y = 6; y < floor; y += 30) for (let x = (y / 30 | 0) % 2 ? 8 : 30; x < W; x += 44) { box(x, y, 2, 1, heart); box(x + 3, y, 2, 1, heart); box(x, y + 1, 5, 1, heart); box(x + 1, y + 2, 3, 1, heart); box(x + 2, y + 3, 1, 1, heart); }
    // window with a sunset
    const wx = small ? W - 46 : W - 92, wy = small ? H - 76 : 12, ww = small ? 38 : 66, wh = small ? 38 : 48;
    box(wx - 3, wy - 3, ww + 6, wh + 6, C.k); box(wx - 2, wy - 2, ww + 4, wh + 4, "#fff0f6");
    const sky = getSky(), bands = 10, roofs = mix("#eda5be", "#3d2a52", sky.dark);
    for (let i = 0; i < bands; i++) { const at = (i / (bands - 1)) * 4, n = Math.min(3, at | 0), y0 = Math.round(i * wh / bands), y1 = Math.round((i + 1) * wh / bands); box(wx, wy + y0, ww, y1 - y0, mix(sky.colors[n], sky.colors[n + 1], at - n)); }
    g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip();
    const sx = wx + ww * (small ? 0.36 : 0.62) | 0, climb = (n) => Math.max(0, Math.min(1, n));
    if (sky.sun !== null) { // sinks behind the rooftops at the real sunset
      const sy = Math.round(wy + wh - 3 - 16 * climb((sky.up + 14) / 28) - (wh - 24) * climb(sky.up / 140)), c = mix("#fff3b8", "#ffb14e", sky.low);
      if (sky.low > 0) { g.globalAlpha = 0.25 * sky.low; box(sx - 3, sy - 1, 18, 14, "#fff0b8"); box(sx - 1, sy - 3, 14, 18, "#fff0b8"); g.globalAlpha = 1; }
      box(sx + 2, sy, 8, 12, c); box(sx, sy + 2, 12, 8, c);
    }
    if (sky.dark > 0) {
      const my = wy + 7 + Math.round((1 - sky.dark) * 14); g.globalAlpha = sky.dark;
      for (const [x, y, w, h] of [[2, 0, 5, 1], [0, 2, 4, 8], [1, 1, 4, 10], [2, 10, 8, 2], [3, 0, 3, 3], [4, 8, 7, 2]]) box(sx + x, my + y, w, h, "#fff6d6");
      for (const [x, y, k] of [[6, 6, 0], [18, 14, 3], [10, 24, 5], [ww - 8, 26, 2], [28, 5, 6]]) if (x < ww - 3 && (t + k) % 11 > 1) box(wx + x, wy + y, 1, 1, "#fff6d6");
      g.globalAlpha = 1;
    }
    for (const [o, y] of [[0, 7], [ww * 0.6, 17]]) { const x = wx - 18 + ((o + t / 5) % (ww + 20)); const c = mix("#fff8fb", sky.colors[3], Math.max(sky.dark, sky.low * 0.35)); box(x + 4, wy + y, 8, 2, c); box(x, wy + y + 2, 17, 3, c); }
    box(wx, wy + wh - 5, ww, 5, roofs); box(wx + 5, wy + wh - 9, 9, 5, roofs); box(wx + ww - 16, wy + wh - 12, 7, 8, roofs);
    g.restore();
    box(wx + (ww >> 1) - 1, wy, 2, wh, "#fff0f6"); box(wx, wy + (wh >> 1) - 1, ww, 2, "#fff0f6"); box(wx - 5, wy + wh + 3, ww + 10, 3, C.k); box(wx - 4, wy + wh + 3, ww + 8, 2, "#fff0f6");
    // Dewey
    const cx = small ? 6 : 18, cy = floor - 37, bob = mood === "sleepy" ? 0 : t % 8 < 4 ? 0 : 1;
    const shut = mood === "sleepy" || t % 22 === 0, up = t % 6 < 3;
    for (const [x, y] of up ? [[29, 29], [33, 29], [37, 26], [39, 22], [39, 17]] : [[29, 29], [33, 29], [37, 28], [41, 25], [43, 20]]) { box(cx + x - 1, cy + y - 1, 7, 7, C.k); } 
    for (const [x, y] of up ? [[29, 29], [33, 29], [37, 26], [39, 22], [39, 17]] : [[29, 29], [33, 29], [37, 28], [41, 25], [43, 20]]) { box(cx + x, cy + y, 5, 5, C.o); if (x > 30 && x % 2) box(cx + x + 1, cy + y, 2, 5, C.s); }
    put(CAT, cx, cy + bob, 2, shut ? { e: C.o, a: C.o } : {});
    if (shut) { box(cx + 8, cy + bob + 16, 6, 1, C.k); box(cx + 26, cy + bob + 16, 6, 1, C.k); } else { for (const x of [cx + 8, cx + 26]) { const y = cy + bob + 12; box(x + 1, y - 1, 4, 8, C.e); box(x, y, 6, 6, C.e); box(x + 1, y + 3, 4, 3, C.a); box(x + 2, y + 2, 2, 3, C.e); box(x + 1, y, 2, 2, "#fff"); box(x + 4, y + 3, 1, 1, "#ffe08a"); } }
    if (time === "late") { // nightcap
      const y = cy + bob; box(cx + 10, y - 5, 20, 12, C.k); box(cx + 26, y - 8, 12, 7, C.k); box(cx + 34, y - 5, 7, 12, C.k);
      box(cx + 11, y - 4, 18, 7, "#c9a3e0"); box(cx + 27, y - 7, 10, 5, "#c9a3e0"); box(cx + 35, y - 4, 5, 6, "#c9a3e0"); box(cx + 11, y + 3, 18, 3, "#fffaf5"); box(cx + 34, y + 2, 7, 5, C.k); box(cx + 35, y + 2, 5, 4, "#fffaf5"); box(cx + 15, y - 2, 2, 2, C.y); box(cx + 23, y, 2, 2, C.y);
    }
    // his headset
    const hy = cy + bob, H1 = "#f58fb3", H2 = "#ffd6e4";
    if (time !== "late") { box(cx + 11, hy + 5, 18, 5, C.k); box(cx + 12, hy + 6, 16, 3, H1); box(cx + 12, hy + 6, 16, 1, H2); }
    box(cx - 2, hy + 14, 8, 12, C.k); box(cx - 1, hy + 15, 6, 10, H1); box(cx - 1, hy + 15, 2, 10, H2);
    box(cx + 1, hy + 26, 2, 3, C.k); box(cx + 3, hy + 28, 9, 2, C.k); box(cx + 11, hy + 26, 5, 4, C.k); box(cx + 12, hy + 27, 3, 2, H1);
    // counter
    box(0, floor, W, 2, C.k); box(0, floor + 2, W, 5, dark ? "#e7c3d6" : "#fff0f6"); box(0, floor + 7, W, 1, C.k); box(0, floor + 8, W, H, dark ? "#b97a9c" : "#ffc4d8");
    for (let x = 8; x < W; x += 26) { box(x, floor + 12, 18, 7, dark ? "#a96b8d" : "#ffb3cc"); box(x, floor + 12, 18, 1, dark ? "#c98fae" : "#ffd6e4"); }
    // service bell, which rings when something is ready
    const bx = small ? cx + 54 : cx + 62, ring = Date.now() < bell.until || (mood === "happy" && t % 14 < 4), by = floor - 14 - (ring && t % 2 ? 1 : 0);
    box(bx + 7, by, 4, 3, C.k); box(bx + 4, by + 3, 10, 2, C.k); box(bx + 2, by + 5, 14, 6, C.k); box(bx + 5, by + 4, 8, 2, C.y); box(bx + 3, by + 6, 12, 5, C.y); box(bx + 5, by + 5, 2, 4, "#fff6d6"); box(bx, floor - 3, 18, 3, C.k);
    if (ring) { box(bx - 4, by + 1, 3, 1, C.k); box(bx - 3, by + 6, 2, 1, C.k); box(bx + 19, by + 1, 3, 1, C.k); box(bx + 19, by + 6, 2, 1, C.k); }
    // name plate on the desk
    const plate = ["110 111 10001 111 101", "101 100 10001 100 101", "101 110 10101 110 010", "101 100 11011 100 010", "110 111 10001 111 010"], nx = cx + 6;
    box(nx - 5, floor + 9, 31, 11, C.k); box(nx - 4, floor + 10, 29, 9, "#fffaf5");
    plate.forEach((row, j) => [...row].forEach((ch, i) => ch === "1" && box(nx + i, floor + 12 + j, 1, 1, C.k)));
    // knickknacks: a mug, a ball of yarn if there's room, a plant on the windowsill, and his lamp
    const lit = dark && getLit(), mx = small ? bx + 21 : bx + 27, my = floor - 9;
    box(mx, my, 9, 9, C.k); box(mx + 8, my + 2, 4, 5, C.k); box(mx + 9, my + 3, 2, 3, wall); box(mx + 1, my + 1, 7, 7, "#fffaf5"); box(mx + 1, my + 1, 7, 1, C.b);
    box(mx + 2, my + 3, 2, 2, H1); box(mx + 5, my + 3, 2, 2, H1); box(mx + 2, my + 4, 5, 1, H1); box(mx + 3, my + 5, 3, 1, H1); box(mx + 4, my + 6, 1, 1, H1);
    if (!dark || lit) for (const [x, o] of [[2, 0], [5, 3]]) { const s = (t + o) % 8; if (s < 6) box(mx + x + (s % 4 < 2 ? 0 : 1), my - 3 - s, 1, 2, dark ? "#d9b0c6" : "#fff"); }
    if (!small) {
      const yx = mx + 20, yy = floor - 11, Y = "#c9a3e0", Y2 = "#e3cdf0", Y3 = "#a67fc4";
      box(yx + 2, yy, 7, 11, C.k); box(yx, yy + 2, 11, 7, C.k); box(yx + 1, yy + 1, 9, 9, C.k); box(yx + 3, yy + 1, 5, 9, Y); box(yx + 1, yy + 3, 9, 5, Y); box(yx + 2, yy + 2, 7, 7, Y);
      box(yx + 3, yy + 2, 3, 1, Y2); box(yx + 2, yy + 3, 2, 1, Y2); box(yx + 4, yy + 4, 4, 1, Y3); box(yx + 3, yy + 6, 5, 1, Y3); box(yx + 11, floor - 2, 7, 1, C.k); box(yx + 17, floor - 1, 4, 1, C.k);
    }
    const px = wx + (small ? 3 : 7), py = wy + wh + 3;
    box(px, py - 7, 10, 7, C.k); box(px + 1, py - 6, 8, 5, "#e07a9e"); box(px + 1, py - 6, 8, 1, H2);
    for (const [x, y, w, h] of [[4, -13, 2, 6], [1, -12, 3, 3], [6, -12, 3, 3], [2, -9, 6, 2], [3, -15, 4, 3]]) box(px + x - 1, py + y - 1, w + 2, h + 2, C.k);
    for (const [x, y, w, h] of [[4, -13, 2, 6], [1, -12, 3, 3], [6, -12, 3, 3], [2, -9, 6, 2], [3, -15, 4, 3]]) box(px + x, py + y, w, h, C.g);
    box(px + 3, py - 14, 1, 1, "#8fd9b6"); box(px + 7, py - 11, 1, 1, "#8fd9b6"); box(px + 1, py - 6, 8, 1, H2);
    const lx = small ? W - 21 : bx + 72, ly = floor - (small ? 26 : 21), pole = floor - ly - 13, off = dark && !lit, lamp = lit || (!dark && sky.dark > 0.5), shade = lamp ? "#fff0b8" : off ? (small ? "#6b4564" : "#b97a9c") : "#ffc4d8";
    box(lx + 3, floor - 3, 11, 3, C.k); box(lx + 4, floor - 2, 9, 1, C.b); box(lx + 7, ly + 11, 3, pole, C.k); box(lx + 8, ly + 11, 1, pole - 1, C.y);
    box(lx + 4, ly - 1, 9, 2, C.k); for (let i = 0; i < 4; i++) box(lx + 3 - i, ly + 1 + i * 3, 11 + i * 2, 3, C.k); for (let i = 0; i < 4; i++) box(lx + 4 - i, ly + 1 + i * 3, 9 + i * 2, 3, shade); box(lx + 4, ly, 9, 1, shade); box(lx, ly + 12, 17, 1, C.k);
    if (!lamp) box(lx + 4, ly + 2, 2, 7, off ? (small ? "#7d5575" : "#c98fae") : H2);
    // lights out: only the window glows, until someone rings
    if (dark && !lit) {
      g.fillStyle = "rgba(26,14,44,.58)";
      g.fillRect(0, 0, W, wy - 3); g.fillRect(0, wy - 3, wx - 3, wh + 6); g.fillRect(wx + ww + 3, wy - 3, W, wh + 6); g.fillRect(0, wy + wh + 3, W, H);
      if (t % 16 < 8) { box(bx + 5, by + 4, 1, 1, "#fff6d6"); box(bx + 4, by + 5, 1, 1, "#fff6d6"); }
    } else if (lamp) {
      for (const [r, a] of lit ? [[78, 0.07], [56, 0.08], [36, 0.1], [20, 0.14]] : [[44, 0.12], [26, 0.18]]) { g.fillStyle = `rgba(255,214,120,${a})`; for (let y = -r; y <= r; y += 2) { const w = Math.round(Math.sqrt(r * r - y * y) / 2) * 2; g.fillRect(lx + 8 - w, ly + 8 + y, w * 2, 2); } }
    }
    if (mood === "sleepy") for (let i = 0; i < 2; i++) { const zx = cx + 40 + i * 7, zy = cy - 2 - i * 7 - (t % 6 < 3 ? 0 : 1), z = dark && !lit ? "#e7c3d6" : C.k; box(zx, zy, 5, 1, z); box(zx + 3, zy + 1, 1, 1, z); box(zx + 2, zy + 2, 1, 1, z); box(zx + 1, zy + 3, 1, 1, z); box(zx, zy + 4, 5, 1, z); }
    if (mood === "happy") for (const [x, y, o] of [[-6, 6, 0], [46, 0, 3], [50, -8, 6]]) if ((t + o) % 9 < 5) { box(cx + x + 1, cy + y, 1, 3, "#fff"); box(cx + x, cy + y + 1, 3, 1, "#fff"); }
    if (mood === "busy") for (let i = 0; i <= t % 4 - 1; i++) box(cx + 14 + i * 5, cy - 5, 3, 3, C.k);
  }
  draw(); new ResizeObserver(draw).observe(canvas);
  if (!matchMedia("(prefers-reduced-motion:reduce)").matches) setInterval(() => { if (!document.hidden && canvas.clientWidth) { t++; draw(); } }, 220);
  return draw;
}

// The sky outside Dewey's window follows the real sun in Waco. It's worked out
// from the date, so it never needs to know where the phone is.
const WACO = { lat: 31.55, lon: -97.15 };
const rad = Math.PI / 180;

// Sunrise and sunset, by the standard NOAA formula (good to a couple of minutes)
export function sunTimes(date, { lat, lon } = WACO) {
  const midnight = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const day = Math.round((midnight - Date.UTC(date.getFullYear(), 0, 1)) / 864e5) + 1;
  const g = (2 * Math.PI / 365) * (day - 1 + 0.5);
  const drift = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const tilt = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const half = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(tilt)) - Math.tan(lat * rad) * Math.tan(tilt)) / rad;
  const at = (minutes) => new Date(midnight + minutes * 6e4);
  return { rise: at(720 - 4 * (lon + half) - drift), set: at(720 - 4 * (lon - half) - drift) };
}

const DAY = ["#cdeaf2", "#d6eef3", "#dff2f4", "#e8f5f4", "#f1f8f2"], MORNING = ["#cfe9f0", "#dcecec", "#ece9e2", "#f9e4d6", "#ffe6c4"];
const GOLD = ["#c3dfe9", "#e4e4d8", "#fbe0bb", "#ffd295", "#ffc07a"], PINK = ["#eeb0d0", "#ffb5c5", "#ffc0ae", "#ffcf9b", "#ffe09a"];
const DUSK = ["#65558f", "#8a68a1", "#bd7daa", "#e896a5", "#ffb49b"], NIGHT = ["#43305f", "#50396d", "#61457c", "#765389", "#8d6494"], LATE = ["#33264d", "#3d2d59", "#4a3565", "#573d70", "#66477a"];
// Minutes from sunrise or sunset, and what the sky looks like then
const UP = [[-150, LATE], [-60, NIGHT], [-22, DUSK], [8, PINK], [50, MORNING], [130, DAY]];
const DOWN = [[-130, DAY], [-50, GOLD], [-6, PINK], [22, DUSK], [58, NIGHT], [170, LATE]];
const channel = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
export const mix = (a, b, k) => `#${[0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * k).toString(16).padStart(2, "0")).join("")}`;
const clamp = (n) => Math.max(0, Math.min(1, n));

export function skyAt(date) {
  const { rise, set } = sunTimes(date), noon = (rise.getTime() + set.getTime()) / 2, morning = date.getTime() < noon;
  const m = (date - (morning ? rise : set)) / 6e4, frames = morning ? UP : DOWN;
  let i = frames.findIndex(([at]) => at > m); if (i < 0) i = frames.length;
  const [t0, a] = frames[Math.max(0, i - 1)], [t1, b] = frames[Math.min(frames.length - 1, i)], k = t1 === t0 ? 0 : clamp((m - t0) / (t1 - t0));
  const up = morning ? m : -m; // minutes the sun has been, or will be, above the rooftops
  return { colors: a.map((c, n) => mix(c, b[n], k)), up, sun: up > -14 ? clamp((up + 14) / 150) : null, low: clamp(1 - up / 70), dark: clamp((-up - 12) / 45) };
}
export const NIGHT_SKY = { colors: LATE, sun: null, low: 0, dark: 1 };

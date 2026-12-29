import { hex, Px, type Rgb } from "./paint";
import type { Theme } from "./serve";

/** The handloom cloth: a plain weave, a stripe between days and a temple border. */
const C = {
  light: { base: "#c3e6c6", up: "#caeacb", down: "#bce1c0", lit: "#fff2b8", litUp: "#fff6c8", litDown: "#fbecac", stripe: "#6fb884", stripe2: "#e9f6df", ground: "#c2185b", deep: "#8a0f46", gold: "#ffc629", gold2: "#f39a12", leaf: "#1f7a4a", leaf2: "#0f4a33" },
  dark: { base: "#143a35", up: "#18433d", down: "#10322e", lit: "#2a5a45", litUp: "#326650", litDown: "#244f3d", stripe: "#2c6b5c", stripe2: "#0d2a26", ground: "#9c1a52", deep: "#5e0d35", gold: "#ffc24a", gold2: "#e0862a", leaf: "#1e7a5a", leaf2: "#0a2f29" },
} satisfies Record<Theme, Record<string, string>>;

const tile = (w: number, h: number, f: (x: number, y: number) => Rgb | null) => {
  const p = new Px(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); if (c) p.put(x, y, c); }
  return `url(${p.url()})`;
};

/** Paint the tiles once per theme and hand them to the stylesheet. */
export function hangCloth(t: Theme, root: HTMLElement) {
  const k = Object.fromEntries(Object.entries(C[t]).map(([n, v]) => [n, hex(v)])) as Record<keyof typeof C.light, Rgb>;
  const weave = (a: Rgb, up: Rgb, down: Rgb) => (x: number, y: number) => { const over = (x + y) & 1; return over ? ((x >> 1) & 1 ? up : a) : (y >> 1) & 1 ? down : a; };
  const set = (n: string, v: string) => root.style.setProperty(n, v);
  set("--weave", tile(4, 4, weave(k.base, k.up, k.down)));
  set("--weave-lit", tile(4, 4, weave(k.lit, k.litUp, k.litDown)));
  // The lit patch ends in loose squares, not a hard line.
  const edge = (flip: boolean) => tile(8, 8, (x, y) => { const d = flip ? 7 - x : x; return [0.06, 0.14, 0.26, 0.4, 0.55, 0.7, 0.84, 0.94][d] > [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]][y & 3][x & 3] / 16 ? weave(k.lit, k.litUp, k.litDown)(x, y) : null; });
  set("--lit-left", edge(false));
  set("--lit-right", edge(true));
  set("--stripe", tile(3, 4, (x, y) => (x === 1 ? (y & 1 ? k.stripe2 : k.stripe) : (x + y) & 1 ? k.stripe : null)));
  set("--stitch", tile(6, 2, (x, y) => (x < 4 ? (y ? k.stripe2 : k.stripe) : null)));
  // Temple border: a row of stepped towers with a small flower between them.
  set("--border", tile(20, 16, (x, y) => {
    const thread = (x + y) & 1, d = Math.abs(x - 9.5), pick = (a: Rgb, b: Rgb) => (thread ? a : b);
    if (y === 0) return k.leaf2;
    if (y === 1 || y === 14) return pick(k.gold, k.gold2);
    if (y === 15) return k.leaf2;
    if (y === 13) return k.deep;
    const h = 12 - y, half = 8.5 - Math.floor(h / 2) * 1.6; // steps two threads high
    if (d < half) return d > half - 1.7 || (h % 4 === 0 && h > 0) ? pick(k.gold, k.gold2) : h < 5 && d < 2 ? k.ground : pick(k.leaf, k.leaf2);
    const e = Math.min(x, 19 - x), f = Math.abs(y - 4);
    if ((e < 1 && f < 2) || (e < 2 && f < 1)) return k.gold;
    return pick(k.ground, k.deep);
  }));
}

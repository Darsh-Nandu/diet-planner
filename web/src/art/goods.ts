import { food } from "./colours";
import { clamp, dome, hash, noise, Px, ramp, rng, step, type Ramp, type Rgb } from "./paint";
import { fill, katori, once, scatter, SHADE, type Theme } from "./serve";

/** Every ingredient, as you would find it on a market cloth: loose vegetables, open sacks, and steel katoris for the small things. */
export const SIZE = 38;
const C = 17.5;
const G = {
  jute: "5a3c1c 8a6234 b48a52 d8b47c f0d8a8", sand: "8a6a3a b8955a dcc08a f2deb4 fff4da", atta: "9c7a4c c8a878 e6cea4 f6e8cc fffaec", white: "9aa0b6 c8cedc e6eaf0 f8fafb ffffff",
  jowar: "8a7c66 b8aa90 d8ccb4 ece4d2 fbf8f0", bajra: "4c483c 74705e 9a967e bcb8a0 dcd9c4", ragi: "3a2020 5e3836 865854 aa7f7a ccaaa4", makki: "a8720c dca41c f6cc44 ffe680 fff8c0",
  oats: "94744a c0a072 e0c69a f4e4c4 fffaec", poha: "a89878 d0c2a4 ebe2cc faf5e8 ffffff", besan: "a87418 d8a430 f2ca5c ffe494 fff5c8",
  potato: "5c3a18 8c6230 b98a4c dcb478 f4d8a4", onion: "5c1430 8c2c50 b8547a dc8aa6 f6c4d2", tomato: "6e0f0c a81a14 dc3420 f86a42 ffb088", lemon: "a07c08 d8b418 f6dc3c fff080 fffcc8",
  beet: "38061e 64102e 902046 b84470 dc84a4", carrot: "8a3006 c4540c f07c1c ffa448 ffd090", radish: "a0a8b8 ccd2dc eaeef0 fafbfa ffffff", cuke: "12401e 1f6430 3a8a3e 6cb054 acd884",
  lauki: "4a7028 749c40 a0c45e c8e08c e8f4be", karela: "1c4a1a 34702a 5a963c 8cba58 c0dc8c", tori: "20481c 3c6c2a 628e3e 90b05c c2d490", okra: "174a1c 2c7030 50963e 84bc5a bce08c",
  bean: "12481f 206c30 3c9440 6cba56 aede82", chilli: "0c421c 146a2a 2c9834 64c04a b0e47c", brinjal: "140720 2c1240 4c2466 78489a b48cc8", corn: "b87406 eaa818 ffd038 ffe878 fff8c0",
  sweetp: "5a1c22 8a3438 b4584e d48a72 f0bca0", rawban: "2c5a18 4c8428 78aa3c a8cc5c d8ec98", banana: "8c5c08 c8901a f2c634 ffe264 fff6b0", leaf: "0c3c1c 176030 2c8840 5cb052 a0d87c",
  dark: "0a3020 145038 247850 4ca06c 90cc98", light: "3c7420 6aa434 9ccc50 c8e880 ecfabc", mint: "0a4030 14664a 2a9068 60b88c a8e0c0", stem: "4c7a2c 86ac50 c0d890 e8f4c8 ffffff",
  cabbage: "3e7434 6ca04c a0c870 d0e8a4 f2fad8", gobi: "a48c5c d4c090 f0e4c0 fcf8e4 ffffff", pumpkin: "7a3606 b45c0c e4882a f8b04e ffd894", jack: "4c5a1a 74862c a0b044 ccd070 eceea8",
  apple: "5e0a18 981428 cc2c38 ec6458 ffb49c", orange: "9c4004 d86408 fc8c1c ffb452 ffdc9c", guava: "4c7a20 7ea638 b0cc58 d8e888 f4fac4", mango: "a04808 dc7c10 fab02c ffd058 fff0a4",
  papaya: "a84c08 dc7c14 f8a830 ffcc60 ffeca8", pome: "5c0818 94142c c63048 e06a70 f8b0a4", paneer: "b49c74 dcc8a0 f4e8cc fefaf0 ffffff", tofu: "a89c84 d0c6ae eae2ce f8f4e8 ffffff",
  butter: "c08c18 ecc040 ffdf74 fff0a8 fffbdc", gur: "4a200c 7c3c14 ac6424 d49448 f2c888", ginger: "7c5424 ac8044 d4ac6c eccc98 fbe8c8", garlic: "9c8498 c8b4c0 e8dce0 f8f2f0 ffffff",
  coco: "2c1a10 4c3020 6e4a30 946c48 bc9870", mush: "7c6450 ac9478 d4c0a4 ecdfca fbf5ea", chicken: "a04c40 d08070 eeac94 facebb ffe8dc", mutton: "54101a 842430 b04448 d47870 f0b4a4",
  rohu: "3c4658 5e6e84 8a9cb0 b8c8d2 e4eef0", maki: "1c3a54 34607c 6090a4 a0c0c4 e0ecdc", prawn: "9c3c28 d07050 f0a078 fcc8a4 ffe8d4", egg: "a47450 d0a47c ecc8a4 fae4cc fff6ea", tamarind: "2a120a 4c2414 743c20 9c5c34 c48c5c",
  turmeric: "a05c04 d88c08 f8b818 ffd850 fff0a0", chillip: "5c0c08 941c0c c83414 ec6030 ffa070", dhania: "5c4a20 8a7438 b49c58 d4c084 eee0b4", masala: "2e1a10 50301c 78502e a07848 c8a476", hing: "8a6420 ba9040 dcb868 f2d898 fff0c8",
  tea: "140a08 2c1810 4a2c1c 6e4830 946c4c", honey: "7c3404 b86008 e89018 ffbc3c ffe488", oil: "a87808 d8ac18 f8d440 ffec88 fffac8", moil: "8a5404 bc7c0c e4a820 f8cc50 ffe89c", coil: "a8b0c0 ccd6de e8eff0 f8fcfa ffffff",
} as const;
type Hue = keyof typeof G;
const R = Object.fromEntries(Object.entries(G).map(([k, v]) => [k, ramp(v)])) as Record<Hue, Ramp>;

/* ---------- shapes ---------- */
type Long = { len: number; w: number; turn?: number; bend?: number; shape?: (t: number) => number; mark?: (t: number, v: number, x: number, y: number) => number; paint?: (t: number, v: number) => Ramp | null };
const spindle = (t: number) => Math.pow(Math.sin(Math.PI * clamp(t, 0.02, 0.98)), 0.55);
const taper = (t: number) => (t < 0.1 ? 0.6 + t * 4 : 1 - 0.78 * Math.pow((t - 0.1) / 0.9, 1.25));
const tube = (t: number) => (t < 0.08 ? Math.sqrt(clamp(t / 0.08, 0.1)) : t > 0.92 ? Math.sqrt(clamp((1 - t) / 0.08, 0.1)) : 1);

/** Anything longer than it is wide, along a gentle curve, lit from the top left. */
function long(p: Px, cx: number, cy: number, f: Ramp, o: Long) {
  const a = o.turn ?? -0.6, ca = Math.cos(a), sa = Math.sin(a), bend = o.bend ?? 0, n = 44, shape = o.shape ?? tube;
  const spine = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = (t - 0.5) * o.len, k = bend * (4 * t * (1 - t) - 0.6); return [cx + s * ca + k * sa, cy + s * sa - k * ca, t]; });
  const reach = Math.ceil(o.len / 2 + o.w + Math.abs(bend)) + 1, near = (x: number, y: number) => { let b = spine[0], d = 1e9; for (const s of spine) { const q = (s[0] - x) ** 2 + (s[1] - y) ** 2; if (q < d) { d = q; b = s; } } return [b, Math.sqrt(d)] as const; };
  for (let pass = 0; pass < 2; pass++) for (let y = Math.floor(cy) - reach; y <= cy + reach; y++) for (let x = Math.floor(cx) - reach; x <= cx + reach; x++) {
    const [s, d] = near(x, y), t = s[2], w = o.w * shape(t);
    if (d > w || w < 0.4) continue;
    if (!pass) { p.put(x + 1, y + 2, SHADE, 0.28); continue; }
    const nx = (x - s[0]) / w, ny = (y - s[1]) / w, v = d / w;
    let b = 0.56 - nx * 0.3 - ny * 0.4 + (1 - v * v) * 0.12 + (noise(x, y, 3, 7) - 0.5) * 0.12;
    b += o.mark?.(t, (x - s[0]) * -sa + (y - s[1]) * ca, x, y) ?? 0;
    if (d > w - 1 && nx + ny > 0.1) b = Math.min(b, 0.1);
    p.put(x, y, step(o.paint?.(t, v) ?? f, b, x, y, 0.45));
  }
}
type Ball = { squash?: number; mark?: (u: number, v: number, x: number, y: number) => number; paint?: (u: number, v: number, d: number) => Ramp | null; top?: "calyx" | "stalk" | "crown" | "dry" | "none"; shine?: boolean };
function ball(p: Px, cx: number, cy: number, r: number, f: Ramp, o: Ball = {}) {
  const q = o.squash ?? 1;
  p.disc(cx + 1.2, cy + 2.2, r + 0.6, (x, y, _u, v) => { if (Math.abs(v) <= q) p.put(x, y, SHADE, 0.28); });
  p.disc(cx, cy, r, (x, y, u, v0) => {
    const v = v0 / q, d = Math.hypot(u, v);
    if (d > 1) return;
    let b = dome(u, v, 0) + (noise(x, y, 3, 3) - 0.5) * 0.1 + (o.mark?.(u, v, x, y) ?? 0);
    if (o.shine !== false && Math.hypot(u + 0.38, v + 0.42) < 0.2) b = 1;
    if (d > 1 - 1.1 / r) b = u + v > 0 ? 0.04 : 0.34;
    p.put(x, y, step(o.paint?.(u, v, d) ?? f, b, x, y, 0.5));
  });
  const L = R.leaf;
  if (o.top === "calyx") { for (let k = 0; k < 5; k++) for (let i = 0; i < r * 0.5; i++) { const a = -1.4 + k * 1.257; p.put(cx + Math.cos(a) * i, cy - r * 0.3 + Math.sin(a) * i * 0.8, L[i < 1 ? 1 : 2 + (k & 1)]); } }
  if (o.top === "stalk") { for (let i = 0; i < r * 0.42; i++) { p.put(cx + i * 0.4, cy - r * 0.45 - i, R.coco[1]); p.put(cx + 1 + i * 0.4, cy - r * 0.45 - i, R.coco[3]); } for (let i = 0; i < r * 0.55; i++) for (let j = 0; j < 2; j++) p.put(cx + 2 + i, cy - r * 0.62 - i * 0.35 + j, L[j ? 1 : 3]); }
  if (o.top === "crown") for (let k = -2; k <= 2; k++) for (let i = 0; i < r * 0.36; i++) p.put(cx + k * (1 + i * 0.22), cy - r * 0.82 - i, R.pome[i < 1 ? 0 : k < 0 ? 3 : 2]);
  if (o.top === "dry") for (let i = 0; i < r * 0.5; i++) { p.put(cx + i * 0.25, cy - r * 0.86 - i, R.jute[3]); p.put(cx - 1 + i * 0.1, cy - r * 0.86 - i, R.jute[2]); p.put(cx + 1 + i * 0.6, cy - r * 0.86 - i * 0.7, R.jute[1]); }
}
/** Balls piled so that the front ones overlap the ones behind. */
const pile = (p: Px, f: Ramp, r: number, spots: [number, number][], o: Ball = {}) => spots.forEach(([x, y], i) => ball(p, C + x, C + y, r - (i % 2) * 0.5, f, o));

function bunch(p: Px, f: Ramp, o: { n: number; leaf: number; long?: number; wide?: number; seed: string; tie?: boolean; stem?: Ramp }) {
  const rnd = rng(o.seed), stem = o.stem ?? R.stem, base = [C - 1, C + 14] as const, leaves: [number, number, number][] = [];
  for (let i = 0; i < o.n; i++) { const a = -1.571 + ((i % 9) / 8 - 0.5) * 1.9 * (o.wide ?? 1) + (rnd() - 0.5) * 0.2, d = 12 + (i / o.n) * 14 - Math.abs(a + 1.571) * 4; leaves.push([a, d, rnd()]); }
  for (const s of [1, 0]) for (const [a, d] of leaves) for (let i = 0; i < d; i++) { const x = base[0] + Math.cos(a) * i * (0.5 + i / 50), y = base[1] + Math.sin(a) * i; if (s) p.put(x + 1, y + 1.5, SHADE, 0.16); else p.put(x, y, stem[1 + ((i + d) & 1) + (Math.cos(a) < 0 ? 1 : 0)]); }
  for (const [a, d, k] of leaves.sort((m, n) => n[1] - m[1])) {
    const x0 = base[0] + Math.cos(a) * d * (0.5 + d / 50), y0 = base[1] + Math.sin(a) * d, l = o.leaf * (0.85 + k * 0.3), w = l * (1 / (o.long ?? 1.5)), ca = Math.cos(a), sa = Math.sin(a);
    for (let pass = 0; pass < 2; pass++) for (let y = -Math.ceil(l); y <= l; y++) for (let x = -Math.ceil(l); x <= l; x++) {
      const u = (x * ca + y * sa) / l, v = (-x * sa + y * ca) / w, e = u * u + v * v;
      if (e > 1) continue;
      if (!pass) p.put(x0 + x + 1, y0 + y + 1.5, SHADE, 0.2);
      else p.put(x0 + x, y0 + y, step(f, e > 1 - 1.2 / w && x + y > 0 ? 0.06 : 0.5 - x / l * 0.24 - y / l * 0.3 + (Math.abs(v) < 0.6 / w ? 0.24 : 0) + k * 0.12, x0 + x, y0 + y, 0.4));
    }
  }
  if (o.tie !== false) for (let x = -3; x <= 3; x++) { p.put(base[0] + x, base[1] - 5, R.jute[3]); p.put(base[0] + x, base[1] - 4, R.jute[1]); }
}
/** An open jute sack or a steel katori, seen from above. */
function sack(p: Px, f: Ramp, grain: (x: number, y: number) => number, bits?: [string, number][], id = "") {
  p.shadow(C, C, 16, 1.4, 2.4, SHADE, 0.3);
  p.disc(C, C, 16.2, (x, y, u, v, d) => {
    const lit = Math.cos(Math.atan2(v, u) + 2.3), wob = 0.95 + 0.05 * Math.sin(Math.atan2(v, u) * 9);
    if (d > wob) return;
    if (d > 0.72) { const weave = (x + y) & 1 ? 0.1 : -0.06; return p.put(x, y, step(R.jute, d > wob - 0.07 ? (u + v > 0 ? 0.02 : 0.3) : d < 0.79 ? 0.18 : 0.56 + lit * 0.26 + weave, x, y, 0.3)); }
    const k = d / 0.72;
    p.put(x, y, step(f, dome(u / 0.72, v / 0.72, 0.2) + 0.06 + grain(x, y) - (k > 0.88 && u + v < 0 ? 0.22 : 0), x, y, 0.35));
  });
  if (bits) scatter(p, bits, C, C, 10.6, 1.15, id, 1);
}
const fine = (x: number, y: number) => (noise(x, y, 2.4, 5) - 0.5) * 0.26, grains = (x: number, y: number) => (hash((x + (y & 1)) >> 1, y, 4) - 0.5) * 0.5, lumps = (x: number, y: number) => (noise(x, y, 1.7, 9) - 0.5) * 0.7;
function cup(p: Px, t: Theme, f: Ramp, heap: boolean, r = 13, bits?: [string, number][], id = "", big = 1.2) {
  const q = new Px(34, 34), inside = katori(q, 16, r, t);
  fill(q, 16, inside, f, heap, id.length * 7 + 3);
  if (bits) scatter(q, bits, 16, 16, inside * 0.95, big, id, 1);
  for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) { const i = (y * 34 + x) * 4; if (q.data[i + 3]) p.put(x + 1.5, y + 1.5, [q.data[i], q.data[i + 1], q.data[i + 2]] as Rgb, q.data[i + 3] / 255); }
}
function block(p: Px, cx: number, cy: number, w: number, h: number, deep: number, f: Ramp, rough = 0.1) {
  for (let y = 0; y < h + deep; y++) for (let x = 0; x < w; x++) p.put(cx - w / 2 + x + 2, cy - h / 2 + y + 2, SHADE, 0.26);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = cx - w / 2 + x, Y = cy - h / 2 + y; p.put(X, Y, step(f, (y < 1 || x < 1 ? 0.3 : x > w - 2 ? 0.16 : y < 2 || x < 2 ? 1 : 0.78) + (noise(X, Y, 2, 4) - 0.5) * rough * 3 - (x / w + y / h) * 0.08, X | 0, Y | 0, 0.3)); }
  for (let y = 0; y < deep; y++) for (let x = 0; x < w; x++) { const X = cx - w / 2 + x, Y = cy + h / 2 + y; p.put(X, Y, step(f, (y > deep - 2 || x > w - 2 ? 0.02 : x < 1 ? 0.2 : 0.4) - y * 0.04 + (noise(X, Y, 2, 4) - 0.5) * rough * 2, X | 0, Y | 0, 0.3)); }
}
function fish(p: Px, cx: number, cy: number, len: number, f: Ramp, stripes: boolean) {
  const a = -0.42;
  long(p, cx - Math.cos(a) * len * 0.5, cy - Math.sin(a) * len * 0.5, f, { len: len * 0.24, w: len * 0.17, turn: a, shape: (t) => 1 - t * 0.72, mark: (t, v) => (Math.abs(v) < 1 && t < 0.4 ? -0.5 : 0) });
  long(p, cx, cy, f, { len, w: len * 0.19, turn: a, shape: (t) => Math.pow(Math.sin(Math.PI * clamp(t * 0.9 + 0.09, 0.03, 0.97)), 0.72), mark: (t, v, x, y) => (v > len * 0.05 ? 0.26 : -0.06) + (stripes && v < 0 && (x + y * 2) % 6 < 2 ? -0.3 : 0) + (!stripes && ((x + (y & 1)) & 1) === 0 && t < 0.7 ? 0.12 : 0) + (Math.abs(t - 0.77) < 0.02 ? -0.3 : 0) });
  const ex = cx + Math.cos(a) * len * 0.4, ey = cy + Math.sin(a) * len * 0.4 - 1; p.put(ex, ey, [255, 255, 255]); p.put(ex + 1, ey, [12, 14, 22]); p.put(ex + 1, ey + 1, [12, 14, 22]);
}

/* ---------- one line for each ingredient ---------- */
const TRI: [number, number][] = [[-6.5, -4], [6.5, -5], [0.5, 5]], TWO: [number, number][] = [[-6, -3.5], [5.5, 3.5]];
type Paint = (p: Px, t: Theme) => void;
const powder = (h: Hue): Paint => (p, t) => cup(p, t, R[h], true, 13, undefined, h);
const beans = (h: string, base: Ramp | Hue): Paint => (p) => sack(p, typeof base === "string" ? R[base] : base, lumps, [[h, 34]], h);
const dal = (name: "toor" | "moong" | "masoor" | "curd"): Paint => (p) => sack(p, food(name), lumps);
const nuts = (b: string, n: number, f: Ramp): Paint => (p, t) => cup(p, t, f, true, 14.5, [[b, n]], b, 1.9);
const cap = (h: Hue, until = 0.09) => (t: number) => (t < until ? R[h] : null);
const ALL: Record<string, Paint> = {
  rice: (p) => sack(p, food("rice"), grains), rice_flour: (p) => sack(p, R.white, fine), poha: (p) => sack(p, R.poha, lumps), puffed_rice: (p) => sack(p, R.poha, (x, y) => lumps(x, y) * 0.9 + 0.1, [["makhanabit", 9]], "puff"),
  atta: (p) => sack(p, R.atta, fine), maida: (p) => sack(p, R.white, (x, y) => fine(x, y) * 0.7), suji: (p) => sack(p, R.sand, (x, y) => (hash(x, y, 2) - 0.5) * 0.3), dalia: (p) => sack(p, R.jute, (x, y) => grains(x, y) + 0.12),
  vermicelli: (p) => sack(p, R.oats, (x, y) => ((x * 2 + y * 3 + ((noise(x, y, 6, 2) * 9) | 0)) % 4 < 2 ? 0.2 : -0.24)), ragi: (p) => sack(p, R.ragi, fine), bajra: (p) => sack(p, R.bajra, fine), jowar: (p) => sack(p, R.jowar, fine), makki: (p) => sack(p, R.makki, fine),
  oats: (p) => sack(p, R.oats, lumps), sabudana: (p) => sack(p, R.white, (x, y) => ((x % 3) + (y % 3) === 0 ? -0.5 : 0.1)), kuttu: (p) => sack(p, food("kuttu"), fine),
  bread_wheat: (p) => { for (const k of [2, 1, 0]) block(p, C - 3 + k * 4, C + 1 - k * 4, 20, 20, 2, food("bread"), 0.12); }, pav: (p) => { for (const [x, y] of [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6], [6.5, 6]]) ball(p, C + x, C + y, 7.6, food("dosa"), { shine: false }); },
  besan: (p) => sack(p, R.besan, fine), toor_dal: dal("toor"), moong_dal: dal("moong"), masoor_dal: dal("masoor"), chana_dal: (p) => sack(p, R.besan, lumps), urad_dal: (p) => sack(p, R.oats, (x, y) => lumps(x, y) + 0.12), moong_whole: (p) => sack(p, R.karela, lumps),
  chickpeas: beans("chickpea", food("missi")), kala_chana: beans("chana", "tamarind"), rajma: beans("rajmabean", "pome"), lobia: beans("lobia", "sand"), soya_chunks: (p) => sack(p, food("ragimalt"), lumps, [["soya", 16]], "soya"),
  tofu: (p) => { block(p, C - 2, C - 3, 20, 16, 7, R.tofu); block(p, C + 9, C + 9, 8, 7, 3, R.tofu); }, paneer: (p) => { block(p, C - 2, C - 3, 20, 16, 8, R.paneer, 0.16); block(p, C + 9, C + 9, 8, 7, 4, R.paneer, 0.16); },
  milk: (p, t) => cup(p, t, food("milk"), false, 14.5, undefined, "milk"), curd: (p, t) => cup(p, t, food("curd"), false, 14.5, [["cream", 2]], "curd", 2.4), cream: (p, t) => cup(p, t, food("milk"), false, 12, [["cream", 3]], "cream", 2.2),
  peanuts: nuts("peanut", 26, R.jute), cashew: nuts("cashew", 14, R.sand), almond: nuts("almond", 20, R.coco), walnut: nuts("walnut", 11, R.coco), sesame: (p, t) => cup(p, t, R.sand, true, 13, [["sesame", 60]], "sesame", 1), flaxseed: (p, t) => cup(p, t, R.coco, true, 13, [["cumin", 60]], "flax", 1), makhana: nuts("makhanabit", 15, food("makhana")), raisins: nuts("raisin", 24, R.tamarind), dates: nuts("dates", 9, R.tamarind),
  coconut_fresh: (p) => { ball(p, C - 4, C - 3, 12, R.coco, { mark: (_u, _v, x, y) => ((x * 3 + y) % 5 < 2 ? -0.2 : 0.1), shine: false }); ball(p, C + 6, C + 6, 10.5, R.coco, { shine: false, paint: (u, v, d) => (d < 0.86 ? R.white : null), mark: (u, v) => (Math.hypot(u, v) < 0.56 ? -0.34 - (u + v) * 0.3 : 0.2) }); },
  coconut_milk: (p, t) => cup(p, t, food("coconut"), false, 13, [["coconutbit", 6]], "cm"), ghee: (p, t) => cup(p, t, R.butter, false, 13, undefined, "ghee"), butter: (p) => block(p, C - 1, C - 2, 22, 13, 8, R.butter, 0.06),
  oil: (p, t) => cup(p, t, R.oil, false, 11.5, undefined, "oil"), mustard_oil: (p, t) => cup(p, t, R.moil, false, 11.5, undefined, "moil"), coconut_oil: (p, t) => cup(p, t, R.coil, false, 11.5, undefined, "coil"),
  egg: (p) => pile(p, R.egg, 8.4, [[-7, -5], [6, -6], [-1.5, 5], [10, 6]], { squash: 0.84 }), chicken: (p) => { for (const [x, y, a] of [[-3, -6, 0.5], [2, 6, 0.36]]) long(p, C + x, C + y, R.chicken, { len: 31, w: 7.6, turn: a, shape: (t) => (t < 0.62 ? Math.pow(Math.sin(Math.PI * clamp(t / 1.05, 0.04, 1)), 0.6) : t > 0.92 ? 0.36 : 0.24), paint: (t) => (t > 0.66 ? R.paneer : null) }); },
  chicken_breast: (p) => { long(p, C - 1, C - 6, R.chicken, { len: 28, w: 7.4, turn: 0.3, shape: (t) => Math.pow(Math.sin(Math.PI * clamp(t * 0.86 + 0.06, 0.03, 0.97)), 0.6), mark: (t) => (((t * 40) | 0) % 6 === 0 ? 0.14 : 0) }); long(p, C + 2, C + 7, R.chicken, { len: 26, w: 7, turn: 0.2, shape: (t) => Math.pow(Math.sin(Math.PI * clamp(t * 0.86 + 0.06, 0.03, 0.97)), 0.6) }); },
  mutton: (p) => { for (const [x, y, r] of [[-7, -5, 8.5], [7, -6, 7.5], [0, 6, 9], [11, 7, 6]]) ball(p, C + x, C + y, r, R.mutton, { squash: 0.84, shine: false, mark: (u, v, X, Y) => (noise(X, Y, 3, 8) > 0.7 ? 0.5 : 0), paint: (u, v, d) => (d < 0.26 && r > 8 ? R.paneer : null) }); },
  fish: (p) => fish(p, C + 2, C, 32, R.rohu, false), mackerel: (p) => { fish(p, C + 2, C - 6, 28, R.maki, true); fish(p, C + 3, C + 7, 28, R.maki, true); },
  prawns: (p) => { for (const [x, y, a] of [[-7, -6, 0.2], [8, -4, 1.9], [0, 8, -0.4]]) long(p, C + x, C + y, R.prawn, { len: 19, w: 3.6, turn: a, bend: 8, shape: taper, mark: (t) => (((t * 26) | 0) % 4 === 0 ? -0.3 : 0.06) }); },
  potato: (p) => { for (const [x, y, r] of [[-6, -5, 9.5], [8, -3, 8], [1, 7, 9]]) ball(p, C + x, C + y, r, R.potato, { squash: 0.8, shine: false, mark: (u, v, X, Y) => (hash(X, Y, 21) > 0.93 ? -0.36 : 0) }); },
  onion: (p) => pile(p, R.onion, 9.4, TRI, { top: "dry", mark: (u) => (((u + 1.2) * 7) % 1.6 < 0.4 ? -0.14 : 0.03) }), tomato: (p) => pile(p, R.tomato, 9.4, TRI, { squash: 0.88, top: "calyx" }), lemon: (p) => pile(p, R.lemon, 8, TRI, { squash: 0.84, mark: (_u, _v, x, y) => (hash(x, y, 6) > 0.84 ? -0.12 : 0) }),
  beetroot: (p) => { for (const [x, y] of TWO) { for (let i = 0; i < 9; i++) for (const k of [-1, 0, 1]) p.put(C + x + k * (1 + i * 0.36), C + y - 8 - i, R.beet[3 - Math.abs(k)]); ball(p, C + x, C + y, 9.4, R.beet, { mark: (_u, v) => (Math.abs(v - 0.1) < 0.09 ? -0.12 : 0) }); } }, 
  mushroom: (p) => pile(p, R.mush, 8, [[-7, -4], [7, -6], [1, 6], [12, 6]], { squash: 0.86 }), cabbage: (p) => ball(p, C, C, 16, R.cabbage, { shine: false, mark: (u, v) => (Math.abs(Math.sin(Math.atan2(v + 0.9, u) * 7)) < 0.16 ? 0.3 : 0) + (Math.abs(Math.hypot(u - 0.5, v - 0.2) - 0.84) < 0.06 ? -0.3 : 0) }),
  lettuce: (p) => ball(p, C, C, 16, R.light, { shine: false, mark: (u, v, x, y) => Math.sin(Math.hypot(u, v) * 16 + noise(x, y, 4, 2) * 7) * 0.24 }), pumpkin: (p) => ball(p, C, C, 15.6, R.pumpkin, { squash: 0.84, top: "stalk", shine: false, mark: (u) => (Math.abs(Math.sin(Math.asin(clamp(u, -1, 1)) * 5)) < 0.2 ? -0.32 : 0.06) }),
  raw_jackfruit: (p) => ball(p, C, C, 16, R.jack, { squash: 0.76, shine: false, mark: (_u, _v, x, y) => ((x + (y >> 1)) % 3 === 0 || y % 3 === 0 ? -0.2 : 0.16) }), cauliflower: (p) => { for (let k = 0; k < 7; k++) { const a = 0.2 + k * 0.45; long(p, C + Math.cos(a) * 11, C + Math.sin(a) * 11, R.light, { len: 14, w: 5, turn: a, shape: spindle }); } ball(p, C, C - 2, 12.5, R.gobi, { shine: false, mark: (_u, _v, x, y) => (noise(x, y, 3.2, 12) - 0.5) * 0.95 }); },
  sweet_potato: (p) => { for (const [x, y] of [[-2, -6], [2, 6]]) long(p, C + x, C + y, R.sweetp, { len: 32, w: 6.6, turn: -0.3, shape: spindle, mark: (_t, _v, X, Y) => (hash(X, Y, 5) > 0.92 ? -0.3 : 0) }); },
  carrot: (p) => { for (const y of [-8, 0, 8]) { long(p, C - 13, C + y + 5, R.leaf, { len: 9, w: 3, turn: -0.4, shape: spindle }); long(p, C + 3, C + y - 1, R.carrot, { len: 28, w: 4.6, turn: -0.4, shape: taper, mark: (t) => (((t * 30) | 0) % 6 === 0 ? -0.22 : 0) }); } },
  radish: (p) => { for (const y of [-6, 6]) { long(p, C - 12, C + y + 6, R.leaf, { len: 13, w: 4.4, turn: -0.44, shape: spindle }); long(p, C + 4, C + y - 1, R.radish, { len: 28, w: 5.2, turn: -0.44, shape: taper }); } },
  cucumber: (p) => { for (const y of [-5.5, 5.5]) long(p, C, C + y, R.cuke, { len: 33, w: 5, turn: -0.3, bend: 2, mark: (_t, v) => (Math.abs(v % 3) < 0.8 ? 0.18 : 0) }); }, lauki: (p) => long(p, C, C, R.lauki, { len: 36, w: 9, turn: -0.66, bend: 3, shape: (t) => tube(t) * (t < 0.4 ? 0.52 : t < 0.62 ? 0.52 + ((t - 0.4) / 0.22) * 0.48 : 1), paint: cap("coco", 0.05) }),
  karela: (p) => { for (const y of [-6.5, 6.5]) long(p, C, C + y, R.karela, { len: 32, w: 6, turn: -0.4, shape: spindle, mark: (_t, _v, x, y) => (((x * 2 + y) % 5 < 2 ? 0.26 : -0.14)) }); }, tori: (p) => { for (const y of [-6, 6]) long(p, C, C + y, R.tori, { len: 34, w: 5.4, turn: -0.4, mark: (_t, v) => (Math.abs(((v + 9) % 3.4) - 1.2) < 0.7 ? -0.3 : 0.1) }); },
  okra: (p) => { for (const [x, y] of [[-3, -11], [2, -4], [-2, 4], [3, 11]]) long(p, C + x, C + y, R.okra, { len: 25, w: 3.4, turn: -0.3, shape: taper, paint: cap("tori", 0.12), mark: (_t, v) => (Math.abs(v) < 0.6 ? 0.2 : 0) }); }, beans: (p) => { for (let k = 0; k < 6; k++) long(p, C + (k % 2) * 3 - 1.5, C - 11 + k * 4.4, R.bean, { len: 30, w: 2, turn: -0.34, bend: 2, shape: spindle }); },
  green_chilli: (p) => { for (let k = 0; k < 5; k++) long(p, C + (k % 2) * 3 - 1, C - 10 + k * 5, R.chilli, { len: 25, w: 2.7, turn: -0.3, bend: k % 2 ? 4 : -3, shape: taper, paint: cap("stem", 0.12) }); }, drumstick: (p) => { for (let k = 0; k < 4; k++) long(p, C, C - 9 + k * 6, R.tori, { len: 37, w: 2.5, turn: -0.3, bend: 2, mark: (t) => (((t * 40) | 0) % 6 === 0 ? -0.26 : 0) }); },
  brinjal: (p) => { for (const [x, y, a] of [[5, -7, 0.5], [-3, 7, 0.4]]) long(p, C + x, C + y, R.brinjal, { len: 27, w: 6.6, turn: a, shape: (t) => (t < 0.18 ? 0.5 : Math.pow(Math.sin(Math.PI * clamp((t - 0.02) * 0.9, 0.06, 0.96)), 0.6)), paint: cap("leaf", 0.2), mark: (t, v) => (t > 0.36 && t < 0.74 && v > 2 && v < 4 ? 0.5 : 0) }); },
  capsicum: (p) => pile(p, R.leaf, 11.4, TWO, { squash: 0.92, top: "stalk", mark: (u) => (Math.abs(Math.sin(u * 4.4)) < 0.16 ? -0.26 : 0) }), peas: (p) => { for (const [x, y, a] of [[-2, -8, -0.3], [3, 5, -0.2]]) { long(p, C + x, C + y, R.bean, { len: 31, w: 5, turn: a, bend: 2, shape: spindle }); for (let k = -2; k <= 2; k++) ball(p, C + x + k * 4.6 * Math.cos(a), C + y + k * 4.6 * Math.sin(a) - 1, 2.6, R.light, {}); } },
  corn: (p) => { long(p, C - 6, C + 7, R.light, { len: 26, w: 7, turn: -0.62, shape: spindle }); long(p, C + 3, C - 1, R.corn, { len: 30, w: 6.6, turn: -0.62, shape: (t) => (t < 0.1 ? 0.8 : taper(t * 0.62)), mark: (_t, _v, x, y) => ((x + y) % 3 === 0 || (x - y + 60) % 3 === 0 ? -0.24 : 0.16) }); }, raw_banana: (p) => { for (const y of [-7, 0, 7]) long(p, C, C + y, R.rawban, { len: 31, w: 4.3, turn: 0.16, bend: -7, shape: spindle }); },
  spinach: (p) => bunch(p, R.dark, { n: 15, leaf: 6.4, long: 1.5, seed: "spinach" }), methi_leaves: (p) => bunch(p, R.leaf, { n: 34, leaf: 3.1, long: 1.2, seed: "methi" }), sarson_leaves: (p) => bunch(p, R.leaf, { n: 13, leaf: 7.4, long: 1.7, seed: "sarson" }), coriander_leaves: (p) => bunch(p, R.light, { n: 40, leaf: 2.7, long: 1.1, seed: "dhania" }), mint: (p) => bunch(p, R.mint, { n: 26, leaf: 4, long: 1.4, seed: "mint" }),
  curry_leaves: (p) => { for (const [x, s] of [[-6, 1], [6, -1]]) { long(p, C + x, C, R.stem, { len: 32, w: 0.9, turn: 1.57 - s * 0.1 }); for (let k = 0; k < 7; k++) for (const d of [-1, 1]) long(p, C + x + d * 4.4 + s * (k - 3) * 0.4, C - 13 + k * 4.4, R.dark, { len: 8.4, w: 2, turn: d * 0.5 + (d < 0 ? 3.14 : 0), shape: spindle }); } },
  sprouts: (p, t) => cup(p, t, food("sprouts"), true, 14.5, [["pea", 12], ["coconutbit", 12]], "sprouts", 1.3), ginger: (p) => { long(p, C, C + 2, R.ginger, { len: 32, w: 6, turn: -0.3, shape: spindle, mark: (t) => (((t * 30) | 0) % 5 === 0 ? -0.22 : 0) }); for (const [x, y, a, l] of [[-6, -5, 1.1, 13], [5, -7, 1.9, 13], [6, 7, 0.9, 11]]) long(p, C + x, C + y, R.ginger, { len: l, w: 4.4, turn: a, mark: (t) => (((t * 12) | 0) % 4 === 0 ? -0.2 : 0) }); },
  garlic: (p) => pile(p, R.garlic, 9, TRI, { squash: 0.9, top: "dry", mark: (u, v) => (Math.abs(Math.sin(Math.atan2(v + 1.1, u) * 6)) < 0.18 ? -0.26 : 0.04) }), tamarind: (p) => { for (const y of [-7, 1, 9]) long(p, C, C + y - 1, R.tamarind, { len: 29, w: 4, turn: -0.24, bend: y > 0 ? 4 : -4, shape: (t) => tube(t) * (0.84 + 0.16 * Math.sin(t * 22)) }); },
  banana: (p) => { for (const y of [7, 0, -7]) long(p, C, C + y, R.banana, { len: 31, w: 4.6, turn: 0.2, bend: -8, shape: spindle, paint: (t) => (t < 0.05 || t > 0.96 ? R.coco : null) }); }, apple: (p) => pile(p, R.apple, 11, TWO, { top: "stalk", mark: (u) => (Math.sin(u * 14) > 0.7 ? 0.14 : 0) }), papaya: (p) => long(p, C, C, R.papaya, { len: 34, w: 10.6, turn: -0.7, shape: (t) => Math.pow(Math.sin(Math.PI * clamp(t * 0.86 + 0.08, 0.03, 0.97)), 0.7), mark: (t) => (t < 0.3 ? -0.14 : 0), paint: (t) => (t < 0.14 ? R.guava : null) }),
  guava: (p) => pile(p, R.guava, 9.4, TRI, { top: "stalk" }), orange: (p) => pile(p, R.orange, 9.6, TRI, { mark: (_u, _v, x, y) => (hash(x, y, 6) > 0.8 ? -0.14 : 0) }), mango: (p) => { for (const [x, y] of TWO) long(p, C + x, C + y, R.mango, { len: 23, w: 8.6, turn: -0.5, bend: 2, shape: spindle }); }, pomegranate: (p) => pile(p, R.pome, 11, TWO, { top: "crown" }),
  sugar: powder("white"), jaggery: (p) => { block(p, C - 4, C - 3, 17, 13, 9, R.gur, 0.3); block(p, C + 9, C + 8, 9, 7, 4, R.gur, 0.3); }, honey: (p, t) => cup(p, t, R.honey, false, 12, undefined, "honey"),
  salt: powder("white"), cumin: (p, t) => cup(p, t, R.masala, true, 13, [["cumin", 70]], "cumin", 1), mustard_seed: (p, t) => cup(p, t, R.tea, true, 13, [["seed", 60]], "rai", 1), turmeric: powder("turmeric"), chilli_powder: powder("chillip"), coriander_powder: powder("dhania"), garam_masala: powder("masala"), sambar_powder: powder("pumpkin"), hing: powder("hing"),
  fenugreek_seed: (p, t) => cup(p, t, R.moil, true, 13, [["cumin", 20]], "methiseed", 1), pepper: (p, t) => cup(p, t, R.tea, true, 13, [["chana", 24]], "pepper", 1), tea_leaves: (p, t) => cup(p, t, R.tea, true, 13, undefined, "tea"), yeast_soda: powder("white"),
};
/* ---------- things around the kitchen, for the You page ---------- */
const THINGS: Record<string, Paint> = {
  // The round spice box that sits next to the stove.
  dabba: (p, t) => {
    p.shadow(C, C, 17, 1.5, 3, SHADE, 0.32);
    const S = ramp(t === "dark" ? "2a3a48 4c6474 7890a0 a8bcc4 dce8ea" : "4a5a78 8494b0 b4c2d4 dce6ee ffffff");
    p.disc(C, C, 17, (x, y, u, v, d) => p.put(x, y, step(S, d > 0.95 ? (u + v > 0 ? 0.02 : 0.3) : d > 0.86 ? 0.62 - (u + v) * 0.34 : 0.34 + (u + v) * 0.12, x, y, 0.4)));
    const pots: [number, number, Hue][] = [[0, 0, "turmeric"], ...(["chillip", "dhania", "tea", "masala", "hing", "karela"] as Hue[]).map((h, i) => [Math.cos(i * 1.047 + 0.5) * 9.8, Math.sin(i * 1.047 + 0.5) * 9.8, h] as [number, number, Hue])];
    for (const [x, y, h] of pots) p.disc(C + x, C + y, 4.7, (X, Y, u, v, d) => p.put(X, Y, d > 0.8 ? step(S, 0.7 - (u + v) * 0.5, X, Y, 0.3) : step(R[h], dome(u, v, 0.2) + fine(X, Y), X, Y, 0.4)));
  },
  // A bathroom scale with a dial.
  scale: (p, t) => {
    const S = ramp(t === "dark" ? "143c3a 1f5c56 34847a 62b0a0 a8dccc" : "0e4a44 1a7468 35a08e 74ccb6 c4f0e0"), box = (x: number, y: number, g: number) => { const a = Math.max(0, Math.abs(x - C) - (15.5 - g - 4)), b = Math.max(0, Math.abs(y - C) - (15.5 - g - 4)); return Math.hypot(a, b) <= 4; };
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { if (box(x - 1, y - 3, 0)) p.put(x, y, SHADE, 0.3); }
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (box(x, y, 0)) p.put(x, y, step(S, !box(x, y, 1) ? (x + y > 2 * C ? 0.02 : 0.28) : !box(x, y, 2.4) ? (x + y < 2 * C ? 1 : 0.4) : 0.72 - (x + y - 2 * C) / 90 + (y > 20 && y % 3 === 0 && x > 8 && x < 27 ? -0.26 : 0), x, y, 0.3));
    p.disc(C, 11, 7.6, (x, y, u, v, d) => { if (y > 14) return; p.put(x, y, d > 0.84 ? step(S, 0.05, x, y) : step(R.white, 0.9 - d * 0.3, x, y, 0.3)); if (d > 0.62 && d < 0.8 && ((Math.atan2(v, u) * 9.5) | 0) % 3 === 0) p.put(x, y, [70, 60, 90]); });
    for (let i = 0; i < 7; i++) p.put(C + i * 0.55, 14 - i, [196, 24, 84]);
  },
  // A counting frame. Its beads stand in columns, like the bars of a chart.
  abacus: (p) => {
    const W = ramp("4a2408 7a4416 a8682a d09850 f0cc88"), beads: Hue[] = ["chillip", "turmeric", "karela", "beet"], high = [3, 5, 2, 4];
    for (let y = 5; y < 35; y++) for (let x = 4; x < 34; x++) p.put(x + 1, y + 2, SHADE, 0.26);
    for (let y = 3; y < 34; y++) for (let x = 3; x < 33; x++) { const edge = x < 7 || x > 28 || y < 7 || y > 29; if (edge) p.put(x, y, step(W, x === 32 || y === 33 ? 0.02 : x === 3 || y === 3 ? 0.95 : x === 6 || x === 28 || y === 6 ? 0.2 : 0.55 + ((x * 3 + y) % 7 === 0 ? -0.2 : 0), x, y, 0.4)); else p.put(x, y, step(W, 0.04, x, y, 0.2)); }
    beads.forEach((h, k) => { const cx = 10 + k * 5.1; for (let y = 7; y < 30; y++) p.put(Math.round(cx), y, [214, 206, 190]); for (let b = 0; b < high[k]; b++) p.disc(cx, 27.4 - b * 4.2, 2.5, (x, y, u, v) => p.put(x, y, step(R[h], dome(u, v, 0.3), x, y, 0.3))); });
  },
  // A brass padlock.
  padlock: (p) => {
    const B = ramp("5c3606 96620e d29a1e f4cc50 fff0a8"), S = ramp("3a465e 74849e b0bece e4ecf0 ffffff");
    for (let y = 16; y < 36; y++) for (let x = 7; x < 32; x++) p.put(x + 1, y + 1, SHADE, 0.28);
    for (let y = 3; y < 18; y++) for (let x = 6; x < 30; x++) { const d = Math.hypot(x - C, Math.min(0, y - 12)); if (d > 5.4 && d < 9.4) p.put(x, y, step(S, d > 8.5 ? 0.06 : d < 6.3 ? 0.2 : 0.8 - (x - 9) / 24, x, y, 0.3)); }
    for (let y = 15; y < 34; y++) for (let x = 6; x < 30; x++) { const c = (x < 8 || x > 27) && (y < 17 || y > 31); if (c) continue; const e = x < 7 || y < 16 || x > 28 || y > 32; p.put(x, y, step(B, e ? (x > 28 || y > 32 ? 0.02 : 0.3) : x < 8 || y < 17 ? 1 : 0.76 - (x + y - 21) / 46 + (y === 19 || y === 29 ? -0.3 : 0), x, y, 0.35)); }
    p.disc(C, 23, 2.8, (x, y) => p.put(x, y, [44, 20, 8])); for (let y = 24; y < 29; y++) for (const x of [17, 18]) p.put(x, y, [44, 20, 8]);
  },
};
export const drawn = (key: string) => key in ALL;
export const allGoods = () => Object.keys(ALL);
/** The picture for an ingredient. A new one without its own line gets a plain katori. */
export const good = (key: string, t: Theme) => once(`good|${key}|${t}`, () => {
  const p = new Px(SIZE, SIZE);
  (ALL[key] ?? THINGS[key] ?? ((q, th) => cup(q, th, R.sand, true)))(p, t);
  return { src: p.url(), w: SIZE, h: SIZE };
});

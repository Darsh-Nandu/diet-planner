import { bit, food, STEEL, STEEL_NIGHT, type BitName, type FoodName } from "./colours";
import { parts, type Part } from "./dishes";
import { clamp, dome, hash, noise, Px, rng, step, type Ramp, type Rgb } from "./paint";

export type Theme = "light" | "dark";
/** One drawn piece of a meal. x, y and size are in art pixels, inside a square plate of `size` pixels. */
export type Piece = { key: string; dish: string; src: string; x: number; y: number; w: number; h: number };

export const SHADE: Rgb = [28, 22, 48];
export const steel = (t: Theme) => (t === "dark" ? STEEL_NIGHT : STEEL);

/* ---------- small things on top ---------- */
type Shape = "ball" | "cube" | "sliver" | "leaf" | "ring" | "dot" | "floret" | "stick" | "prawn" | "egg" | "slab" | "swirl" | "arc";
const SHAPE: Record<string, [Shape, number]> = {
  pea: ["ball", 1], chickpea: ["ball", 1.35], rajmabean: ["ball", 1.35], chana: ["ball", 1.15], lobia: ["ball", 1.15], corn: ["ball", 1], pomegranate: ["ball", 0.9], peanut: ["ball", 1.05],
  makhanabit: ["ball", 1.5], raisin: ["ball", 0.9], almond: ["ball", 1.15], dates: ["slab", 1.8], walnut: ["floret", 1.3], cashew: ["prawn", 1.2], sesame: ["dot", 1], seed: ["dot", 1], cumin: ["dot", 1],
  coriander: ["leaf", 1], methi: ["leaf", 1.2], mint: ["leaf", 1.3], curryleaf: ["sliver", 1.5], chilli: ["sliver", 1.7], greenchilli: ["sliver", 1.5],
  potato: ["cube", 1.5], paneer: ["cube", 1.65], tofu: ["cube", 1.65], carrot: ["cube", 1.05], tomatobit: ["cube", 1.15], pumpkin: ["cube", 1.6], lauki: ["cube", 1.4], beetroot: ["cube", 1.2], papaya: ["cube", 1.7],
  capsicum: ["arc", 1.5], onion: ["arc", 1.6], cabbage: ["arc", 1.5], cucumber: ["ring", 1.7], okra: ["ring", 1.35], karela: ["ring", 1.5], banana: ["ring", 1.6], rawbanana: ["ring", 1.6], lemon: ["ring", 1.8],
  gobi: ["floret", 1.4], mushroom: ["floret", 1.4], jackfruit: ["slab", 1.7], chicken: ["slab", 2.1], mutton: ["slab", 2], fish: ["slab", 3], soya: ["ball", 1.6], prawn: ["prawn", 2], brinjal: ["slab", 1.6],
  bean: ["stick", 1.3], drumstick: ["stick", 2], coconutbit: ["dot", 1], yolk: ["ball", 1.3], cream: ["swirl", 1.8], butter: ["cube", 1.8], egghalf: ["egg", 2.6], apple: ["slab", 1.6],
};
const rampOf = (n: string): Ramp => (n === "egghalf" ? food("egg") : n === "makhanabit" ? food("makhana") : bit(n as BitName));

function draw(p: Px, x: number, y: number, name: string, s: number, turn: number) {
  const [shape, size] = SHAPE[name] ?? ["ball", 1];
  const c = rampOf(name), r = Math.max(shape === "dot" ? 0.5 : 0.9, size * s), hi = c[c.length - 1], mid = c[c.length >> 1], lo = c[0];
  const blob = (cx: number, cy: number, rx: number, ry: number, ramp = c) => {
    for (let j = -Math.ceil(ry); j <= ry; j++) for (let i = -Math.ceil(rx); i <= rx; i++) {
      const u = i / (rx + 0.25), v = j / (ry + 0.25);
      if (u * u + v * v <= 1) p.put(cx + i, cy + j, step(ramp, dome(u, v, 0) * 1.05, cx + i, cy + j, 0.2));
    }
  };
  const under = (rx: number, ry: number) => p.disc(x + 0.8 * s, y + 0.9 * s, Math.max(rx, ry), (a, b, u, v) => { if ((u * u) / ((rx / Math.max(rx, ry)) ** 2) + v * v <= 1) p.put(a, b, SHADE, 0.3); });
  const line = (len: number, f: (i: number, x: number, y: number) => void) => { for (let i = 0; i < len; i++) f(i, x + Math.cos(turn) * (i - len / 2), y + Math.sin(turn) * (i - len / 2)); };
  switch (shape) {
    case "dot":
      p.put(x, y, name === "sesame" || name === "coconutbit" ? hi : mid);
      if (s > 1.4) { p.put(x + 1, y, name === "sesame" || name === "coconutbit" ? mid : lo); if (name === "coconutbit") p.put(x + 1, y + 1, mid); }
      break;
    case "leaf": {
      const k = Math.max(1, Math.round(r * 0.9));
      for (const [i, j, z] of [[0, 0, 1], [-1, 0, 2], [1, 0, 1], [0, -1, 2], [0, 1, 0]] as const) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) if (s > 0.9 || Math.abs(i) + Math.abs(j) === 0 || hash(x + i, y + j) > 0.45) p.put(x + i * k + a, y + j * k + b, c[z]);
      break;
    }
    case "sliver": line(Math.round(r * 2.4), (_i, a, b) => { p.put(a, b + 1, lo); p.put(a, b, mid); if (s > 1.4) p.put(a, b - 1, hi); }); if (s <= 1.4) p.put(x, y, hi); break;
    case "stick": line(Math.round(r * 2.6), (_i, a, b) => { p.put(a, b + 1, lo); p.put(a, b, mid); p.put(a, b - 1, hi); if (s > 1.4) p.put(a + 1, b + 1, lo); }); break;
    case "cube": {
      const w = Math.max(2, Math.round(r * 1.7));
      for (let j = 0; j <= w; j++) for (let i = 0; i <= w; i++) p.put(x - w / 2 + i + 1, y - w / 2 + j + 1, SHADE, 0.22);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) p.put(x - w / 2 + i, y - w / 2 + j, j === 0 || i === 0 ? hi : j === w - 1 || i === w - 1 ? lo : (i + j) / w < 0.9 ? hi : mid);
      if (w > 2) p.put(x - w / 2 + w - 2, y - w / 2 + w - 2, mid);
      break;
    }
    case "ring": case "arc":
      p.disc(x, y, r + 0.4, (a, b, u, v, d) => {
        const ang = Math.atan2(v, u) - turn;
        if (shape === "arc" && Math.cos(ang) < -0.15) return;
        const edge = d > (shape === "arc" ? 0.5 : 0.62);
        if (shape === "arc" && !edge) return;
        if (name === "banana" || name === "rawbanana" || name === "lemon") p.put(a, b, d > 0.75 ? mid : d < 0.25 && name !== "lemon" ? mid : hi);
        else p.put(a, b, edge ? (u + v < 0 ? mid : lo) : name === "okra" || name === "karela" ? (d < 0.3 ? mid : hi) : hi);
      });
      break;
    case "floret": under(r, r); for (const [i, j] of [[0.55, 0.45], [-0.6, 0.4], [0, -0.5]]) blob(x + i * r, y + j * r, r * 0.72, r * 0.68); break;
    case "slab": {
      under(r * 1.1, r * 0.9);
      const wide = Math.abs(Math.cos(turn)) > 0.6;
      blob(x, y, wide ? r * 1.15 : r * 0.85, wide ? r * 0.8 : r * 1.05);
      if (name === "fish" && s > 0.8) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) p.put(x + i * r * 0.55, y + j, lo);
      break;
    }
    case "prawn": p.disc(x, y, r + 0.5, (a, b, u, v, d) => { if (d > 0.36 && Math.cos(Math.atan2(v, u) - turn) > -0.55) p.put(a, b, d > 0.82 ? lo : (Math.round(Math.atan2(v, u) * 4) & 1) ? mid : hi); }); break;
    case "egg": under(r, r * 0.85); blob(x, y, r, r * 0.82, food("egg")); blob(x + 0.2, y + 0.2, r * 0.48, r * 0.42, bit("yolk")); break;
    case "swirl": p.disc(x, y, r + 0.6, (a, b, u, v, d) => { if (Math.sin(Math.atan2(v, u) + d * 5 + turn) > 0.35) p.put(a, b, d > 0.7 ? mid : hi); }); break;
    default: under(r, r); blob(x, y, r, r);
  }
}

/** Spread things over a round area without letting them pile up. */
export function scatter(p: Px, bits: [string, number][], cx: number, cy: number, r: number, s: number, seed: string, more = 1) {
  const rnd = rng(seed), put: { x: number; y: number; r: number; name: string }[] = [];
  const list = bits.flatMap(([n, c]) => Array.from({ length: Math.max(1, Math.round(c * more)) }, () => n)).sort((a, b) => (SHAPE[b]?.[1] ?? 1) - (SHAPE[a]?.[1] ?? 1));
  for (const name of list) {
    const size = (SHAPE[name]?.[1] ?? 1) * s;
    let best = { x: cx, y: cy, gap: -1e9 };
    for (let k = 0; k < 14; k++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * Math.max(0, r - size * 0.8), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      const gap = Math.min(...put.map((q) => Math.hypot(q.x - x, q.y - y) - q.r - size), 3 * s);
      if (gap > best.gap) best = { x, y, gap };
    }
    put.push({ ...best, r: size, name });
  }
  for (const q of put.sort((a, b) => a.y - b.y)) draw(p, Math.round(q.x), Math.round(q.y), q.name, s, rnd() * 6.283);
}

/* ---------- steel ---------- */
const LIGHT = -2.3;
export function thali(size: number, t: Theme): Px {
  const R = Math.floor(size * 0.46) + 0.3, c = size / 2 - 0.5, p = new Px(size + Math.ceil(size * 0.06), size + Math.ceil(size * 0.09)), S = steel(t);
  p.shadow(c, c, R, size * 0.025, size * 0.05, SHADE, t === "dark" ? 0.5 : 0.3);
  p.disc(c, c, R, (x, y, u, v, d) => {
    const lit = Math.cos(Math.atan2(v, u) - LIGHT);
    let b: number;
    if (d > 1 - 1.4 / R) b = 0.1 + (lit > 0.5 ? 0.12 : 0); // outline
    else if (d > 0.9) b = 0.66 + lit * 0.36; // rolled rim
    else if (d > 0.9 - 1.3 / R) b = 0.34 + lit * 0.1;
    else if (d > 0.8) b = 0.56 - lit * 0.3; // wall falling away
    else {
      const a = Math.atan2(v, u), shine = Math.pow(Math.abs(Math.cos(a - LIGHT)), 7), dim = Math.pow(Math.abs(Math.cos(a - LIGHT - 1.57)), 5);
      b = 0.62 + shine * 0.26 - dim * 0.12 + (Math.floor(d * R) % 4 === 0 ? -0.03 : 0) + (lit > 0.2 && d > 0.7 ? -0.16 : 0);
    }
    p.put(x, y, step(S, b, x, y, 0.5));
  });
  return p;
}

/** A katori. Returns the radius of the food inside it. */
export function katori(p: Px, c: number, r: number, t: Theme) {
  const S = steel(t);
  p.shadow(c, c, r, r * 0.12, r * 0.2, SHADE, 0.34);
  p.disc(c, c, r, (x, y, u, v, d) => {
    const lit = Math.cos(Math.atan2(v, u) - LIGHT);
    const b = d > 1 - 1.2 / r ? 0.08 + (lit > 0.4 ? 0.14 : 0) : d > 0.84 ? 0.72 + lit * 0.34 : 0.42 - lit * 0.3;
    p.put(x, y, step(S, b, x, y, 0.4));
  });
  return r * (r > 12 ? 0.77 : 0.8);
}

/** The surface of a liquid or a heap inside a katori. */
export function fill(p: Px, c: number, r: number, f: Ramp, heap: boolean, seed: number) {
  p.disc(c, c + (heap ? 0 : 0.3), r, (x, y, u, v, d) => {
    const n = noise(x, y, Math.max(2, r / 4), seed) - 0.5;
    let b = heap ? dome(u, v, 0.1) + n * 0.5 : 0.56 + n * 0.34 + (u + v) * 0.07;
    if (!heap) {
      if (d > 0.8 && u + v < -0.3) b -= 0.26; // shadow of the wall
      if (Math.hypot(u + 0.34, v + 0.4) < 0.2) b += 0.26; // wet shine
      if (d > 0.88 && u + v > 0.5) b += 0.16;
    } else if (hash(x, y, seed) > 0.8) b += 0.14;
    p.put(x, y, step(f, b, x, y, 0.5));
  });
}

/* ---------- food straight on the plate ---------- */
function round(p: Px, cx: number, cy: number, r: number, f: Ramp, seed: number, name: string) {
  p.shadow(cx, cy, r, 1, Math.max(1, r * 0.09), SHADE, 0.3);
  const soft = name === "idli" || name === "upma";
  p.disc(cx, cy, r, (x, y, u, v, d) => {
    const wob = 1 - 0.035 * (1 + Math.sin(Math.atan2(v, u) * 5 + seed));
    if (d > wob) return;
    const n = noise(x, y, Math.max(2, r / 3.4), seed), puff = noise(x, y, Math.max(1.6, r / 7), seed + 5);
    let b = 0.66 + (n - 0.5) * 0.24 - (u + v) * 0.12;
    if (d > wob - 1.3 / r) b = u + v > 0 ? 0.12 : 0.34;
    else if (d > 0.84) b += u + v > 0.2 ? -0.16 : 0.12;
    if (puff > 0.76 && d < 0.86) b = soft ? 0.5 : 0.2 + (1 - puff) * 0.8;
    p.put(x, y, step(f, b, x, y, 0.45));
  });
}
function mound(p: Px, cx: number, cy: number, r: number, f: Ramp, seed: number, name: string) {
  p.shadow(cx, cy, r, 1.5, Math.max(1, r * 0.1), SHADE, 0.32);
  const smooth = ["khichdi", "moong", "masoor", "curd"].includes(name), long = ["rice", "pulao", "biryani", "lemonrice", "tomatorice", "tamarindrice", "semiya", "poha"].includes(name);
  p.disc(cx, cy, r, (x, y, u, v, d) => {
    const wob = 0.93 + 0.07 * noise(Math.cos(Math.atan2(v, u)) * 9 + 20, Math.sin(Math.atan2(v, u)) * 9 + 20, 2, seed);
    if (d > wob) return;
    let b = dome(u, v, 0.15) + 0.03;
    // Grains lie two pixels long, in rows that shift.
    const row = Math.floor(y), g = long ? hash(Math.floor((x + (hash(0, row, seed) > 0.5 ? 1 : 0)) / 2), row, seed) : hash(x, y, seed);
    b += smooth ? (noise(x, y, 3, seed) - 0.5) * 0.3 : (g - 0.5) * 0.36;
    if (d > wob - 1.2 / r && u + v > 0) b = 0.14;
    let c = f;
    if (name === "biryani" && g > 0.62) c = food("rice");
    if (name === "pulao" && g > 0.86) c = food("biryani");
    p.put(x, y, step(c, b, x, y, 0.25));
  });
}
function fold(p: Px, cx: number, cy: number, r: number, f: Ramp, seed: number) {
  // A dosa rolled into a long tube, lying at a slant.
  const a = -0.42, ca = Math.cos(a), sa = Math.sin(a), L = r, H = r * 0.3;
  for (let pass = 0; pass < 2; pass++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const u = (x * ca + y * sa) / L, v = (-x * sa + y * ca) / H;
    if (Math.abs(u) > 1 || Math.abs(v) > 1 - Math.max(0, Math.abs(u) - 0.9) * 2.4) continue;
    const X = Math.round(cx + x), Y = Math.round(cy + y);
    if (!pass) { p.put(X + 1, Y + Math.max(2, r * 0.13), SHADE, 0.12); continue; }
    let b = 0.72 - v * 0.32 - v * v * 0.2 + (noise(X, Y, Math.max(2, r / 6), seed) - 0.5) * 0.42;
    if (v > 0.32 && v < 0.32 + 1.5 / H) b -= 0.3; // the open edge of the fold
    if (Math.abs(u) > 0.9 && Math.hypot((Math.abs(u) - 0.95) * 9, v) < 0.6) b = 0.12;
    if (Math.abs(v) > 1 - 1.3 / H) b = v > 0 ? 0.08 : 0.5;
    p.put(X, Y, step(f, b, X, Y, 0.45));
  }
}
function ball(p: Px, cx: number, cy: number, r: number, f: Ramp, seed: number) {
  p.shadow(cx, cy, r, 1.2, Math.max(1, r * 0.16), SHADE, 0.32);
  p.disc(cx, cy, r, (x, y, u, v, d) => {
    let b = dome(u, v, 0) + 0.08 + (noise(x, y, 2, seed) - 0.5) * 0.14;
    if (d > 1 - 1.2 / r) b = u + v > 0 ? 0.08 : 0.42;
    p.put(x, y, step(f, b, x, y, 0.4));
  });
}
function square(p: Px, cx: number, cy: number, w: number, h: number, f: Ramp, seed: number, crust: boolean) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.put(cx - w / 2 + x + 1.5, cy - h / 2 + y + Math.max(1.5, h * 0.12), SHADE, 0.3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = Math.round(cx - w / 2 + x), Y = Math.round(cy - h / 2 + y), e = Math.min(x, y, w - 1 - x, h - 1 - y);
    if (e < 1 && (x < 1 || x > w - 2) && (y < 1 || y > h - 2)) continue;
    let b = 0.74 + (noise(X, Y, 2.4, seed) - 0.5) * 0.4 - (x / w + y / h - 1) * 0.12;
    if (e < Math.max(1, w * (crust ? 0.13 : 0.06))) b = x > w * 0.8 || y > h * 0.8 ? 0.14 : crust ? 0.32 : 0.95;
    p.put(X, Y, step(f, b, X, Y, 0.4));
  }
}
/** A sandwich cut from corner to corner, with the filling showing along the cut. */
function wedge(p: Px, cx: number, cy: number, z: number, f: Ramp, seed: number, bits: [string, number][]) {
  const gap = Math.max(1.5, z * 0.07), fillw = Math.max(2, z * 0.16), names = bits.map((b) => b[0]);
  for (let pass = 0; pass < 2; pass++) for (let y = 0; y < z; y++) for (let x = 0; x < z; x++) {
    const d = x + y - z, side = d < 0 ? -1 : 1, X = Math.round(cx - z / 2 + x + side * gap), Y = Math.round(cy - z / 2 + y + side * gap * 0.5), e = Math.min(x, y, z - 1 - x, z - 1 - y);
    if (e < 1 && (x < 1 || x > z - 2) && (y < 1 || y > z - 2)) continue;
    if (!pass) { p.put(X + 1.5, Y + 2, SHADE, 0.24); continue; }
    if (Math.abs(d) < fillw) p.put(X, Y, Math.abs(d) < 1 ? food("bread")[0] : rampOf(names[Math.floor((x - y + z) / 3.2) % names.length])[Math.abs(d) < fillw / 2 ? 1 : 2]);
    else p.put(X, Y, step(f, e < Math.max(1, z * 0.09) ? (side > 0 ? 0.14 : 0.32) : 0.74 + (noise(X, Y, 2.4, seed) - 0.5) * 0.36, X, Y, 0.4));
  }
}
function fruit(p: Px, c: number, r: number, name: string) {
  if (name === "banana") {
    p.disc(c, c - r * 0.35, r * 1.25, (x, y, u, v, d) => {
      const a = Math.atan2(v, u);
      if (a < 0.1 || a > 2.95) return;
      const t = (a - 0.1) / 2.85, w = 0.2 * Math.sin(Math.PI * clamp(t, 0.06, 0.94)) + 0.06, mid = 0.74;
      if (Math.abs(d - mid) > w) return;
      const k = (d - mid) / w;
      p.put(x + 1, y + 2, SHADE, 0.1);
      p.put(x, y, t < 0.06 || t > 0.95 ? bit("char")[0] : step(bit("banana").concat(), 0.55 - k * 0.45, x, y, 0.5));
    });
    return;
  }
  const n = name === "orange" ? 2 : 1, q = name === "orange" ? r * 0.56 : r * 0.72;
  for (let i = 0; i < n; i++) {
    const cx = c + (n === 1 ? 0 : (i ? 1 : -1) * q * 0.86), cy = c + (n === 1 ? 0 : (i ? 1 : -1) * q * 0.4), f = bit(name as BitName);
    p.shadow(cx, cy, q, 1.5, q * 0.18, SHADE, 0.32);
    p.disc(cx, cy, q, (x, y, u, v, d) => {
      let b = dome(u, v, 0) + (hash(x, y, 3) > 0.86 ? 0.12 : 0);
      if (d > 1 - 1.2 / q) b = 0;
      if (Math.hypot(u + 0.36, v + 0.42) < 0.17) b = 1;
      p.put(x, y, step(f, b, x, y, 0.5));
    });
    const s = Math.max(1, q / 8), leaf = bit("curryleaf");
    for (let k = 0; k < 3 * s; k++) { p.put(cx + k * 0.4, cy - q * 0.1 - k, bit("char")[0]); p.put(cx + 1 + k, cy - q * 0.2 - 2 * s + k * 0.3, leaf[1]); p.put(cx + 1 + k, cy - q * 0.2 - 2 * s - 1 + k * 0.3, leaf[2]); }
  }
}
function glass(p: Px, c: number, r: number, f: Ramp, t: Theme, seed: number) {
  const S = steel(t);
  p.shadow(c, c, r, r * 0.3, r * 0.42, SHADE, 0.34);
  p.disc(c, c, r, (x, y, u, v, d) => {
    const lit = Math.cos(Math.atan2(v, u) - LIGHT);
    if (d > 1 - 1.2 / r) return p.put(x, y, S[1]);
    if (d > 0.8) return p.put(x, y, step(S, 0.74 + lit * 0.36, x, y, 0.4));
    if (d > 0.72) return p.put(x, y, step(S, 0.3 - lit * 0.22, x, y, 0.3));
    let b = 0.62 + (noise(x, y, 3, seed) - 0.5) * 0.24 + (u + v) * 0.12;
    if (d > 0.62) b += (hash(x, y, seed) > 0.5 ? 0.26 : 0.1); // froth at the edge
    if (u + v < -0.62) b -= 0.28;
    if (Math.hypot(u + 0.2, v + 0.26) < 0.14) b = 1;
    p.put(x, y, step(f, b, x, y, 0.45));
  });
}

/* ---------- laying a meal out ---------- */
const IN_STEEL = new Set(["bowl", "dry", "cup", "glass"]);
export type Serving = { dish: string; role?: string; servings?: number; blocked?: boolean };
type Slot = { part: Part; dish: string; key: string; servings: number; blocked?: boolean };

const memo = new Map<string, unknown>();
export const once = <T,>(key: string, make: () => T): T => (memo.has(key) ? (memo.get(key) as T) : (memo.set(key, make()), memo.get(key) as T));

function vessel(slot: Slot, r: number, t: Theme): Omit<Piece, "key" | "dish" | "x" | "y"> {
  const { part: q, dish, servings } = slot;
  return once(`v|${dish}|${q.kind}|${q.food}|${r}|${t}`, () => {
    const pad = Math.ceil(r * 0.4), w = Math.ceil(r) * 2 + 1 + pad, c = Math.ceil(r), p = new Px(w, w), seed = hash(dish.length, dish.charCodeAt(0), q.food.length) * 99 | 0;
    if (q.kind === "glass") {
      glass(p, c, r * 0.86, food(q.food as FoodName), t, seed);
      scatter(p, q.bits, c, c, r * 0.4, r / 12, dish);
    } else {
      const inside = katori(p, c, r, t), heap = q.kind === "dry";
      fill(p, c, inside, food(q.food as FoodName), heap, seed);
      scatter(p, q.bits, c, c, inside * 0.9, Math.max(0.8, inside / 8), dish, servings > 1 ? 1.15 : 1);
    }
    return { src: p.url(), w, h: w };
  });
}
function flat(slot: Slot, r: number, t: Theme): Omit<Piece, "key" | "dish" | "x" | "y"> {
  const { part: q, dish, servings } = slot;
  return once(`f|${dish}|${q.kind}|${q.food}|${servings}|${r}|${t}`, () => {
    const c = Math.ceil(r * 1.15), w = c * 2 + 1, p = new Px(w, w + Math.ceil(r * 0.12)), f = q.kind === "fruit" ? [] : food(q.food as FoodName);
    const n = Math.max(1, Math.round(q.n * servings)), s = Math.max(0.85, r / 13), seed = q.food.charCodeAt(0) + q.food.length;
    const fan = (k: number, step: number, size: number, go: (x: number, y: number, i: number, r: number) => void) => { for (let i = 0; i < k; i++) { const o = i - (k - 1) / 2; go(c + o * step, c - o * step * 0.42, i, size); } };
    if (q.kind === "round") {
      const k = Math.min(n, 6), size = r * (k === 1 ? 0.96 : k === 2 ? 0.84 : k < 5 ? 0.76 : 0.7);
      fan(k, k === 1 ? 0 : ((r * 1.12 - size) * 2) / (k - 1), size, (x, y, i, z) => { round(p, x, y, z, f, seed + i * 7, q.food); if (i === k - 1 || k < 3) scatter(p, q.bits, x, y, z * 0.74, s, dish + i, 0.8); });
    } else if (q.kind === "fold") {
      const k = Math.min(n, 4), gap = r * (k > 2 ? 0.42 : 0.62);
      for (let i = 0; i < k; i++) { const o = i - (k - 1) / 2; fold(p, c + o * 1.5, c + o * gap, r * (k > 2 ? 0.86 : 1), f, seed + i * 5); }
      if (q.bits.length) scatter(p, q.bits, c + r * 0.72, c - r * 0.3, r * 0.2, s * 0.8, dish);
    } else if (q.kind === "ball") {
      const k = Math.min(n, 7), z = r * (k === 1 ? 0.72 : k < 4 ? 0.5 : 0.38);
      for (let i = 0; i < k; i++) { const a = -1.57 + (i * 6.283) / k, d = k === 1 ? 0 : k === 2 ? z * 0.95 : z * (k < 5 ? 1.06 : 1.5); ball(p, c + Math.cos(a) * d, c + Math.sin(a) * d, z, f, seed + i); }
    } else if (q.kind === "square") {
      const k = Math.min(n, 8);
      if (k === 2) {
        const z = Math.round(r * 1.12);
        for (let i = 0; i < 2; i++) { const o = i ? 1 : -1, x = c + o * r * 0.42, y = c + o * r * 0.26; square(p, x, y, z, z, f, seed + i, q.food === "bread"); scatter(p, q.bits, x, y, z * 0.34, s * 1.1, dish + i, 0.7); }
      } else {
        const cols = k === 1 ? 1 : k <= 4 ? 2 : 3, rows = Math.ceil(k / cols), z = Math.round(Math.min((r * 1.75) / cols, (r * 1.75) / rows, r * 1.3) - 1);
        for (let i = 0; i < k; i++) { const x = c + ((i % cols) - (cols - 1) / 2) * (z + 1.5), y = c + (Math.floor(i / cols) - (rows - 1) / 2) * (z + 1.5); square(p, x, y, z, z, f, seed + i, q.food === "bread"); scatter(p, q.bits, x, y, z * 0.36, s * 0.9, dish + i, 1 / Math.sqrt(k)); }
      }
    } else if (q.kind === "wedge") {
      wedge(p, c, c, Math.round(r * 1.45), f, seed, q.bits);
    } else if (q.kind === "roll") {
      fold(p, c, c, r, f, seed); scatter(p, q.bits, c + r * 0.74, c - r * 0.33, r * 0.24, s * 0.85, dish);
    } else if (q.kind === "fruit") {
      fruit(p, c, r * (servings > 1 ? 1 : 0.9), q.food);
    } else {
      const z = r * clamp(0.74 + servings * 0.13, 0.78, 1.04); mound(p, c, c, z, f, seed, q.food); scatter(p, q.bits, c, c, z * 0.78, s, dish, 1.2);
    }
    return { src: p.url(), w: p.w, h: p.h };
  });
}

export const plate = (size: number, t: Theme) => once(`thali|${size}|${t}`, () => { const p = thali(size, t); return { src: p.url(), w: p.w, h: p.h }; });

/** An empty katori, for a plate that is still being filled. */
export const emptyKatori = (size: number, t: Theme) => once(`empty|${size}|${t}`, () => {
  const r = Math.round(size * 0.46 * 0.315) + 0.3, c = Math.ceil(r), w = c * 2 + 1 + Math.ceil(r * 0.4), p = new Px(w, w), inside = katori(p, c, r, t), S = steel(t);
  p.disc(c, c, inside, (x, y, u, v) => p.put(x, y, step(S, 0.56 + (u + v) * 0.2, x, y, 0.5)));
  return { src: p.url(), w, h: w };
});
/** What is left after a meal: a wiped plate and a few crumbs. */
export const crumbs = (size: number) => once(`crumbs|${size}`, () => {
  const p = new Px(size, size), rnd = rng("crumbs"), c = size / 2;
  for (let i = 0; i < size * 0.5; i++) {
    const a = 0.3 + rnd() * 2.2, d = size * 0.3 * (0.75 + rnd() * 0.3);
    p.put(c + Math.cos(a) * d, c + Math.sin(a) * d, food("toor")[2 + (i & 1)], 0.4);
  }
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.3, d = Math.sqrt(rnd()) * size * 0.27, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d; p.put(x + 1, y + 1, SHADE, 0.25); p.put(x, y, food("roti")[1 + (i % 3)]); }
  return { src: p.url(), w: size, h: size };
});
/** A lid with crossed tape, for a dish that must not be cooked. */
const lid = (r: number, t: Theme) => once(`lid|${r}|${t}`, () => {
  const c = Math.ceil(r), w = c * 2 + 1 + Math.ceil(r * 0.4), p = new Px(w, w), S = steel(t), tape = [[122, 14, 22], [196, 30, 38], [240, 82, 74]] as Rgb[];
  p.shadow(c, c, r, r * 0.12, r * 0.2, SHADE, 0.34);
  p.disc(c, c, r, (x, y, u, v, d) => {
    const a = Math.abs(u - v) * 0.707, b = Math.abs(u + v) * 0.707, wide = 0.17;
    if (d > 1 - 1.2 / r) return p.put(x, y, S[0]);
    if (Math.min(a, b) < wide) return p.put(x, y, Math.min(a, b) > wide - 1 / r ? tape[0] : u + v < 0 ? tape[2] : tape[1]);
    p.put(x, y, step(S, dome(u, v, 0) + 0.02, x, y, 0.5));
  });
  return { src: p.url(), w, h: w };
});

/** Where everything goes on the thali: breads and rice low, katoris in an arc above them. */
export function serve(items: Serving[], size: number, t: Theme): Piece[] {
  const R = size * 0.46, c = size / 2 - 0.5, slots: Slot[] = items.flatMap((i) => parts(i.dish, i.role).map((part, k) => ({ part, dish: i.dish, key: `${i.dish}-${k}`, servings: i.servings ?? 1, blocked: i.blocked })));
  const flats = slots.filter((s) => !IN_STEEL.has(s.part.kind)), cups = slots.filter((s) => IN_STEEL.has(s.part.kind)), out: Piece[] = [];
  const at = (s: Slot, art: Omit<Piece, "key" | "dish" | "x" | "y">, x: number, y: number, mid: number) => out.push({ ...art, key: s.key, dish: s.dish, x: Math.round(c + x * R - mid), y: Math.round(c + y * R - mid) });
  const n = cups.length;
  // Bread or rice.
  const fr = R * (n === 0 ? 0.66 : n === 1 ? 0.53 : 0.47), one = flats.length === 1;
  flats.forEach((s, i) => {
    const x = one ? (n === 0 ? 0 : n === 1 ? -0.19 : n === 2 ? -0.23 : -0.24) : (i ? 0.36 : -0.36), y = n === 0 ? (one ? 0 : i ? 0.22 : -0.16) : n === 1 ? 0.19 : one ? 0.26 : 0.34, r = one ? fr : R * 0.4;
    if (s.blocked) at(s, lid(Math.round(r * 0.8) + 0.3, t), x, y, Math.ceil(r * 0.8)); else at(s, flat(s, r, t), x, y, Math.ceil(r * 1.15));
  });
  // Katoris.
  const alone = !flats.length, spread = 1.12;
  cups.forEach((s, i) => {
    const big = alone && n === 1 ? 0.6 : alone && n === 2 ? 0.42 : n > 3 ? 0.27 : n === 1 ? 0.37 : n === 2 ? 0.355 : 0.315, r = Math.round(R * big * (s.part.kind === "cup" ? 0.84 : 1)) + 0.3;
    let x: number, y: number;
    if (alone && n === 1) [x, y] = [0, 0];
    else if (alone && n === 2) [x, y] = [i ? 0.38 : -0.38, i ? 0.16 : -0.14];
    else if (n === 1) [x, y] = [0.42, -0.42];
    else { const a = (one ? -0.82 : -1.57) + (i - (n - 1) / 2) * (n === 2 ? 1.42 : n > 3 ? 0.88 : spread); [x, y] = [Math.cos(a) * 0.57, Math.sin(a) * 0.57]; }
    at(s, s.blocked ? lid(r, t) : vessel(s, r, t), x, y, Math.ceil(r));
  });
  return out;
}

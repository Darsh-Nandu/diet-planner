/** A tiny pixel painter. Everything is lit from the top left and ends up in short colour ramps. */
export type Rgb = [number, number, number];
export type Ramp = Rgb[]; // dark to light

export const hex = (s: string): Rgb => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const ramp = (s: string): Ramp => s.trim().split(/\s+/).map((c) => hex("#" + c));

/** Repeatable random numbers, so a dish always looks the same. */
export function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
export const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 374, 374761393) ^ Math.imul(y + 911, 668265263) ^ Math.imul(s + 17, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise made of blended random squares, `size` pixels wide. */
export const noise = (x: number, y: number, size: number, s = 0) => {
  const fx = x / size, fy = y / size, ix = Math.floor(fx), iy = Math.floor(fy);
  const u = fx - ix, v = fy - iy, k = (t: number) => t * t * (3 - 2 * t);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * k(u) + (c - a) * k(v) + (a - b - c + d) * k(u) * k(v);
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
/** Pick a step of a ramp for a brightness of 0 to 1, with a little dither between steps. */
export const step = (r: Ramp, v: number, x: number, y: number, dither = 0.55): Rgb =>
  r[clamp(Math.floor(clamp(v) * (r.length - 1) + 0.5 + (bayer(x, y) - 0.5) * dither), 0, r.length - 1)];

export class Px {
  data: Uint8ClampedArray<ArrayBuffer>;
  constructor(public w: number, public h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  put(x: number, y: number, c: Rgb, a = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, d = this.data, b = d[i + 3] / 255, o = a + b * (1 - a);
    if (o <= 0) return;
    for (let k = 0; k < 3; k++) d[i + k] = (c[k] * a + d[i + k] * b * (1 - a)) / o;
    d[i + 3] = o * 255;
  }
  /** Visit each pixel of a circle: position from -1 to 1, and distance from the middle. */
  disc(cx: number, cy: number, r: number, f: (x: number, y: number, u: number, v: number, d: number) => void) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const u = (x - cx) / r, v = (y - cy) / r, d = Math.hypot(u, v);
        if (d <= 1) f(x, y, u, v, d);
      }
  }
  shadow(cx: number, cy: number, r: number, dx: number, dy: number, c: Rgb, a = 0.34) {
    this.disc(cx + dx, cy + dy, r + 1.5, (x, y, _u, _v, d) => {
      if (d < 0.9 || bayer(x, y) > (d - 0.9) * 10) this.put(x, y, c, a);
    });
  }
  url() {
    const c = document.createElement("canvas");
    c.width = this.w; c.height = this.h;
    c.getContext("2d")!.putImageData(new ImageData(this.data, this.w, this.h), 0, 0);
    return c.toDataURL();
  }
}

/** Brightness of a round, raised thing at (u, v). */
export const dome = (u: number, v: number, flat = 0.55) => {
  const z = Math.sqrt(Math.max(0, 1 - (u * u + v * v) * (1 - flat * 0.4)));
  return clamp(0.36 + (-u * 0.42 - v * 0.52) * (1 - flat * 0.5) + z * 0.34);
};
export { clamp };

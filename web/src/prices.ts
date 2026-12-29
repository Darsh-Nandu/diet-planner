import { call, mine } from "./api";

export type Pack = { g: number; name: string };
const SIZES = [50, 100, 200, 250, 400, 500, 1000, 2000, 5000];
/** Twelve eggs at about 57 g each with the shell, which is 50 g without it, as in the recipes. */
const DOZEN = 684;
export const LEAST = 5, MOST = 6000; // rupees a kilo, the same limits as the server

/** The sizes people buy things in. The planner itself only knows rupees a kilo. */
export const packs = (key: string, liquid: boolean): Pack[] => [
  ...(key === "egg" ? [{ g: DOZEN / 2, name: "6 eggs" }, { g: DOZEN, name: "12 eggs" }] : []),
  ...SIZES.map((g) => ({ g, name: g < 1000 ? `${g} ${liquid ? "ml" : "g"}` : `${g / 1000} ${liquid ? (g === 1000 ? "litre" : "litres") : "kg"}` })),
];
const cents = (n: number) => Math.round(n * 100) / 100;
export const perKilo = (rupees: number, g: number) => cents((rupees * 1000) / g);
export const forPack = (kilo: number, g: number) => cents((kilo * g) / 1000);

/** The size you last typed a price for, so it comes back the way you wrote it. */
const BOX = "thali-packs";
const read = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(BOX) ?? "{}"); } catch { return {}; } };
export const packOf = (key: string, group: string) => read()[key] ?? (key === "egg" ? DOZEN : group === "spice" ? 100 : 1000);
const keepPack = (key: string, g: number) => { try { localStorage.setItem(BOX, JSON.stringify({ ...read(), [key]: g })); } catch { /* private window */ } };

let line: Promise<unknown> = Promise.resolve();
/** Save one price, or take it away. Saving replaces the whole list, so saves wait for each other and read it again first. */
export function savePrice(key: string, kilo: number | undefined, pack: number) {
  const next = line.then(async () => {
    const now = (await mine()).prices;
    if (kilo === undefined) delete now[key]; else now[key] = kilo;
    await call("PUT", "/prices", now);
    keepPack(key, pack);
    return now;
  });
  line = next.catch(() => undefined);
  return next;
}
/** Run this after any price still being saved, so a page you go to next does not show the old one. */
export const afterSaves = <T>(get: () => Promise<T>) => line.then(get);
export const myPrices = () => afterSaves(() => mine().then((m) => m.prices));

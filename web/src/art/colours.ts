import { ramp, type Ramp } from "./paint";

/** Food, dark to light. The dark end leans red or blue, the light end leans yellow, so nothing looks grey. */
const F = {
  toor: "8a3d0c c2690f e8981c f9c22e ffe27a",
  moong: "94620f c8951f e8c144 f8dd77 fff3b8",
  masoor: "8c2f10 c2521a e87a2c f9a44e ffcf8f",
  makhani: "3a140f 632317 8e3a22 b95c38 e39a6c",
  tomato: "6b1410 a3261a d2442a ee7146 ffab7a",
  makhni: "8a2c0c c4500f ee7b1e ffa449 ffd195",
  brown: "3d1a10 6b3018 9a4f26 c47a3f e8ae72",
  palak: "12351d 1d5a2a 2f8038 56a846 93cf69",
  coconut: "a58a5c cfb98a e9dab0 f8efd2 fffdf2",
  kadhi: "a87010 d8a024 f3c94c fde185 fff5c6",
  curd: "b9a998 d9cfc2 efe9df fbf8f1 ffffff",
  rasam: "5e1a0c 8f3010 c0501a de7a34 f5ad66",
  mustardgravy: "7a4a08 ad7410 d9a01c f3c640 ffe88a",
  rice: "a3979c cbc2c3 e7e1de f8f5f0 ffffff",
  pulao: "a07432 cfa65a ebcf8c fae8ba fffaea",
  biryani: "8a3f10 c4701c e9a13a f8cd74 fff0c4",
  lemonrice: "a8700a d9a01a f7cb36 ffe470 fff6bf",
  tomatorice: "8f2a10 c94f1c ee7c34 ffab62 ffdba6",
  tamarindrice: "5a2c12 8c4e20 b87836 daa45c f3d197",
  khichdi: "96610f c8922a e6bd55 f7dc8c fff3c9",
  bajrakhichdi: "54401f 7f6636 a68d55 c9b37e e8d9b0",
  roti: "7d4a26 b37d48 dba96c f1cd96 fbe7c4",
  rotighee: "8a4e1c c08138 e6b058 f9d684 fff0bd",
  bajra: "4a4034 72654f 988a6e bbae90 dcd2b8",
  jowar: "8a7a62 b3a486 d5c8aa ece2c8 fbf6e6",
  makki: "9a640a cf951c f0be38 ffdc6c fff3b4",
  ragi: "331d1c 55332e 7a4f45 a07567 c9a293",
  missi: "8a5410 bd8020 e2a93a f6cc66 ffeaa6",
  kuttu: "42352e 685446 8e7763 b39d86 d6c5ae",
  dosa: "8f400d c56c1a e79c38 f9c868 ffe8aa",
  idli: "a9b2cc d2d9e6 ebeff4 fafbfc ffffff",
  chilla: "9a5a0a cf8a16 f0b52c ffd658 fff0a8",
  greendosa: "4c5a12 748628 9cae42 c4d06c e8eca6",
  poha: "a8740c d9a522 f6cd42 ffe67c fff6c2",
  upma: "a07a3c ccab66 e8d096 f8e9c2 fffaea",
  semiya: "9a5c1c cc8a34 eab45a f9d68c fff0c6",
  sabudana: "9aa0b4 c6cad6 e4e6ec f7f7f8 ffffff",
  oats: "9c7a50 c8a87c e4cca4 f5e6cc fffaf0",
  bread: "9c5a1e cc8a3c ecb868 fbdc9c fff2cf",
  bhaji: "6f160c a62c12 d44e1c f07c36 ffb270",
  sprouts: "4f5a1c 7a8630 a8b048 d2d270 f2efac",
  dhokla: "a8780a dca81c f9d03c ffe978 fff8c4",
  handvo: "7a4210 ae6c1e d99a38 f3c468 ffe8aa",
  chikki: "5a2a0c 8c4a14 bd7424 e3a044 fbd080",
  milk: "b9a998 d9cfc2 f1ebdf fdfaf2 ffffff",
  chai: "5e2c10 8a4a1e b06c34 cf9258 ecc090",
  shake: "b08a4a d6b476 eed39e fae9c6 fffaea",
  chaas: "a8b49a cdd8bc e6eed8 f7faf0 ffffff",
  ragimalt: "4e2e2a 78504a a07a6e c6a496 e8cfc2",
  water: "5d86a8 8fb6cf bcd9e6 e2f2f6 ffffff",
  chutney: "8fa27a bccaa2 dde5c6 f3f6e4 ffffff",
  makhana: "a8946c d0bd96 ebdcbe faf2e0 ffffff",
  soup: "8a2c0c bf521a e07e34 f5ab62 ffd9a4",
  egg: "a8aec6 d4d9e6 f0f2f6 ffffff ffffff",
} as const;

/** Small things on top: three shades each. */
const T = {
  pea: "1c6a2c 45a53a 98da60", coriander: "155c30 3a9c42 7ccb58", chilli: "8e1212 dc2c20 ff7350", greenchilli: "1d6420 4fa52e a5da5c",
  potato: "b87c18 ecbf4a ffe99c", paneer: "cbb58e f5e9cc fffef6", carrot: "b8420a f27c1a ffb458", tomatobit: "98180f e43c24 ff8a66",
  onion: "a8457a e59abb fee2ec", cucumber: "2f7a34 a9d77e e9f7c6", chickpea: "96581c d99c48 f8d08a", rajmabean: "3f0a12 7e1a20 b8423a",
  chana: "2a140e 583020 92593a", lobia: "8a6434 cfa56a f0d6a4", chicken: "8a441a cc8240 f4be7e", mutton: "381610 6e3222 a8603e",
  fish: "8a5626 d49c50 f8d692", prawn: "bd3514 f7723a ffb890", soya: "5a300f 96602a cc9550", tofu: "bfb49a eee6d2 fffdf6",
  brinjal: "220e30 4c2464 8650a0", okra: "1e5a1c 4c9632 a2d268", beetroot: "4c0828 92164a cc427a", gobi: "b0924e ecd99e fffbe2",
  mushroom: "5e4434 a88768 dfc9ae", peanut: "82420f c98240 f4c88a", cashew: "bf9650 f4d99a fff5d4", seed: "1f1418 3a262a 5e444a",
  curryleaf: "0c4622 1f7c36 60b64e", cumin: "4a280c 754618 a06c30", pomegranate: "740822 d41c44 ff8096", cabbage: "8aa84a c4da84 eef6c4",
  bean: "1c5a28 3f8f38 86c654", pumpkin: "b85a08 f5981c ffc95e", lauki: "7ca04c bcd98a e8f4c4", karela: "2a5a20 5a8a34 9cbc58",
  coconutbit: "c4cdd8 f0f4f6 ffffff", jackfruit: "7a4a1c b88444 e0b878", rawbanana: "a07a2c d9b45c f6e09c", methi: "123f20 226a32 4f9644",
  capsicum: "14662c 2fa03c 86d860", banana: "c08a14 f5cd44 fff2a4", apple: "8e1020 d8283a ff8a80", papaya: "c0400c f7802c ffb872",
  orange: "c24c04 ff8a14 ffc05a", guava: "5e8a24 a8cc50 e0f09c", almond: "6a3410 a8622a dca066", walnut: "6a4218 a87a42 dcb880",
  dates: "2c0e0a 5c2416 94482c", raisin: "3a1408 6e2c14 a85834", corn: "c88a08 fdc926 fff08c", lemon: "b8980c f5dc34 fff9a4",
  mint: "0f5a3c 2a9a5e 7cd296", sesame: "c8a86c f2dfb0 fffbe8", yolk: "d07404 ffae18 ffdc62", cream: "e2d6c0 fff8ea ffffff",
  butter: "d8a828 ffe068 fff6b8", drumstick: "2a5c2c 5c9244 a4cc74", char: "3f1e10 5e3018 7e4826",
} as const;

export type FoodName = keyof typeof F;
export type BitName = keyof typeof T;
const cache = new Map<string, Ramp>();
const get = (s: string) => cache.get(s) ?? (cache.set(s, ramp(s)), cache.get(s)!);
export const food = (n: FoodName): Ramp => get(F[n]);
export const bit = (n: BitName): Ramp => get(T[n]);

/** Stainless steel: cool, with a clean white edge. */
export const STEEL = ramp("2f3a55 5b6b87 8b9cb4 b4c2d2 d5dfe8 eef4f8 ffffff");
export const STEEL_NIGHT = ramp("16202f 33465a 5a7084 8296a4 a9b9bf d0d8d4 fff3d2");

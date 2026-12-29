import type { Item } from "../api";

const m = (name: string, ...dishes: string[]) => ({ name, items: dishes.map((dish, i): Item => ({ dish, name: "", role: i === 1 ? "staple" : i ? "side" : "main", servings: 1 })) });
/** Example dinners, all from the real dish list. */
export const DINNERS = [m("Rajma and jeera rice", "rajma_masala", "jeera_rice", "kachumber"), m("Palak paneer and roti", "palak_paneer", "roti", "dal_tadka"), m("Dal makhani and roti", "dal_makhani", "roti", "aloo_gobi"), m("Dal tadka and rice", "dal_tadka", "rice_plain", "bhindi_masala"), m("Sambar and rice", "sambar", "rice_plain", "beans_poriyal"), m("Matar paneer and roti", "matar_paneer", "roti", "cucumber_raita")];

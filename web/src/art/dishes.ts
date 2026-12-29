/** What each dish looks like. Parts are joined with "+":
 *  kind, food colour, then small things on top as name:count.
 *  Kinds on the plate: round, fold, ball, mound, square, wedge, roll, fruit. In steel: bowl, dry, cup, glass. */
const A: Record<string, string> = {
  roti: "round roti 2", ghee_roti: "round rotighee 2", bajra_roti: "round bajra 2", jowar_roti: "round jowar 2", makki_roti: "round makki 2",
  ragi_roti: "round ragi 2 onion:3", missi_roti: "round missi 2 onion:3 cumin:4", kuttu_roti: "round kuttu 2", ragi_mudde: "ball ragi 1",
  rice_plain: "mound rice", jeera_rice: "mound rice cumin:12 coriander:2", lemon_rice: "mound lemonrice peanut:4 curryleaf:3 seed:5",
  curd_rice: "mound curd cucumber:3 carrot:3 seed:5 curryleaf:2",
  dal_tadka: "bowl toor chilli:2 coriander:3 cumin:3", dal_tadka_jain: "bowl toor tomatobit:3 cumin:4 coriander:2", moong_dal_plain: "bowl moong cumin:5 coriander:2",
  masoor_dal_d: "bowl masoor coriander:3 cumin:3", chana_dal_d: "bowl toor chickpea:4 coriander:3", dal_makhani: "bowl makhani cream:2 coriander:2 rajmabean:3",
  panchmel_dal: "bowl toor chana:3 coriander:3 cumin:3", sambar: "bowl masoor drumstick:2 carrot:3 onion:2 curryleaf:2", dal_palak: "bowl moong methi:7 chilli:1",
  dalma: "bowl moong pumpkin:3 brinjal:2 rawbanana:2 coconutbit:3", cholar_dal: "bowl toor coconutbit:5 raisin:2", gujarati_dal: "bowl masoor peanut:4 coriander:3 seed:3",
  rajma_masala: "bowl tomato rajmabean:8 coriander:2", chole: "bowl brown chickpea:8 coriander:2 onion:1", kala_chana_curry: "bowl brown chana:9 coriander:2",
  lobia_curry: "bowl makhni lobia:9 coriander:2", kadala_curry: "bowl brown chana:7 coconutbit:4 curryleaf:2", moong_usal: "dry sprouts pea:4 coconutbit:4 onion:2",
  misal: "bowl tomato chickpea:4 pea:3 onion:3 coriander:2", soya_curry: "bowl tomato soya:6 coriander:2", soya_keema: "dry brown soya:6 pea:6",
  kadhi: "bowl kadhi curryleaf:4 seed:7 coriander:2", gujarati_kadhi: "bowl kadhi curryleaf:4 cumin:7", gatte: "bowl kadhi pumpkin:5 coriander:2",
  palak_paneer: "bowl palak paneer:6 cream:1", matar_paneer: "bowl tomato paneer:5 pea:6", paneer_bhurji: "dry makhni paneer:8 capsicum:3 onion:2",
  kadai_paneer: "bowl tomato paneer:5 capsicum:4 onion:2", shahi_paneer: "bowl makhni paneer:5 cream:2 cashew:2", paneer_jain: "bowl makhni paneer:6 coriander:2",
  tofu_bhurji: "dry toor tofu:8 capsicum:3 coriander:2", tofu_curry: "bowl tomato tofu:5 pea:5", malai_kofta_light: "bowl makhni soya:4 cream:2",
  egg_curry: "bowl tomato egghalf:2 coriander:2", egg_bhurji: "dry toor yolk:5 cream:4 greenchilli:2 onion:2", chicken_curry: "bowl tomato chicken:4 coriander:2",
  chicken_dry: "dry brown chicken:6 curryleaf:3 coconutbit:2", chicken_breast_tawa: "dry missi chicken:7 lemon:1 coriander:2", chicken_palak: "bowl palak chicken:5",
  chicken_keema: "dry brown chicken:6 pea:5 coriander:2", butter_chicken_light: "bowl makhni chicken:4 cream:2", mutton_curry: "bowl brown mutton:5 coriander:2",
  fish_curry_mustard: "bowl mustardgravy fish:2 greenchilli:2 seed:4", fish_curry_coconut: "bowl makhni fish:2 curryleaf:2", fish_tawa: "dry missi fish:3 lemon:1 coriander:1",
  prawn_masala: "bowl tomato prawn:5 coriander:2",
  aloo_gobi: "dry toor potato:5 gobi:4 coriander:2", bhindi_masala: "dry palak okra:9 onion:2", baingan_bharta: "dry brown brinjal:5 coriander:3 onion:2",
  cabbage_matar: "dry sprouts cabbage:8 pea:5", cabbage_thoran: "dry sprouts cabbage:9 coconutbit:5 seed:3", beans_poriyal: "dry palak bean:9 coconutbit:5",
  carrot_beans: "dry palak carrot:6 bean:6", lauki_sabzi: "dry sprouts lauki:7 tomatobit:2 coriander:2", tori_sabzi: "dry palak lauki:6 karela:3 tomatobit:2",
  karela_sabzi: "dry palak karela:8 onion:3", pumpkin_sabzi: "dry makhni pumpkin:8 coriander:2", aloo_matar: "bowl tomato potato:5 pea:6", jeera_aloo: "dry toor potato:8 cumin:5 coriander:3",
  aloo_palak: "dry palak potato:6 methi:3", methi_aloo: "dry palak potato:6 methi:6", capsicum_besan: "dry chilla capsicum:8", mushroom_masala: "bowl brown mushroom:6 coriander:2",
  mushroom_matar: "bowl tomato mushroom:5 pea:5", beetroot_poriyal: "dry tomato beetroot:9 coconutbit:5", gajar_matar: "dry makhni carrot:7 pea:6", sarson_saag: "bowl palak butter:1 methi:3",
  avial: "bowl coconut carrot:3 drumstick:3 bean:3 curryleaf:2", raw_banana_fry: "dry missi rawbanana:7 curryleaf:3", kathal_sabzi: "dry brown jackfruit:7 coriander:2",
  mixed_veg: "dry makhni carrot:3 pea:4 gobi:3 bean:3 potato:2", undhiyu_light: "dry palak brinjal:3 potato:3 rawbanana:2 bean:3", veg_kurma: "bowl coconut carrot:3 pea:4 potato:3 coriander:2",
  khichdi: "mound khichdi carrot:3 pea:4 coriander:2", masala_khichdi: "mound khichdi potato:2 pea:4 gobi:2 chilli:1", bajra_khichdi: "mound bajrakhichdi carrot:4 coriander:3",
  dalia_khichdi: "mound upma carrot:4 pea:5 bean:3", veg_pulao: "mound pulao carrot:4 pea:6 bean:3 gobi:2", veg_biryani: "mound biryani potato:2 carrot:3 cashew:3 mint:4",
  soya_pulao: "mound pulao soya:6 pea:5", chana_pulao: "mound pulao chickpea:8 coriander:3", paneer_pulao: "mound pulao paneer:6 pea:6", egg_biryani: "mound biryani egghalf:2 mint:4 onion:2",
  chicken_biryani: "mound biryani chicken:4 mint:4 onion:3", egg_fried_rice: "mound rice yolk:5 carrot:4 bean:4", bisi_bele: "mound masoor carrot:4 pea:4 cashew:2 bean:2",
  pongal: "mound moong cashew:4 cumin:5 curryleaf:2", tamarind_rice: "mound tamarindrice peanut:6 curryleaf:3 chilli:1", tomato_rice: "mound tomatorice pea:5 curryleaf:3 onion:2",
  rajma_rice_bowl: "mound rice + bowl tomato rajmabean:8 coriander:2", chole_rice_bowl: "mound rice + bowl brown chickpea:8 coriander:2", sambar_rice: "mound masoor carrot:3 drumstick:3 onion:3 curryleaf:2",
  pav_bhaji: "square bread 2 butter:1 + bowl bhaji butter:1 onion:2 coriander:2", paratha_dal_thali: "round missi 2 cumin:4 + cup curd", gobi_paratha: "round roti 2 coriander:4 gobi:2 + cup curd",
  aloo_paratha: "round roti 2 coriander:3 potato:2 + cup curd", paneer_paratha: "round roti 2 coriander:4 paneer:2", methi_thepla: "round missi 3 methi:6 + cup curd",
  chicken_roll: "roll roti chicken:3 onion:3 capsicum:2", egg_roll: "roll roti yolk:3 onion:3 cucumber:2", paneer_roll: "roll roti paneer:3 capsicum:3 onion:2",
  kala_chana_salad_bowl: "dry sprouts chana:8 cucumber:3 tomatobit:4 onion:2",
  curd_side: "bowl curd", cucumber_raita: "bowl curd cucumber:4 cumin:3 coriander:1", boondi_free_raita: "bowl curd beetroot:5 seed:3", kachumber: "dry sprouts cucumber:4 tomatobit:5 onion:3 coriander:2",
  carrot_salad: "dry sprouts carrot:7 cucumber:4 lemon:1", sprout_salad: "dry sprouts pea:5 tomatobit:4 cucumber:3 coriander:2", chaas: "glass chaas mint:2 cumin:3", rasam: "cup rasam coriander:2 seed:3",
  coconut_chutney: "cup chutney seed:4 curryleaf:1 chilli:1",
  poha_d: "mound poha peanut:5 pea:5 onion:3 coriander:3", poha_jain: "mound poha pea:6 carrot:4 peanut:4", upma: "mound upma carrot:4 pea:4 curryleaf:3 seed:3", oats_upma: "mound oats carrot:4 pea:4 curryleaf:3",
  semiya_upma: "mound semiya carrot:4 pea:5 curryleaf:2", idli_sambar: "ball idli 3 + bowl masoor carrot:2 drumstick:1 coriander:2", dosa_chutney: "fold dosa 2 + cup chutney seed:3 curryleaf:1",
  masala_dosa: "fold dosa 1 potato:4 + cup chutney seed:3 + cup masoor carrot:2", moong_chilla: "round chilla 2 coriander:5 onion:2", besan_chilla: "round chilla 2 tomatobit:3 onion:3 coriander:3",
  ragi_dosa: "fold ragi 2", adai: "round missi 2 onion:3 curryleaf:3", pesarattu: "round greendosa 2 onion:4 cumin:4", uttapam: "round idli 2 onion:4 tomatobit:4 capsicum:3",
  suji_chilla: "round upma 2 carrot:4 capsicum:4", oats_milk: "bowl oats banana:4 almond:3", dalia_milk: "bowl oats raisin:6", ragi_malt: "glass ragimalt", ragi_porridge_vegan: "bowl ragimalt banana:4 peanut:4",
  bread_omelette: "round chilla 1 onion:3 tomatobit:3 coriander:3 + square bread 2", boiled_egg_toast: "square bread 2 butter:1 + cup curd egghalf:2", peanut_toast: "square bread 2 banana:4 peanut:4",
  veg_sandwich: "wedge bread cucumber:3 carrot:3 capsicum:2", paneer_sandwich: "wedge bread paneer:3 tomatobit:3 capsicum:2", sabudana_khichdi: "mound sabudana peanut:6 potato:3 greenchilli:2 cumin:4",
  kuttu_chilla: "round kuttu 2 greenchilli:2 cumin:4", thalipeeth: "round missi 2 onion:4 coriander:4",
  puffed_rice_bhel: "dry pulao makhanabit:7 tomatobit:3 onion:3 peanut:3 coriander:2", roasted_chana: "dry brown chana:14", roasted_makhana: "dry makhana makhanabit:9 seed:3", roasted_peanuts: "dry brown peanut:14",
  boiled_chana_chaat: "dry brown chana:8 onion:3 tomatobit:4 coriander:3", corn_chaat: "dry toor corn:14 onion:2 chilli:1 coriander:2", sweet_potato_chaat: "dry makhni pumpkin:8 coriander:3 lemon:1",
  fruit_banana: "fruit banana", fruit_apple: "fruit apple + cup brown almond:6", fruit_guava: "fruit guava", fruit_papaya: "dry makhni papaya:9", fruit_orange: "fruit orange", fruit_chaat: "dry curd apple:3 banana:3 papaya:3 pomegranate:6",
  banana_shake: "glass shake banana:2", lassi: "glass curd", fruit_curd: "bowl curd pomegranate:9 sesame:3", milk_glass: "glass milk", masala_chai: "glass chai + cup brown chana:9", dates_nuts: "dry brown dates:4 walnut:4",
  til_chikki: "square chikki 1 sesame:7 peanut:4", paneer_cubes: "dry curd paneer:9 seed:5", boiled_eggs: "dry curd egghalf:4 seed:4", dhokla: "square dhokla 4 seed:5 curryleaf:3 coriander:2",
  handvo_light: "square handvo 1 sesame:7 seed:3", veg_soup: "bowl soup carrot:4 cabbage:4 seed:3 coriander:2", soya_snack: "dry brown soya:9 coriander:2", tofu_snack: "dry curd tofu:9 seed:5",
};

export type Part = { kind: string; food: string; n: number; bits: [string, number][] };
/** Plain shapes for dishes added to the catalogue later. */
const BY_ROLE: Record<string, string> = { staple: "round roti 2", main: "bowl toor coriander:3", veg: "dry palak potato:4 pea:4", side: "cup curd", onepot: "mound pulao pea:5 carrot:4", breakfast: "mound upma pea:4 carrot:3", snack: "dry brown peanut:12" };

export const known = (id: string) => id in A;
export const allDishes = () => Object.keys(A);
export function parts(id: string, role = "main"): Part[] {
  return (A[id] ?? BY_ROLE[role] ?? BY_ROLE.main).split(" + ").map((s) => {
    const [kind, food, ...rest] = s.split(" ");
    const n = rest[0] && !rest[0].includes(":") ? Number(rest.shift()) : 1;
    return { kind, food, n, bits: rest.map((b) => b.split(":")).map(([a, c]) => [a, Number(c)]) };
  });
}

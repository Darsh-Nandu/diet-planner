"""Get the photo model ready: download it once (614 MB, Apache-2.0) and save what each ingredient looks like in words.

    uv run python -m ml.build_photo_model

Run it again after changing PHRASES. Leave out anything a photo cannot tell, such as white powders and flours.
"""
import hashlib
from collections import defaultdict
from pathlib import Path

import httpx
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from app.catalogue import Catalogue
from app.vision import HEAD, MODEL, WORDS

SOURCE = "https://huggingface.co/Xenova/owlv2-base-patch16-ensemble/resolve/3e255bc9/"
FILES = {"onnx/model.onnx": "a58f0efe148481660a0b1e4843b59cf7af52c8d2965afb6abc98a252c63552d2", "tokenizer.json": "bbce3185c27ac4daf41ea2dfc864785bdcd1a42815e7646324af20edd671a578"}
RAW = Path("data/vision/owlv2")
# Two ingredients with the same phrase look the same in a photo, so the person picks.
PHRASES = {
    "rice": ["white rice grains", "uncooked rice"], "poha": ["flattened rice flakes"], "puffed_rice": ["puffed rice"],
    "vermicelli": ["vermicelli noodles"], "bread_wheat": ["loaf of bread", "sliced bread"], "pav": ["bread buns"], "oats": ["rolled oats"],
    "sabudana": ["tapioca pearls"], "toor_dal": ["yellow split lentils"], "moong_dal": ["yellow split lentils"],
    "chana_dal": ["yellow split lentils"], "moong_whole": ["green mung beans"], "urad_dal": ["white split lentils"],
    "masoor_dal": ["red lentils", "orange lentils"], "chickpeas": ["chickpeas"], "kala_chana": ["brown chickpeas"], "rajma": ["red kidney beans"],
    "lobia": ["black-eyed peas"], "soya_chunks": ["soya chunks"], "tofu": ["tofu"], "peanuts": ["peanuts"], "cashew": ["cashew nuts"],
    "almond": ["almonds"], "walnut": ["walnuts"], "sesame": ["sesame seeds"], "flaxseed": ["flax seeds"], "makhana": ["fox nuts"],
    "coconut_fresh": ["coconut"], "raisins": ["raisins"], "dates": ["dates fruit"], "milk": ["milk", "glass of milk", "milk packet", "milk carton"],
    "curd": ["yogurt"], "paneer": ["paneer", "cheese", "white cheese cubes", "cubes of paneer cheese"], "ghee": ["jar of ghee"], "butter": ["stick of butter"],
    "oil": ["bottle of cooking oil"], "egg": ["egg", "eggs"], "chicken": ["raw chicken"], "mutton": ["raw mutton"], "fish": ["raw fish"],
    "prawns": ["prawns"], "potato": ["potato", "potatoes"], "onion": ["onion", "red onion"], "tomato": ["tomato", "tomatoes"], "spinach": ["spinach"],
    "methi_leaves": ["fenugreek leaves"], "cauliflower": ["cauliflower"], "cabbage": ["cabbage", "green cabbage", "red cabbage"],
    "okra": ["okra", "okra pods"], "brinjal": ["eggplant", "purple eggplant", "small round eggplants"], "carrot": ["carrot", "carrots"],
    "beans": ["green beans"], "capsicum": ["bell pepper", "green bell pepper", "red bell pepper"], "peas": ["green peas", "pea pods"],
    "lauki": ["bottle gourd", "long light green gourd", "calabash gourd"], "karela": ["bitter gourd", "bumpy bitter melon"],
    "tori": ["ridge gourd", "ridged luffa gourd"], "pumpkin": ["pumpkin"], "radish": ["white radish", "pink radish", "long red radishes", "daikon"],
    "cucumber": ["cucumber"], "mushroom": ["mushroom", "white button mushrooms"], "beetroot": ["beetroot", "beets"], "sweet_potato": ["sweet potato"],
    "drumstick": ["moringa pods"], "corn": ["corn cob"], "raw_banana": ["green plantain", "bunch of green bananas"], "raw_jackfruit": ["jackfruit"],
    "sprouts": ["bean sprouts"], "lettuce": ["lettuce"], "ginger": ["ginger root", "ginger"], "garlic": ["garlic", "garlic bulb"],
    "green_chilli": ["green chili pepper", "green chilies"], "coriander_leaves": ["cilantro", "coriander leaves"], "mint": ["mint leaves"],
    "curry_leaves": ["curry leaves"], "lemon": ["lemon", "lime"], "tamarind": ["tamarind"], "banana": ["yellow banana", "bananas"],
    "apple": ["apple", "apples"], "papaya": ["papaya"], "guava": ["guava"], "orange": ["orange fruit", "oranges"], "mango": ["mango"],
    "pomegranate": ["pomegranate"], "jaggery": ["jaggery block"], "honey": ["jar of honey"], "cumin": ["cumin seeds"],
    "mustard_seed": ["black mustard seeds"], "turmeric": ["turmeric powder", "yellow spice powder"], "chilli_powder": ["red chili powder"],
    "coriander_powder": ["brown spice powder"], "garam_masala": ["brown spice powder"], "fenugreek_seed": ["fenugreek seeds"],
    "pepper": ["black peppercorns"], "tea_leaves": ["dry tea leaves"],
}
# Other things seen in kitchens. Without these, the model would call a plate or an avocado an ingredient.
OTHER = [
    "person", "hand", "bowl", "plate", "knife", "steel container", "plastic container", "plastic bag", "glass jar", "bottle", "bottle of cola",
    "bottle of ketchup", "shelf", "refrigerator", "cloth", "spoon", "basket", "avocado", "broccoli", "snake gourd", "plum", "pear",
    "strawberry", "grapes", "watermelon", "turnip", "zucchini", "cinnamon sticks", "cardamom pods", "bay leaf", "dried red chili", "leaves",
    "motorcycle", "box", "drawing", "text", "stone", "peach", "star anise", "salad", "flowers", "wooden board", "soup", "cake", "cookies",
    "chocolate", "sausage", "jam jar"]


def fetch(name: str, sha: str) -> Path:
    p = RAW / ("full.onnx" if name.endswith("model.onnx") else name)
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        part = p.with_suffix(".part")
        with httpx.stream("GET", SOURCE + name, follow_redirects=True, timeout=60) as r, part.open("wb") as f:
            r.raise_for_status()
            for b in r.iter_bytes(1 << 20):
                f.write(b)
        part.rename(p)
    with p.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != sha:
            raise SystemExit(f"{p} is not the file we tested. Delete it and run this again.")
    return p


def _len(n: int) -> bytes:
    out = b""
    while n > 127:
        out, n = out + bytes([n & 127 | 128]), n >> 7
    return out + bytes([n])


def _field(tag: int, b: bytes) -> bytes:
    return _len(tag << 3 | 2) + _len(len(b)) + b


def prepare(raw: Path):
    # Ask the model for its picture features too, so the words are read once here and not for every photo.
    # In this file format, extra outputs can simply be added at the end.
    MODEL.write_bytes(raw.read_bytes() + _field(7, b"".join(_field(12, _field(1, n.encode())) for n in (*HEAD, HEAD[0].replace("Div_", "Div_1_")))))
    raw.unlink()


def main():
    tok = fetch("tokenizer.json", FILES["tokenizer.json"])
    if not MODEL.exists():
        prepare(fetch("onnx/model.onnx", FILES["onnx/model.onnx"]))
    if bad := set(PHRASES) - set(Catalogue().ingredients):
        raise SystemExit(f"Not in the catalogue: {sorted(bad)}")
    means = defaultdict(list)
    for k, v in PHRASES.items():
        for w in v:
            means[w].append(k)
    words = [*sorted(means), *OTHER]
    t = Tokenizer.from_file(str(tok))
    t.enable_padding(length=16, pad_id=0)
    t.enable_truncation(16)
    e = t.encode_batch([f"a photo of {w}" for w in words])
    s = ort.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])
    v = s.run([HEAD[0].replace("Div_", "Div_1_")], {"input_ids": np.array([x.ids for x in e], np.int64), "attention_mask": np.array([x.attention_mask for x in e], np.int64),
                                                     "pixel_values": np.zeros((1, 3, 960, 960), np.float32)})[0].reshape(len(words), -1)
    np.savez(WORDS, vectors=v.astype(np.float32), keys=np.array(["|".join(means.get(w, [])) for w in words]))
    print("saved", len(means), "phrases for", len(PHRASES), "ingredients and", len(OTHER), "other things")


if __name__ == "__main__":
    main()

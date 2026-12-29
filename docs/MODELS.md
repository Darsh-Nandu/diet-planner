# Models: what was tested, what ships, and what is weak

Numbers are in `data/models/*.json`. Brackets are 95% bootstrap intervals over people.

## Nutrition targets: formula, not a trained model
On 6,497 lab measurements, random forest, XGBoost and SVR did not beat linear regression
([study](https://strathprints.strath.ac.uk/91881/)). Ours reproduces the six ICMR-NIN adult energy values to within 1%.

Weight-log correction, on **simulated** people only: average error fell from about 12% to about 6-10% after 28-84 days.
Real people may do worse. It is ignored before 28 days and capped at 25%.

## Taste: pre-training was tried and rejected
Data: Food.com ratings, 10,000 recipes, trained on 3,681 people, tested on 705 later joiners. An earlier split left only
28 test people, so it was replaced before drawing conclusions.
AUC is the chance that a recipe the person later liked ranks above a random one (0.5 = guessing).

| After 5 ratings | AUC | NDCG@20 |
|---|---|---|
| Neutral start (**ships**) | 0.558 | 0.004 |
| Text similarity only | 0.563 | 0.003 |
| Pre-trained on Food.com | 0.606 | 0.006 |
| ...without its "average taste" part | 0.560 | 0.004 |
| Item similarity between users (item-kNN) | 0.649 | 0.025 |
| EASE | 0.604 | 0.032 |
| Popularity, no personalisation | 0.770 | 0.044 |

- The pre-trained model's gain is almost all average Western taste: only 95 of the 10,000 recipes are Indian. Without that
  part the gain is 0.002. With an unclear licence as well, it does not ship.
- Personal taste adds a small, real gain over popularity: +0.010 AUC [0.005, 0.014], but no clear gain in NDCG.
- **Nothing here predicts dislikes** (about 0.5). The app relies on users saying what they dislike.
- Item-kNN and EASE can only score recipes that people have rated, so they need this app's own data first.
- The app learns popularity from its own users once there are 200 ratings overall and 20 people per dish.

The shipped model has never been tested on real users of this app, or on Indian users.

## Pre-trained model used
`bge-small-en-v1.5` (MIT) describes dishes by their text. If its file is missing, the model falls back to dish tags.

## Chat
65 messages in English and Hinglish, written by the developer, who also wrote the rules, so expect lower accuracy in real use.
Rules: 60 right, 0 wrong edits, 5 not understood. Local `qwen3.5:4b` on 9 messages: 5 right, 1 wrong edit, 5-14 s each. Off by default.
Messages the rules get right alone were also joined in pairs. With a separator (comma, "and", full stop, ...) both requests were always found. With only a space, about 2 in 3 pairs were, and the rest came back as not used.

## Photos of the kitchen
OWLv2 base (Google, Apache-2.0) finds 95 of the 118 ingredients by their description. It runs on this computer.
Tested on 22 photos from Wikimedia Commons with 73 things in them, labelled by the developer:

| Shown as | Right | Wrong |
|---|---|---|
| Sure (ticked for the person) | 46 | 7 |
| Maybe (not ticked) | 13 | 22 |

- **Expect worse in real use.** The words and limits were chosen on these same photos, most are market stalls, and none shows a full Indian fridge or shelf.
- Good at vegetables and fruit in plain sight. Weak at spices, dals, okra and gourds. It cannot see into tins, and 23 flours, powders and similar things are never guessed.
- Look-alikes, such as yellow dals, are always "maybe", so the person picks.
- Tried and dropped: a second model (SigLIP2) to check each find, which made results worse; the four times smaller version of OWLv2, which was clearly weaker on three photos; and zooming into four parts, which took five times as long for a few more finds.
- One photo takes about 10 seconds here and up to 2.6 GB of memory for a moment, 1.1 GB afterwards.
- **The online way**, for servers too small for this: `qwen/qwen3.8-27b` on Groq. On the same photos it was sure and right 57 times, sure and wrong 8 times (mostly peas and garlic), and right once as "maybe". About 1 second and 100 MB. The wording was adjusted on some of these photos, so expect worse in real use. Results: `data/models/photo_online_metrics.json`.
- Tried and dropped for the online way: giving it our whole ingredient list, which made it recite foods that were not there, and asking where things are, which made it invent places.
- Score your own photos with `uv run python -m ml.eval_photo FOLDER` (see the top of that file). Results: `data/models/photo_metrics.json`.

## Nutrition and cost data
- Ingredient nutrients: USDA SR Legacy (public domain). Some Indian foods use the closest record, such as ragi = generic millet.
- Paneer uses typical label values. Cooking losses are not subtracted, so vitamins read high.
- Prices are **estimates written for this project**, not from a price feed, with ranges of 20-40%.

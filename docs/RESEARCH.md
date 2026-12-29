# Research findings (28 December 2026)

Nine research and checking passes covered about 180 claims. None was refuted outright, about 33 were corrected and 5 could not be verified.

## Existing apps
- [Eat This Much](https://help.eatthismuch.com/help/how-do-i-track-what-ive-eaten-or-lock-meals-in-place) is the closest: it locks meals and
  regenerates the rest. When it misses targets, [users must loosen limits themselves](https://help.eatthismuch.com/help/the-generator-isnt-hitting-my-target-macros-whats-going-on).
- [Healthify](https://techcrunch.com/2025/12/02/healthify-upgrades-its-ai-assistant-ria-with-real-time-conversation-capabilities) leads in India, with 45M+ registered users and Hinglish chat.
- MyFitnessPal's planner [did not list India at launch](https://www.prnewswire.com/news-releases/myfitnesspal-announces-acquisition-of-intent-revolutionizing-personalized-meal-planning-for-members-302374108.html).
- Gap: we found no app that combines rupee budgets, locking, visible taste learning and clear conflict explanations. Based on public pages; no app was installed.

## Methods
- Simple recommenders often beat neural ones ([Dacrema et al.](https://arxiv.org/abs/1907.06902)).
- Hard nutrition limits failed in 51.9% of cases in [one study](https://arxiv.org/pdf/2605.13849), so most of ours are goals, not limits.
- Chatbot diet plans averaged [695 kcal below a dietitian's](https://public-pages-files-2025.frontiersin.org/journals/nutrition/articles/10.3389/fnut.2026.1765598/pdf), so no language model does nutrition here.
- OR-Tools 9.15 can [blame the wrong requirement](https://github.com/google/or-tools/issues/5141), so conflicts are checked by re-solving.

## Data and licences
| Source | Verdict |
|---|---|
| [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/) | Used. Public domain |
| [IFCT 2017](https://nin.res.in/ebooks/IFCT2017.pdf) | Best Indian data, but needs NIN's written permission for a product |
| [INDB](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-) | No data licence, and mostly built on NIN tables |
| Archana's Kitchen recipe sets | Marked open by uploaders, but [the site reserves its rights](https://www.archanaskitchen.com/article/terms-and-conditions) |
| [Food.com ratings](https://www.kaggle.com/datasets/shuyangli94/food-com-recipes-and-user-interactions) | Unclear rights. Used for offline tests only; nothing from it ships |
| [Government retail prices](https://fcainfoweb.nic.in/) | Reuse needs permission by email |
| Indian users' dish ratings | None found |

## Safety
- Energy, protein and micronutrients: [ICMR-NIN 2020](https://www.nin.res.in/rdabook/brief_note.pdf). Sugar, fat, salt and fibre: [WHO](https://www.who.int/news-room/fact-sheets/detail/healthy-diet).
- Deficit at most 500 kcal/day; floor is the higher of resting energy and 1,200 (women) or 1,500 kcal (men), based on [AHA/ACC/TOS](https://omfellowship.org/wp-content/uploads/2018/12/2013-AHA-ACC-TOS-Guideline-for-the-Management.pdf).
- Coeliac disease: the treatment is [a lifelong gluten-free diet](https://www.nice.org.uk/guidance/ng20/chapter/Context) (NICE NG20, read only as a search result; no Indian guideline found yet). We leave out everything that lists gluten, including oats, may contain it, or uses a ready spice mix.
- Our own cautious choices: adults only; no weight loss below BMI 23; kidney disease, liver disease, cancer, weight-loss surgery, warfarin and MAOIs get no plan at all.
- India's [DPDP Rules](https://www.dpdpa.com/pdf/official/dpdp-rules-2025-gazette-hindi-english.pdf): main duties start about 13 May 2027.

Not opened by us: Dietary Guidelines for Indians 2024 and NICE NG246. Check both before launch.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png"><img alt="Thali. Indian home cooking, planned to your budget." src="docs/images/banner-light.png" width="100%"></picture>

<div align="center">

<br>

<a href="https://github.com/Darsh-Nandu/diet-planner/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/Darsh-Nandu/diet-planner/actions/workflows/ci.yml/badge.svg?branch=main"></a>
<img alt="Python 3.12" src="https://img.shields.io/badge/Python_3.12-3776AB?style=flat-square&logo=python&logoColor=white">
<a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/License_MIT-b81453?style=flat-square"></a>

<img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white">
<img alt="OR-Tools" src="https://img.shields.io/badge/OR--Tools-4285F4?style=flat-square&logo=google&logoColor=white">
<img alt="NumPy" src="https://img.shields.io/badge/NumPy-013243?style=flat-square&logo=numpy&logoColor=white">
<img alt="ONNX Runtime" src="https://img.shields.io/badge/ONNX_Runtime-005CED?style=flat-square&logo=onnx&logoColor=white">
<img alt="SQLite" src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white">
<img alt="React" src="https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
<img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white">

### [Try it live: 152-70-79-92.sslip.io](https://152-70-79-92.sslip.io)

**[Quick start](#quick-start)** &nbsp;|&nbsp; **[How it works](#how-it-works)** &nbsp;|&nbsp; **[Architecture](#architecture)** &nbsp;|&nbsp; **[Limits](#before-any-public-launch)** &nbsp;|&nbsp; **[Reference](#reference)**

</div>

## Overview

Thali plans 1 to 28 days of Indian home meals. You say what you eat, what is in your kitchen and what you can
spend. It picks the dishes and portions, writes one shopping list, and tells you each day what to cook next.

A meal plan only helps if you can afford it and are able to eat it. So Thali treats a plan as a **maths problem with
rules**: allergies, diet, calories, protein, time and money all go into a solver. When your wishes cannot all fit, it
**names what clashes and the smallest change that fixes it**, instead of handing you a bad plan.

No language model decides what you eat. The solver, the nutrition targets and the safety rules are plain code that can
be read and tested. The chat can use a language model to understand you, but only to read: plain code checks and applies
what it understood. You can try the live copy, or run all of it on your own computer.

> [!IMPORTANT]
> This is a student project, not medical advice. The 178 dishes were drafted by AI and **no cook or dietitian has
> checked them**. Prices are estimates. Always read food labels if you have an allergy.

### Features

| Feature | What it means |
|:--|:--|
| **Budget in rupees** | Set an amount for one person for one day. Costs are shown as a range, and you can enter your own prices. |
| **Clear clashes** | If a plan is impossible, you are told why and what would make it work, such as "raise the budget to about Rs 36". |
| **Your kitchen first** | Food you have is used and left off the list. Eating a meal takes its ingredients out of your kitchen. |
| **Kitchen from a photo** | Take a picture of a shelf or basket. A model on your computer, or a free online AI if you allow it, suggests what it sees, and you confirm. |
| **Indian food rules** | Vegan, vegetarian, with egg or non-vegetarian. No onion or garlic, no roots, no chilli. |
| **Soaking on time** | Rajma, idli and other dishes that need hours of soaking or fermenting are planned only if you can still start. |
| **Learns your taste** | Likes, swaps and cooked dishes shape the next plan. You can see what it learned, and delete it. |
| **Changes by message** | Type "no brinjal and budget 90". You see the exact changes and confirm them first. |
| **Careful with health** | It refuses to plan when it should not, and never shames: no streaks, no red warnings. |
| **Phone and laptop** | Light and night looks, full keyboard use. Every dish and ingredient is pixel art drawn in code. |

## Five steps, one at a time

<table>
<tr>
<td width="42%" valign="top"><h3>1. Say what is at home</h3><p>Tap what you have, or add it from a photo. It stays off your shopping list, and the planner tries to use it.</p></td>
<td width="58%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/step-1-kitchen-dark.png"><img alt="The kitchen page, with paneer, tomato, spinach and lemon at home" src="docs/images/step-1-kitchen-light.png" width="480"></picture></td>
</tr>
<tr>
<td width="42%" valign="top"><h3>2. Pick days and a budget</h3><p>From 1 to 28 days. The budget can be a wish or a hard limit. With a hard limit, even the high cost estimate has to fit.</p></td>
<td width="58%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/step-2-budget-dark.png"><img alt="Seven days at 120 rupees a day for one person" src="docs/images/step-2-budget-light.png" width="480"></picture></td>
</tr>
<tr>
<td width="42%" valign="top"><h3>3. Check your meals</h3><p>Press a plate to swap a dish, lock a meal you like, or type a request. Only what you asked for changes.</p></td>
<td width="58%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/step-3-meals-dark.png"><img alt="A week of meals on a handloom cloth, with a cost range for each day" src="docs/images/step-3-meals-light.png" width="480"></picture></td>
</tr>
<tr>
<td width="42%" valign="top"><h3>4. Shop from one list</h3><p>Everything for your household, without what you already have. Tick things off, copy the list, or enter the price you paid.</p></td>
<td width="58%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/step-4-shopping-dark.png"><img alt="A shopping list with amounts and estimated prices" src="docs/images/step-4-shopping-light.png" width="480"></picture></td>
</tr>
<tr>
<td width="42%" valign="top"><h3>5. Cook day by day</h3><p>Today shows the next meal, which dish to start with, and what to soak for later. Each dish has its recipe.</p></td>
<td width="58%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/step-5-cook-dark.png"><img alt="Dinner today: dal palak, roti, lauki sabzi and tomato rasam" src="docs/images/step-5-cook-light.png" width="480"></picture></td>
</tr>
</table>

### On a phone

<table>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-meals-dark.png"><img alt="Checking meals on a phone" src="docs/images/phone-meals-light.png" width="250"></picture></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-today-dark.png"><img alt="The next meal on a phone" src="docs/images/phone-today-light.png" width="250"></picture></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-dish-dark.png"><img alt="A dish page on a phone" src="docs/images/phone-dish-light.png" width="250"></picture></td>
</tr>
</table>

## Quick start

You need [uv](https://docs.astral.sh/uv/getting-started/installation/), which brings the right Python with it, and
[Node.js](https://nodejs.org) 22.12 or newer.

**1. Get the code and install it.**

```bash
git clone https://github.com/Darsh-Nandu/diet-planner && cd diet-planner && uv sync && npm --prefix web ci
```

**2. Build the page.**

```bash
npm --prefix web run build
```

**3. Start it,** then open http://localhost:8000 and make an account. The account exists only on your computer.

```bash
uv run uvicorn web.serve:site --port 8000
```

### Just looking around?

This starts the app with made-up people and ready plans, in a separate test database:

```bash
npm --prefix web run demo
```

Open http://localhost:5190/?as=everyday for a normal week. Other people to try: `month`, `hidden` (numbers hidden),
`allergy`, `stopped` (no plan allowed) and `empty` (first visit).

### Adding food from a photo

This is optional, and without it the photo button is hidden. There are two ways. The first keeps photos on your computer and downloads 614 MB once:

```bash
uv run python -m ml.build_photo_model
```

It takes about 10 seconds and up to 2.6 GB of memory for a moment. Photos are never saved.

The second suits small servers. Set `PHOTO_MODEL` to a model that reads pictures, and photos go to that service, but only after each person says
yes. The place and time hidden in a photo are removed first. The live copy works this way, with Groq's free 100 photos a day for everyone.

## How it works

```mermaid
flowchart LR
    profile[Your profile] --> safety{Safety rules}
    safety -- "not suitable" --> stop[Says why,<br>makes no plan]
    safety -- fine --> targets[Nutrition<br>targets]
    targets --> solver[Solver]
    kitchen[Kitchen, prices,<br>budget, time] --> solver
    taste[What you like] --> solver
    solver -- "no plan exists" --> clash[Names the clash<br>and a fix]
    solver --> check{Checked again<br>without the solver}
    check -- passes --> plan[Your meals]
    check -- fails --> backup[Backup planner] --> check
```

### 1. Safety comes first

Fixed rules decide if a plan is allowed at all. Nothing else in the app can overrule them.

| Situation | What happens |
|:--|:--|
| Under 18, very low weight, kidney or liver disease, cancer, warfarin | No plan. The app says who to ask instead. |
| Another condition, regular medicine, pregnancy | Needs a doctor's approval, which runs out after 6 months |
| Wants to lose weight, but BMI is under 23 | The plan keeps the weight steady |
| Reaches the goal weight | Weight loss stops, using the newest weight logged |
| Has had an eating disorder | Needs a doctor's approval. No weight loss, and calories and weights are hidden everywhere |
| A health question was skipped | Treated as unknown, never as "no" |

### 2. Nutrition targets

Calories come from published equations with the ICMR-NIN correction for Indian adults, shown with a range. After 28 days
of weight entries, a Kalman filter slowly moves the estimate towards what your own weight shows, by at most 25%.
A trained model was considered, but in published work on 6,497 lab measurements such models did not beat simple formulas.

### 3. The planner

Each week is a [CP-SAT](https://developers.google.com/optimization/cp/cp_solver) problem. The solver gets 6 seconds a week.

| Must hold | Aimed for |
|:--|:--|
| Diet, allergies and foods you left out | Dishes you like, from regions you like |
| Calories within a band, a minimum of protein | The exact calorie and protein goal |
| Cooking time, and time left to soak | Fibre, calcium and iron up; salt and saturated fat down |
| Meals you locked or have eaten | Using what is at home |
| The budget, if you made it a hard limit | The budget, if it is a wish, and a lower cost |

Every plan is then **worked out again from scratch** by separate code that does not trust the solver. If the solver fails or
is wrong, a simple backup planner takes over and has to pass the same check. If that fails too, your old plan stays.

### 4. When nothing fits

The app removes one requirement at a time and solves again, to find a small set that really clashes. This is a real
answer to a strict budget of Rs 25 a day:

```json
{
  "message": "We could not fit your daily budget with your nutrition needs.",
  "requirements": ["budget"],
  "suggestions": [{ "change": "budget_per_day", "value": 36, "text": "Raise the budget to about Rs 36 per person per day." }],
  "proven": true
}
```

`proven` is false when time ran out, and the message then says it is a best guess.

### 5. Learning your taste

A small Bayesian model starts neutral and learns from your own likes, dislikes, swaps and cooked dishes. It describes dishes
with text features from `bge-small-en-v1.5` and readable tags, so it can say things like "You liked 3 of 3 North
Indian dishes you rated".

Pre-training on Food.com ratings was built, tested and **left out**. Its gain came almost only from average Western
taste. [docs/MODELS.md](docs/MODELS.md) has the numbers.

### 6. A chat that remembers what you tell it

"Ask" is on every page. You can write in English, Hindi or a mix.

| You type | What happens |
|:--|:--|
| btw I'm allergic to peanuts | Saved to your allergies at once. Planned meals with peanuts are blocked, and one button replaces them |
| I hate karela, and I have 2 kg atta | Both are saved, with one Undo |
| no brinjal this week and budget 90 | Both changes are shown. Your meals change only after you say yes |
| change my height to 190 | Saved, with an Undo |
| I'm not allergic to milk any more | Asks you to confirm before it is removed |
| what can I cook with paneer? | Real dishes from the list that fit your profile |

A language model turns the message into actions from a fixed list. Then plain code takes over:

- A fact is saved only if the words the model points to are really in your messages.
- It can change every answer in your profile. Changes save at once with an Undo, but **taking a protection away**, such as an allergy
  or a health condition, is shown first and saved only after a yes.
- Foods it does not know are named, not guessed. It never says that a food is safe.
- Messages about self-harm or starving are answered by the app and never sent out.
- If the model is off, slow or out of free messages, simple patterns answer. They still save a plainly stated allergy.

It knows common requests in English and Hinglish, not free conversation.

### 7. Reading a kitchen photo

[OWLv2](https://huggingface.co/google/owlv2-base-patch16-ensemble) looks for 95 of the 118 ingredients by their
description. Clear finds are ticked for you, doubtful ones are offered as "maybe".

| On 22 test photos with 73 things | Right | Wrong |
|:--|:--|:--|
| Sure | 46 | 7 |
| Maybe | 13 | 22 |

The online way (Qwen 3.8 on Groq) found 58 of the 73 with 8 wrong, in about a second each. It does not mark where things are in the photo.

Expect worse in real use: both were set up on these same photos, and most show market stalls, not Indian kitchens.
It is good at fruit and vegetables in plain sight and weak at dals and spices.

## Architecture

```mermaid
flowchart LR
    page[Web page<br>React] -- JSON --> api[main.py<br>FastAPI]
    api --> service[service.py<br>plans and edits]
    service --> safety[safety.py<br>targets.py]
    service --> planner[planner.py<br>OR-Tools]
    service --> taste[taste.py]
    api --> assistant[assistant.py<br>smart chat]
    assistant --> service
    assistant --> chat[chat.py<br>patterns]
    planner --> catalogue[catalogue.py<br>dishes, nutrition, prices]
    service --> store[store.py<br>AES-GCM] --> db[(SQLite)]
    api --> vision[vision.py<br>ONNX Runtime]
```

| Part | Built with | What it does |
|:--|:--|:--|
| Planner | OR-Tools CP-SAT | Picks dishes and portions, explains clashes |
| Dishes | Text and CSV files | 178 dishes, 118 ingredients, checked when the app starts |
| Taste | NumPy | Learns one person's taste and says how sure it is |
| Photos | OWLv2, ONNX Runtime, or an online model | Suggests ingredients, on your computer or with your yes online |
| Server | FastAPI, Pydantic | Checks every value before it reaches the planner |
| Storage | SQLAlchemy, SQLite | Encrypted, versioned, with undo |
| Web page | React, TypeScript, Vite | No UI library. All pictures are painted by code. |

### Design decisions

- **Unknown is never zero.** A missing nutrient is shown as not known and a missing price as unpriced. A dish
  without a full price is never used to meet a strict budget.
- **Unknown allergens count as unsafe.** A ready spice mix can hide anything, so its dishes are left out for anyone with an allergy.
- **Bad data stays out.** A dish with impossible energy, an unknown ingredient or a wrong "no chilli" label is dropped at the
  start and logged. The app refuses to run on fewer than 50 dishes.
- **The past does not change.** Eaten meals stay as history. New rules apply only to what is still to be cooked.
- **A dish can fit the person.** Without roots, ginger is left out. Without chilli, mild dishes are cooked without it. Recipe, cost
  and shopping list all follow.
- **Two devices, one plan.** Every plan has a version, so an old tab cannot overwrite newer changes.

[docs/BEHAVIOUR.md](docs/BEHAVIOUR.md) lists what happens in 29 awkward cases, and [docs/RESEARCH.md](docs/RESEARCH.md) the
sources behind the rules.

### Privacy and security

- **Encryption:** profile, plans, kitchen, prices and weights are encrypted with AES-256-GCM before they reach the database.
  Dish ratings are stored without encryption, under a random user id. Emails are stored only as a keyed hash.
- **Your data is yours:** export it or delete the account from the settings page.
- **What leaves your computer:** if you run it yourself, nothing, unless you connect a chat model. Then the app asks each person
  first. After a yes, it sends their chat messages with the planned meals, kitchen list, diet and unwanted foods, but never the
  email or the health answers saved in the profile. Health details typed into the chat are part of the message.
- **Logs** never hold health data, and errors never repeat the value you typed.

### Project layout

```
app/
  safety.py       who may get a plan, and when weight loss stops
  targets.py      calories, protein and the weight log
  planner.py      the solver, the second check, clashes, the backup planner
  catalogue.py    dishes, nutrition, allergens and costs
  taste.py        what one person likes
  assistant.py    the smart chat: what it may save, propose and say
  chat.py         the simple chat, by patterns
  vision.py       ingredients in a photo
  service.py      plans, edits, kitchen and shopping list
  store.py        encryption, accounts, undo, export, deletion
  main.py         the HTTP API
data/seed/        dishes, ingredients and nutrients
data/models/      small model files and test results
ml/               builds the models and measures them
web/              the web page (see web/README.md)
tests/            tests for the server
docs/             models, research and behaviour
```

## Before any public launch

The live copy is a small test server with no backups. These things are missing before
strangers should rely on it:

- A cook and a dietitian must check the 178 dishes, and someone must review the allergen labels.
- A dietitian or doctor must review `app/safety.py`.
- The price estimates in `data/seed/ingredients.csv` need a real, permitted source.
- Photo reading needs a test on many real Indian kitchens.
- There is no way back in after a forgotten password.
- ICMR-NIN has to allow its tables in a product, and someone must check India's DPDP rules and the line to medical devices.
- With more than one server process, sign-in limits have to move to a shared proxy. Behind any proxy, start uvicorn with
  `--proxy-headers`, or all visitors share one limit.

## Reference

### Settings

All are optional on your own computer. Set them in the environment.

| Name | Default | What it is |
|:--|:--|:--|
| `DIET_ENV` | `dev` | `production` refuses to start without `DIET_KEY` |
| `DIET_KEY` | Made for you in `data/dev.key` | 32-byte base64 key for the encryption. **Lose it and the data is gone.** |
| `DATABASE_URL` | `sqlite:///data/diet.db` | Where data is kept. PostgreSQL is untested. |
| `SOLVER_SECONDS` | `6` | Time for each planned week |
| `SOLVER_WORKERS` | `6` | Threads for the solver |
| `CHAT_API_KEY` | Off | Turns the smart chat on. A free key from [Groq](https://console.groq.com/keys) works |
| `CHAT_API_URL`, `CHAT_MODEL` | Groq, `openai/gpt-oss-120b` | Several models, with commas between them, are tried in that order. Any service with an OpenAI-style API, also Ollama on your own computer or a [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) gateway. The live copy uses a gateway limited to Groq and Cloudflare |
| `PHOTO_MODEL` | Off | Reads kitchen photos online with this model, such as `qwen/qwen3.8-27b` on Groq. It uses the chat's address and key unless `PHOTO_API_URL` and `PHOTO_API_KEY` are set |
| `PHOTO_PROVIDER` | `Groq` | The company named when people are asked about photos. A new name means asking again |
| `CHAT_PROVIDER` | `Groq` | The company names people see when they are asked. A new name means everyone is asked again |

<details>
<summary><b>HTTP API</b></summary>
<br>

Run `uv run uvicorn app.main:app --port 8000` for interactive docs at http://localhost:8000/docs. Behind the built page, the
same API is under `/api` and its docs are hidden.

| Request | What it does |
|:--|:--|
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Accounts |
| `GET /profile`, `PUT /profile` | Body, health, diet, allergies, taste and household |
| `GET /targets` | Nutrition targets and what the safety rules decided |
| `GET /pantry`, `PUT /pantry`, `POST /pantry/photo` | What is at home, and guesses from a photo |
| `GET /pantry/photo`, `PUT /pantry/photo` | Who reads photos, and whether this person allowed it |
| `PUT /prices` | Your own prices |
| `POST /plans`, `GET /plans`, `GET /plans/{id}` | Make, list and read plans |
| `POST /plans/{id}/edits` | Swap, lock, mark as eaten, change settings, undo |
| `GET /plans/{id}/swaps` | Other dishes that fit |
| `POST /chat`, `/chat/confirm`, `/chat/undo` | Save what a message says, say yes to a proposed removal, or take it back |
| `GET /chat/smart`, `PUT /chat/smart` | Whether messages may go to the language model |
| `GET /plans/{id}/shopping-list` | One list for the household |
| `GET /ingredients`, `GET /dishes/{id}`, `GET /recommendations` | Food |
| `POST /feedback`, `GET /taste`, `DELETE /taste` | Ratings, what was learned, forget it |
| `POST /weights`, `GET /progress` | Weight log |
| `GET /me/export`, `DELETE /me` | Your data |
| `GET /health`, `GET /ready` | State of the server and its models |

</details>

<details>
<summary><b>Change the dishes or prices</b></summary>
<br>

A dish is one line in `data/seed/dishes.txt`:

```
rajma_masala|Rajma masala|main|north|1 bowl|20|50|1|rajma:50,oil:6,garam_masala:0.7,@B|Soak overnight, ...|soak:8
```

The fields are id, name, roles, region, serving, hands-on minutes, total minutes, spice from 0 to 3, grams for each
ingredient, method, and soaking or fermenting hours. `@B` stands for the onion and tomato base. Nutrition, allergens, diet and cost
are worked out from the ingredients. Rebuild the taste features afterwards:

```bash
uv run python -m ml.build_dish_model
```

To update prices from a file, with checks for wrong units and sudden jumps:

```bash
uv run python -m app.prices prices.csv
```

</details>

<details>
<summary><b>Common problems</b></summary>
<br>

| What you see | What to do |
|:--|:--|
| There is no built page yet | Run `npm --prefix web run build` |
| "We could not fit ..." | Change what the message names. Any one of the listed changes is enough if it says so. |
| No photo button | Run `uv run python -m ml.build_photo_model`, or set `PHOTO_MODEL`, then restart |
| Data locked | The key does not match the database. Put the old `data/dev.key` or `DIET_KEY` back. |
| Port 8000 is in use | Add `--port 8001` in place of `--port 8000` |

</details>

## Development

| To | Run |
|:--|:--|
| Test the server | `./run_tests.sh` |
| Check types and test the page | `npm --prefix web run check` |
| Work on the page with test data | `npm --prefix web run demo` |
| Work on the page with your own server | `npm --prefix web run dev` |

There are 285 server tests and 33 page tests. They cover the safety rules, allergens, planning under many limits, clashes, chat
messages (also with a language model that misbehaves), encryption, undo and plans for randomly made people, each checked rule by rule. The page tests fail if
a dish or ingredient has no drawing. GitHub runs them on every push, except the one that
needs the downloaded photo model.

## Data and credits

- **Nutrition:** [USDA FoodData Central](https://fdc.nal.usda.gov/), SR Legacy, public domain. Some Indian foods use the closest record.
- **Targets:** [ICMR-NIN 2020](https://www.nin.res.in/rdabook/brief_note.pdf) and [WHO](https://www.who.int/news-room/fact-sheets/detail/healthy-diet).
- **Models:** `bge-small-en-v1.5` (MIT) and OWLv2 (Apache-2.0).
- **Dishes and prices:** written for this project with AI help. Not yet checked by a cook.

## License

[MIT](LICENSE)

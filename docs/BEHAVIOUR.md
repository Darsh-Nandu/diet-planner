# What happens when things go wrong

Every row is something the app has to get right without help. Most have a test in `tests/`.

| Problem | What the app does |
|---|---|
| Wrong units, impossible or missing profile values | Rejects with the field name; never echoes the value |
| Safety question not answered | Treated as unknown: no weight loss, or no plan |
| Bad dish or ingredient row | Row is quarantined; app refuses to start if under 50 dishes survive |
| Missing nutrient | Shown as unknown, never zero |
| Missing price | Listed as unpriced; the dish cannot be used in a strict budget |
| Bad price feed (wrong units, 3x jumps, mostly broken, empty) | Rejected; previous prices stay |
| Allergen unknown, such as shop-bought spice mixes | Treated as unsafe for anyone with an allergy |
| Coeliac disease, but gluten not ticked as an allergy | Gluten is left out anyway, by the same rule as an allergy |
| New allergy after a plan was made | Old dishes are blocked on view, even in locked meals |
| A meal is marked as eaten | What it used, for the whole household, comes out of the pantry, never below zero. Things without an amount stay. Undo puts it back |
| Food is added to the pantry through chat | Undo takes it out again, unless the user changed that amount since |
| Someone tells the chat about an allergy | It is saved at once, with an undo. An allergy to a food outside our list is saved as "leave out", and an unknown food is named and not guessed |
| Someone asks the chat to remove an allergy, condition or medicine, or gives an age or weight that lifts a stop | Shown first, and saved only after a yes. The yes no longer counts if those answers changed in between |
| The chat adds a new condition or medicine | An earlier doctor's approval no longer counts, because it was not about this |
| Height, weight or goal can't be right together | Those numbers are refused with a reason. The rest of the message, such as an allergy, is still saved |
| The chat model claims something the person never wrote | Not saved |
| Something was changed after the chat saved it | Undo is refused, so newer changes are never lost |
| Someone tells the chat about a condition that stops plans | It is saved, the reply says why plans stop, and undo is offered |
| The newest weight, logged or in the profile, reaches the goal or the healthy range | Weight loss stops. Targets, new plans and edits all use the newest weight, and an older weight-loss plan says it no longer suits |
| No root vegetables | Ginger, and a little carrot among other vegetables, are left out of dishes, their cost and the shopping list. Dishes built on a root, onion or garlic are never planned |
| No chilli heat | Mild dishes are cooked without their chilli, in the recipe, cost and shopping list. Medium and hot dishes, and mild ones with a ready spice mix, are never planned |
| A dish is marked spice 0 but lists chilli or a ready spice mix | It is left out when the app starts, and logged |
| A dish needs soaking or fermenting | It is planned only when there is time to start. The plan gives the latest hour to begin, never at night (field 11 in `dishes.txt`) |
| Calorie needs change, or a new allergy, after some meals were eaten | Eaten and past meals stay as history; the new rules apply to everything still to cook |
| Requirements clash | Names the cause, the smallest fix found, and whether it is proven |
| Solver slow, crashed or wrong | Backup planner, same final check; otherwise the old plan is kept |
| Taste model file missing or out of date | Works from dish tags only; `/ready` shows it |
| Chat model down, out of free messages, or returns nonsense | Ignored; pattern rules and direct edits still work, and a plainly stated allergy is still saved |
| Double click, two devices, retries | One plan is made; stale edits get "reload" |
| Photo is damaged, too large, or not a photo | Clear message, nothing saved |
| Photos are read online and the person has not said yes | Nothing is sent. The app asks first, and Settings can turn it off again |
| The online photo reader is out of free photos | "Please try again in a minute", with a button that sends the same photo again. Failed tries don't count for the person's 15 a day |
| Photo model missing or busy | The button is hidden, or "try again in a minute". Tapping things in still works |
| One visitor tries many passwords or makes many accounts | After 60 tries in 15 minutes, or 20 new accounts in an hour, they have to wait. One email also allows only 10 tries |
| A request is far too large, or hides its size | Refused before anything reads it all |
| Forgotten password | It can't be replaced, and the sign-up page says so. The person needs a new account with another email address |
| Wrong encryption key | Stops with "data locked" instead of planning from partial data |
| Unexpected error | Generic message, nothing saved, no health data in logs |

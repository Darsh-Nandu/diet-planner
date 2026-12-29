# Web page for the diet planner

A front page, sign-up, eight setup pages, 12 screens and a Help page. "Thali" is a stand-in name.

## Run it

`npm install` once, then:

- `npm run demo` starts a test backend on port 8010, a test database in `.demo/` and the page on http://localhost:5190. All accounts are made up. `data/diet.db` is not touched. Open a made-up account by its address: `/?as=everyday`, `month`, `hidden`, `allergy`, `stopped` or `empty`, and `/?as=empty&clash` for a budget that is too small. The page itself shows nothing about this, and a real build ignores it.
- `npm run demo -- --fresh` wipes the test data and makes it again. Use it when you have swapped or replaced things and want every state back.
- `npm run dev` starts only the page, for your real backend. It sends `/api` to http://127.0.0.1:8000. Set `API` to change that. Sign up on the first page.
- `npm run check` runs the type check and the tests. `npm run build` makes the files for release in `dist/`.

## Where things are

- `src/App.tsx` is the shell: top bar, phone tab bar and which page shows. Pages use the address after `#`, such as `#/shopping`.
- `src/pages/` has one file for each page. `src/ui/` has the parts they share, and the calendar for laptop (`Week.tsx`) and phone (`Phone.tsx`).
- `src/session.ts` signs in and out. `src/plan.ts` talks to the backend and holds the plan. `src/api.ts` has the types.
- `src/art/` draws everything in code. `dishes.ts` has one line for each dish and `goods.ts` one drawing for each ingredient. A dish without a line gets a plain drawing for its kind. The tests fail if a dish or ingredient has no drawing.
- `art.html` shows the drawings on one page: http://localhost:5190/art.html?set=all for dishes, `?set=goods` for ingredients.

## For a release

`npm run build`, then `uv run uvicorn web.serve:site --port 8000` from the project folder. `serve.py` puts `dist/` and the backend on one address, with the backend under `/api`. It adds the security headers, lets browsers keep the files in `assets/`, and hides the API docs. Set `DIET_ENV=production` and `DIET_KEY` as the main README says, and put HTTPS in front of it.

Look at the built page too, not only the dev server: the build rewrites the styles.

For password resets, also set the mail settings and `SITE_URL` from the main README. In `npm run demo` the emails land as files in `.demo/outbox/`.

Still missing for the public: a mail service, a real name and domain, and everything under "Before any public launch" in the main README.

## The way through

Every plan goes through five steps: Kitchen (`#/start`), Days and budget (`#/plan`), Check meals (`#/meals`), Shop (`#/shopping`) and Cook (`#/`, the Today page). `src/path.ts` decides which step you are on, `src/ui/Path.tsx` draws the row of steps and the bar with the one button that takes you on. Today is home and always shows the next thing to do.

`src/ui/Snap.tsx` adds things from a photo, on Kitchen and on step 1. It makes the photo smaller first, which also drops the place and time stored in it. The button only shows when the server has the photo model.

How far you are with a plan is kept in the browser, not on the server. On another device, a plan that has begun opens at Cook, and a new one at Check meals. Until the first plan is made the tabs are hidden, so only the next step is on offer.

`src/pages/Welcome.tsx` has the front page and the sign-up form. `src/ui/Practice.tsx` is the practice table (also on Help) and `src/ui/Questions.tsx` the common questions.

`src/prices.ts` holds the price rules. People type rupees for a pack (`src/ui/Paid.tsx`), and rupees a kilo is what gets saved. Prices can be set on the shopping list, in the Kitchen panel and for every item on `#/prices`.

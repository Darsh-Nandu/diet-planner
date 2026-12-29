// Starts the real backend on a separate test database, fills it with made-up accounts, then starts the page.
//   npm run demo            keep the test data from last time
//   npm run demo -- --fresh start again with new test data
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url)), root = fileURLToPath(new URL("../..", import.meta.url)), dir = web + ".demo/", file = dir + "accounts.json";
const API_PORT = process.env.API_PORT ?? "8010", API = `http://127.0.0.1:${API_PORT}`;
const up = () => fetch(API + "/health").then((r) => r.ok, () => false);
if (await up()) { console.error(`Something is already running on port ${API_PORT}. Stop it, or set API_PORT.`); process.exit(1); }
if (process.argv.includes("--fresh")) for (const f of ["accounts.json", "demo.db", "demo.db-wal", "demo.db-shm", "dev.key"]) rmSync(dir + f, { force: true });
mkdirSync(dir, { recursive: true });

const py = root + ".venv/bin/python";
// Optional, for the smart chat: .demo/chat.env with CHAT_API_URL, CHAT_API_KEY and so on. PHOTO_MODEL there lets the same service read photos. CHAT_TUNNEL is a command that opens the way there.
const chat = !existsSync(dir + "chat.env") ? {} : Object.fromEntries(readFileSync(dir + "chat.env", "utf8").split("\n").filter((l) => /^(CHAT|PHOTO)_\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^(["'])(.*)\1$/, "$2")]));
const tunnel = chat.CHAT_TUNNEL && spawn("sh", ["-c", "exec " + chat.CHAT_TUNNEL], { stdio: "ignore" });
const back = spawn(existsSync(py) ? py : "uv", [...(existsSync(py) ? [] : ["run", "python"]), "-m", "uvicorn", "app.main:app", "--port", API_PORT, "--log-level", "warning"], {
  cwd: root, stdio: "inherit", env: { ...process.env, ...chat, DATABASE_URL: `sqlite:///${dir}demo.db`, DIET_KEY_FILE: dir + "dev.key", PLANS_PER_10_MIN: "400" },
});
const stop = () => { back.kill(); if (tunnel) tunnel.kill(); process.exit(); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
back.on("exit", (c) => { console.error("The backend stopped."); process.exit(c ?? 1); });
for (let i = 0; i < 120 && !(await up()); i++) await new Promise((r) => setTimeout(r, 250));

const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, body: body && JSON.stringify(body), headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) } });
  return { ok: r.ok, data: await r.json().catch(() => null) };
};
const person = { age: 24, sex: "female", height_cm: 160, weight_kg: 56, activity: "light", goal: "maintain", pregnant: "no", breastfeeding: "no", eating_disorder_history: "no", conditions_answered: true, allergies_answered: true, diet: "vegetarian", max_spice: 2, household: 2 };
const week = { days: 7, budget_per_day: 120 };
const now = new Date(), day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const ago = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Made-up kitchen, prices, weights and ratings, so that the pages for them have something to show.
const kitchen = { pantry: { rice: 2500, atta: 3000, toor_dal: 400, salt: null, turmeric: null, oil: 700, onion: 900 }, prices: { tomato: 32, paneer: 380 } };
const weighed = Array.from({ length: 15 }, (_, i) => ({ day: ago(35 - Math.round(i * 2.5)), weight_kg: Math.round((71.6 - i * 0.12 + [0.3, -0.2, 0.1, -0.4, 0.2][i % 5]) * 10) / 10 }));
const rated = { like: ["paneer_bhurji", "palak_paneer", "matar_paneer", "dal_tadka", "rajma_masala", "chicken_curry", "egg_curry"], dislike: ["karela_sabzi", "lauki_sabzi", "tori_sabzi", "bajra_khichdi"], favourite: ["dal_makhani"] };
const WHO = {
  everyday: { label: "A normal week", profile: person, plan: week, more: kitchen },
  month: { label: "28 days, with a weight log", profile: { ...person, sex: "male", age: 31, height_cm: 168, weight_kg: 71.5, goal: "lose", goal_weight_kg: 66, rate_kg_week: 0.25, diet: "nonveg", household: 4 }, plan: { days: 28, budget_per_day: 150 }, more: { weights: weighed, rated } },
  hidden: { label: "Numbers hidden", profile: { ...person, eating_disorder_history: "yes", doctor: { confirmed: true, approved_on: day } }, plan: week },
  allergy: { label: "New allergy", profile: person, plan: { ...week, days: 3 }, after: { ...person, allergies: ["milk"] } },
  stopped: { label: "No plan allowed", profile: { ...person, conditions: ["kidney_disease"] } },
  empty: { label: "First visit", profile: person },
};
const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
if (Object.keys(WHO).some((k) => !all[k])) console.log("Making the test accounts and their plans. This takes about 30 seconds the first time.");
await Promise.all(Object.entries(WHO).map(async ([k, w]) => {
  if (all[k]) {
    const r = await call("POST", "/auth/login", { email: all[k].email, password: all[k].password });
    if (r.ok) return void (all[k] = { ...all[k], label: w.label, token: r.data.token });
  }
  const email = `${k}-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(18).toString("base64url");
  const { data } = await call("POST", "/auth/register", { email, password, consent_health_data: true, over_18: true });
  await call("PUT", "/profile", w.profile, data.token);
  if (w.plan) {
    for (let i = 0; i < 6; i++) { const r = await call("POST", "/plans", w.plan, data.token); if (r.ok) break; await new Promise((f) => setTimeout(f, 1500)); }
  }
  if (w.after) await call("PUT", "/profile", w.after, data.token);
  if (w.more?.pantry) { await call("PUT", "/pantry", w.more.pantry, data.token); await call("PUT", "/prices", w.more.prices, data.token); }
  for (const x of w.more?.weights ?? []) await call("POST", "/weights", x, data.token);
  for (const [kind, ids] of Object.entries(w.more?.rated ?? {})) for (const dish_id of ids) { const r = await call("POST", "/feedback", { dish_id, kind }, data.token); if (!r.ok) console.warn(`No dish called ${dish_id}`); }
  all[k] = { email, password, label: w.label, token: data.token };
}));
const order = Object.fromEntries(Object.keys(WHO).map((k) => [k, all[k]]));
writeFileSync(file, JSON.stringify(order, null, 1), { mode: 0o600 });

const page = spawn(process.execPath, [web + "node_modules/vite/bin/vite.js"], { cwd: web, stdio: "inherit", env: { ...process.env, API } });
page.on("exit", stop);

import { useMemo, useState } from "react";
import { call, ingredients, type DishFull, type Profile } from "../api";
import { Icon } from "../art/Icon";
import { about, allergens, amount, cap, inr, list, portion, splitName } from "../format";
import { useHome } from "../home";
import { useRoute } from "../route";
import { Good, Stepper, Waiting } from "../ui/bits";
import { Plate } from "../ui/Plate";
import { Rate } from "../ui/Rate";
import { useMedia } from "../ui/useMedia";
import { useData } from "../useData";

const SPICE = ["No chilli heat", "Mild", "Medium", "Hot"], DIETS: Record<string, string> = { vegan: "Vegan", vegetarian: "Vegetarian", eggetarian: "With egg", nonveg: "Non-vegetarian" };
const FACTS: [string, string, string, number][] = [["kcal", "Energy", "kcal", 10], ["protein_g", "Protein", "g", 1], ["carb_g", "Carbohydrate", "g", 1], ["fat_g", "Fat", "g", 1], ["fibre_g", "Fibre", "g", 1], ["sodium_mg", "Sodium", "mg", 10], ["calcium_mg", "Calcium", "mg", 10], ["iron_mg", "Iron", "mg", 0.5]];

/** Each dish starts clean, so a dish that fails to load never shows the one before it. */
export function DishPage() { return <OneDish key={useRoute().id} />; }
function OneDish() {
  const { id, q } = useRoute(), { state } = useHome(), wide = useMedia("(min-width: 1080px)");
  const { data, fail, again } = useData(() => Promise.all([call<DishFull>("GET", `/dishes/${encodeURIComponent(id)}`), ingredients(), call<Profile>("GET", "/profile")]), [id]);
  const each = Math.min(4, Math.max(0.25, Number(q.get("servings")) || 1)), [people, setPeople] = useState<number | null>(null);
  const items = useMemo(() => [{ dish: id, name: "", role: "main", servings: each }], [id, each]);
  if (!data) return <Waiting fail={fail} again={again} what="this dish" />;
  const [d, all, me] = data, n = people ?? me.household, key = (name: string) => all.find((i) => i.name === name)?.key ?? "";
  const coeliac = me.conditions.includes("coeliac"), out = (a: string) => me.allergies.includes(a) || (coeliac && a === "gluten");
  const told = (found: string[]) => { const ticked = found.filter((a) => me.allergies.includes(a)); return `You told us about ${list([...(ticked.length ? [`an allergy to ${allergens(ticked)}`] : []), ...(coeliac && found.includes("gluten") ? ["coeliac disease"] : [])])}.`; };
  const mine = d.allergens.filter(out), maybe = d.may_contain.filter(out), blocked = state.plan?.days.some((x) => x.meals.some((m) => m.items.some((i) => i.dish === id && i.blocked)));
  const stop = blocked || mine.length > 0 || maybe.length > 0;
  return (
    <article className="dishpage">
      <div className="cloth dish-plate"><div>
        <Plate items={items} size={92} px={wide ? 4 : 3} />
        <Rate dish={d.id} name={d.name} />
      </div></div>
      <div className="dish-text">
        <button type="button" className="btn dish-back" onClick={() => (history.length > 1 ? history.back() : (location.hash = "#/"))}><Icon name="left" /> Back</button>
        <h1>{d.name}</h1>
        <p className="lead">{[d.region === "all" ? "All over India" : `${cap(d.region)} Indian`, DIETS[d.diet] ?? cap(d.diet), SPICE[d.spice]].join(". ")}.</p>
        {stop && <div className="dish-warn" role="alert"><p className="stop"><Icon name="stop" /> Do not cook</p><p>{mine.length ? `${told(mine)} This dish contains ${allergens(mine)}.` : maybe.length ? `${told(maybe)} This dish may contain ${allergens(maybe)}.` : "This dish no longer fits your diet or allergies."}</p></div>}
        <p className="draft"><b>Drafted by AI, not yet checked by a cook or dietitian.</b> Use your own judgement on cooking times, and make sure meat, fish and eggs are cooked through.</p>
        <dl className={d.ahead ? "facts four" : "facts"}>{d.ahead && <div><dt>First</dt><dd>{d.ahead.kind === "ferment" ? "Ferment overnight" : `Soak ${d.ahead.hours} ${d.ahead.hours === 1 ? "hour" : "hours"}`}</dd></div>}<div><dt>{d.ahead ? "Then cook for" : "Start to finish"}</dt><dd>{d.minutes} min</dd></div><div><dt>Hands-on</dt><dd>{d.active_minutes} min</dd></div><div><dt>One portion</dt><dd>{portion(d.serving, 1)}</dd></div></dl>

        <section>
          <header className="with-step"><h2>Ingredients</h2><Stepper label="People" value={n} set={setPeople} min={1} max={12} say={n === 1 ? "For 1 person" : `For ${n} people`} /></header>
          <p className="hint">{cap(portion(d.serving, each))} for each person. Weights are for the part you eat, before cooking.</p>
          <ul className="recipe">{d.ingredients.map((i) => { const k = key(i.name), [a, b] = splitName(i.name); return <li key={i.name}>{k && <Good id={k} px={1} />}<span>{a}{b && <small> {b}</small>}</span><b>{amount(i.grams * each * n, k)}</b></li>; })}</ul>
        </section>
        <section><h2>How to cook it</h2><p className="method">{inr(d.method) || "The steps are not known."}</p>{d.notes.map((t) => <p key={t} className="hint">{inr(t)}</p>)}</section>
        <section>
          <h2>Allergens</h2>
          <p>{d.allergens.length ? <>Contains <b>{allergens(d.allergens)}</b>.</> : "Our ingredient list shows none of the allergens we track. That is not a promise, so check labels if you have an allergy."}</p>
          {d.may_contain.length > 0 && <p>May contain <b>{allergens(d.may_contain)}</b>.</p>}
          {d.mixes_need_label_check && <p><b>Check the label.</b> This dish uses a ready spice mix, and mixes can contain things we don't know about.{(me.allergies.length > 0 || coeliac) && " Because of what you told us, we leave it out of your plans."}</p>}
        </section>
        {d.nutrition && <section>
          <h2>Nutrition in one portion</h2>
          <dl className="nutri">{FACTS.map(([k, name, unit, step]) => <div key={k}><dt>{name}</dt><dd>{about(d.nutrition![k], unit, step)}</dd></div>)}</dl>
          <p className="hint">Estimates from ingredient tables, so real food will differ. {list(FACTS.filter(([k]) => d.nutrition![k] == null).map(([, name]) => name.toLowerCase())) && "Not known means one of the ingredients has no figure."}</p>
        </section>}
      </div>
    </article>
  );
}

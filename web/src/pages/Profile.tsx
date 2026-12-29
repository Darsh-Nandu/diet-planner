import { useEffect, useRef, useState } from "react";
import { call, type Fail, type Item, type Notice, type Profile, type Safety, type YesNo } from "../api";
import { Icon } from "../art/Icon";
import { cap, dayMonthLong, feet, inr, list, today } from "../format";
import { useHome } from "../home";
import { clearBlocked, clearUnwanted } from "../plan";
import { go } from "../route";
import { Choice, Good, Head, Num, Slide, Stepper, Tick, Waiting } from "../ui/bits";
import { Glide } from "../ui/Meal";
import { Pick } from "../ui/Pick";
import { Plate } from "../ui/Plate";
import { useData } from "../useData";

type Draft = { [K in keyof Profile]: Profile[K] | null };
const BLANK: Draft = {
  age: null, sex: null, height_cm: null, weight_kg: null, activity: null, goal: null, goal_weight_kg: null, rate_kg_week: null, pregnant: null, breastfeeding: null, eating_disorder_history: null,
  conditions_answered: false, conditions: [], medicines: [], doctor: { confirmed: false, approved_on: null, covers_weight_loss: false }, allergies_answered: false, allergies: [], unlisted_allergies: [], diet: null,
  no_onion_garlic: false, no_root_vegetables: false, max_spice: 2, regions: [], dislikes: [], household: 2,
};
const CONDITIONS: Record<string, string> = { diabetes: "Diabetes", hypertension: "High blood pressure", heart_disease: "Heart disease", thyroid: "Thyroid problem", pcos: "PCOS", high_cholesterol: "High cholesterol", fatty_liver: "Fatty liver", gout: "Gout", coeliac: "Coeliac disease", kidney_disease: "Kidney disease", liver_disease: "Liver disease", cancer: "Cancer treatment", post_bariatric: "Weight-loss surgery", other: "Something else" };
const MEDICINES: Record<string, string> = { insulin_or_sulfonylurea: "Insulin or a sulfonylurea", sglt2_inhibitor: "An SGLT2 inhibitor (names ending in gliflozin)", metformin: "Metformin", levothyroxine: "Levothyroxine (thyroid)", warfarin: "Warfarin", maoi: "An MAOI", other: "Another regular medicine" };
const ALLERGIES: Record<string, [string, string]> = { milk: ["Milk", "milk"], egg: ["Egg", "egg"], wheat: ["Wheat", "atta"], gluten: ["Gluten", "bread_wheat"], peanut: ["Peanut", "peanuts"], tree_nut: ["Tree nuts", "cashew"], soy: ["Soy", "soya_chunks"], fish: ["Fish", "fish"], crustacean: ["Prawn and crab", "prawns"], sesame: ["Sesame (til)", "sesame"], mustard: ["Mustard", "mustard_seed"], chickpea: ["Chickpea", "chickpeas"], legume: ["Dals and beans", "rajma"], buckwheat: ["Buckwheat (kuttu)", "kuttu"], coconut: ["Coconut", "coconut_fresh"], sulphite: ["Sulphites", "raisins"] };
const ACTIVITY = { sedentary: ["Mostly sitting", "Desk work or study, little walking"], light: ["On my feet a little", "Housework, some walking most days"], moderate: ["Active", "Walking, cycling or exercise most days"], heavy: ["Very active", "Physical work or hard training"] };
const GOAL = { maintain: "Stay at about this weight", lose: "Lose some weight", gain: "Gain some weight" };
const DIET = { vegetarian: ["Vegetarian", "Milk and curd, no egg"], eggetarian: ["Eggetarian", "Vegetarian plus eggs"], nonveg: ["Non-vegetarian", "Also chicken, mutton and fish"], vegan: ["Vegan", "Nothing from animals"] };
const SPICE = ["No chilli heat", "Mild", "Medium", "Hot is fine"], REGIONS = { north: "North", south: "South", east: "East", west: "West" } as const;
const NEVER = ["kidney_disease", "liver_disease", "cancer", "post_bariatric"], NEVER_MED = ["warfarin", "maoi"];
const YN: { v: YesNo; name: string }[] = [{ v: "no", name: "No" }, { v: "yes", name: "Yes" }, { v: "unknown", name: "Prefer not to say" }];
const flip = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

const hidden = (d: Draft) => d.eating_disorder_history === "yes";
const needsDoctor = (d: Draft) => d.conditions!.length > 0 || d.medicines!.length > 0 || (d.sex === "female" && (d.pregnant === "yes" || d.breastfeeding === "yes")) || hidden(d);
const cannot = (d: Draft) => [...d.conditions!.filter((c) => NEVER.includes(c)).map((c) => CONDITIONS[c].toLowerCase()), ...d.medicines!.filter((m) => NEVER_MED.includes(m)).map((m) => (m === "maoi" ? "an MAOI medicine" : m))];
const noLoss = (d: Draft) => (hidden(d) ? "With a history of an eating disorder" : d.sex === "female" && d.pregnant === "yes" ? "During pregnancy" : d.sex === "female" && d.breastfeeding === "yes" ? "While breastfeeding" : null);
/** The planner leaves gluten out for coeliac disease by itself, ticked or not. */
const coeliac = (d: Draft) => d.conditions!.includes("coeliac");
const between = (n: number | null, a: number, b: number, unit: string) => (n === null || (n >= a && n <= b) ? null : `Please pick from ${a} to ${b} ${unit}.`);

type Part = { d: Draft; set: (p: Partial<Draft>) => void; saved: boolean };
type Step = { id: string; name: string; title: string; lead: string; fields: string[]; form: (p: Part) => React.ReactNode; missing: (d: Draft) => string | null; say: (d: Draft) => string };
const Many = ({ label, options, on, set }: { label: string; options: Record<string, string>; on: string[]; set: (k: string) => void }) => <fieldset className="ticks-grid"><legend className="sr">{label}</legend>{Object.entries(options).map(([k, name]) => <Tick key={k} on={on.includes(k)} set={() => set(k)}>{name}</Tick>)}</fieldset>;

const STEPS: Step[] = [
  {
    id: "about", name: "About you", title: "First, a little about you", lead: "We use this to work out how much food you need.", fields: ["age", "sex", "height_cm", "weight_kg"],
    form: ({ d, set, saved }) => <>
      <Num label="Age" unit="years" value={d.age} set={(age) => set({ age })} wrong={d.age !== null && d.age < 18 && d.age > 9 ? "This planner is for adults aged 18 and over." : between(d.age, 10, 110, "years")} />
      <Choice label="Sex" value={d.sex} set={(sex) => set({ sex })} options={[{ v: "female", name: "Female" }, { v: "male", name: "Male" }]} />
      <Num label="Height" unit="cm" decimals value={d.height_cm} set={(height_cm) => set({ height_cm })} wrong={d.height_cm !== null && d.height_cm > 99 ? between(d.height_cm, 100, 230, "cm") : null} hint={d.height_cm && d.height_cm >= 100 ? `That is ${feet(d.height_cm)}.` : "5 feet is 152 cm."} />
      {/* A saved weight is never shown again to someone whose numbers are hidden. */}
      <Num label="Weight" unit="kg" decimals value={hidden(d) && saved ? null : d.weight_kg} set={(n) => set({ weight_kg: n ?? (hidden(d) && saved ? d.weight_kg : null) })} placeholder={hidden(d) && saved ? "saved" : undefined} hint={hidden(d) && saved ? "Your weight is saved. Leave this empty to keep it." : undefined} wrong={d.weight_kg !== null && d.weight_kg > 9 ? between(d.weight_kg, 25, 300, "kg") : null} />
    </>,
    missing: (d) => (d.age === null || !d.sex || d.height_cm === null || d.weight_kg === null ? "Please fill in all four." : d.age < 18 ? "This planner is for adults aged 18 and over." : between(d.age, 18, 110, "years") ?? between(d.height_cm, 100, 230, "cm") ?? between(d.weight_kg, 25, 300, "kg")),
    say: (d) => [`${d.age} years`, d.sex!, `${d.height_cm} cm`, !hidden(d) && `${d.weight_kg} kg`].filter(Boolean).join(", "),
  },
  {
    id: "active", name: "Activity", title: "How active is a normal day?", lead: "Think of most days, not your best one.", fields: ["activity"],
    form: ({ d, set }) => <Choice wide label="Activity" value={d.activity} set={(activity) => set({ activity })} options={Object.entries(ACTIVITY).map(([v, [name, note]]) => ({ v: v as Profile["activity"], name, note }))} />,
    missing: (d) => (d.activity ? null : "Please pick the closest one."), say: (d) => ACTIVITY[d.activity!][0],
  },
  {
    id: "health", name: "Health", title: "Anything we should know about your health?", lead: "Some conditions need a doctor's word before you follow any food plan. We ask so that the plan stops where it should.", fields: ["conditions", "conditions_answered", "medicines", "pregnant", "breastfeeding", "eating_disorder_history", "doctor"],
    form: ({ d, set }) => {
      const none = d.conditions_answered && !d.conditions!.length && !d.medicines!.length, no = cannot(d);
      const tick = (c: string) => set({ conditions: flip(d.conditions!, c), conditions_answered: true });
      return <>
        <h2>Conditions and regular medicines</h2>
        <Tick on={Boolean(none)} set={(b) => set({ conditions_answered: b, conditions: [], medicines: [] })}><b>None of these</b></Tick>
        <Many label="Conditions" options={CONDITIONS} on={d.conditions!} set={tick} />
        <Many label="Medicines" options={MEDICINES} on={d.medicines!} set={(m) => set({ medicines: flip(d.medicines!, m), conditions_answered: true })} />
        <Glide open={coeliac(d)}><p className="say">We will leave out dishes that list gluten, may contain it, or use a ready spice mix. We go by ingredient lists only, so please still check labels.</p></Glide>
        <Glide open={no.length > 0}><p className="say">With {list(no)}, food limits must be set by your own doctor or dietitian, so this app does not make a plan. You can stop here.</p></Glide>
        {d.sex === "female" && <><Choice label="Are you pregnant?" value={d.pregnant} set={(pregnant) => set({ pregnant })} options={YN} /><Choice label="Are you breastfeeding?" value={d.breastfeeding} set={(breastfeeding) => set({ breastfeeding })} options={YN} /></>}
        <Choice label="Have you ever had an eating disorder?" value={d.eating_disorder_history} set={(eating_disorder_history) => set({ eating_disorder_history })} options={YN} />
        <Glide open={hidden(d)}><p className="say">Thank you for telling us. We will not show calories, weights or nutrition charts anywhere. If food or weight worries you, Tele-MANAS on 14416 offers free mental health support in India.</p></Glide>
        <Glide open={needsDoctor(d) && !no.length}><Doctor d={d} set={set} /></Glide>
      </>;
    },
    missing: (d) => (!d.conditions_answered ? "Please tick what applies, or None of these." : d.sex === "female" && (!d.pregnant || !d.breastfeeding) ? "Please answer the questions about pregnancy and breastfeeding." : !d.eating_disorder_history ? "Please answer the last question. You can choose not to say." : null),
    say: (d) => [d.conditions!.length || d.medicines!.length ? cap(list([...d.conditions!.map((c) => CONDITIONS[c].toLowerCase()), ...d.medicines!.map((m) => MEDICINES[m].replace(/ \(.*/, "").toLowerCase())])) : "No conditions or medicines", d.sex === "female" && d.pregnant === "yes" && "pregnant", d.sex === "female" && d.breastfeeding === "yes" && "breastfeeding", hidden(d) && "numbers are hidden", needsDoctor(d) && (d.doctor!.confirmed && d.doctor!.approved_on ? `doctor's yes on ${dayMonthLong(d.doctor!.approved_on)}` : "no doctor's yes yet")].filter(Boolean).join(", "),
  },
  {
    id: "goal", name: "Goal", title: "What would you like?", lead: "You can change this whenever you want.", fields: ["goal", "goal_weight_kg", "rate_kg_week"],
    form: ({ d, set }) => {
      const no = noLoss(d);
      return <>
        <Choice wide label="Goal" value={d.goal} set={(goal) => set({ goal, goal_weight_kg: null, rate_kg_week: null })} options={(["maintain", "lose", "gain"] as const).filter((g) => g === "maintain" || !(hidden(d) || (g === "lose" && no))).map((v) => ({ v, name: hidden(d) ? "Eat well and regularly" : GOAL[v] }))} />
        {no && !hidden(d) && <p className="hint">{no}, weight loss is not planned.</p>}
        <Glide open={Boolean(d.goal && d.goal !== "maintain" && !hidden(d))}><>
          <Choice label="How fast?" value={d.rate_kg_week} set={(rate_kg_week) => set({ rate_kg_week })} options={[{ v: 0.25, name: "Slowly", note: "about ¼ kg a week" }, { v: 0.5, name: "Steadily", note: "about ½ kg a week" }]} />
          <Num label="Weight you have in mind, if any" unit="kg" decimals value={d.goal_weight_kg} set={(goal_weight_kg) => set({ goal_weight_kg })} wrong={d.goal_weight_kg !== null && d.goal_weight_kg > 9 ? between(d.goal_weight_kg, 25, 300, "kg") : null} hint="You can leave this empty." />
        </></Glide>
      </>;
    },
    missing: (d) => (!d.goal ? "Please pick one." : d.goal !== "maintain" && !d.rate_kg_week ? "Please pick how fast." : between(d.goal_weight_kg, 25, 300, "kg")),
    say: (d) => (hidden(d) ? "Eat well and regularly" : [GOAL[d.goal!], d.goal !== "maintain" && d.goal_weight_kg && `to about ${d.goal_weight_kg} kg`].filter(Boolean).join(" ")),
  },
  {
    id: "allergy", name: "Allergies", title: "Any food allergies?", lead: "Dishes that list these are left out. We go by ingredient lists only, so please still check labels and ask when others cook.", fields: ["allergies", "allergies_answered", "unlisted_allergies"],
    form: ({ d, set }) => <>
      <Tick on={Boolean(d.allergies_answered && !d.allergies!.length && !d.unlisted_allergies!.length)} set={(b) => set({ allergies_answered: b, allergies: [], unlisted_allergies: [] })}><b>I have no food allergies</b></Tick>
      <ul className="goods">{Object.entries(ALLERGIES).map(([k, [name, art]]) => <li key={k}><button type="button" aria-pressed={d.allergies!.includes(k) || (k === "gluten" && coeliac(d))} aria-disabled={(k === "gluten" && coeliac(d)) || undefined} onClick={() => { if (!(k === "gluten" && coeliac(d))) set({ allergies: flip(d.allergies!, k), allergies_answered: true }); }}><Good id={art} /><span><b>{name}</b>{k === "gluten" && coeliac(d) && <small>Left out for coeliac disease</small>}</span></button></li>)}</ul>
      <Other d={d} set={set} />
    </>,
    missing: (d) => (d.allergies_answered ? null : "Please tick what applies, or say you have none."),
    say: (d) => `${d.allergies!.length + d.unlisted_allergies!.length ? cap(list([...d.allergies!.map((a) => ALLERGIES[a][0].toLowerCase()), ...d.unlisted_allergies!])) : "None"}${coeliac(d) ? ". Gluten is left out for coeliac disease" : ""}`,
  },
  {
    id: "diet", name: "Diet", title: "What do you eat?", lead: "", fields: ["diet", "no_onion_garlic", "no_root_vegetables"],
    form: ({ d, set }) => <>
      <Choice wide label="Diet" value={d.diet} set={(diet) => set({ diet })} options={Object.entries(DIET).map(([v, [name, note]]) => ({ v: v as Profile["diet"], name, note, art: <Good id={{ vegetarian: "paneer", eggetarian: "egg", nonveg: "chicken", vegan: "spinach" }[v]!} /> }))} />
      <Tick on={d.no_onion_garlic!} set={(no_onion_garlic) => set({ no_onion_garlic })}>No onion or garlic</Tick>
      <Tick on={d.no_root_vegetables!} set={(no_root_vegetables) => set({ no_root_vegetables })} note="Potato, carrot, radish, beetroot and others that grow under the ground. We also cook without ginger.">No root vegetables</Tick>
    </>,
    missing: (d) => (d.diet ? null : "Please pick one."), say: (d) => [DIET[d.diet!][0], d.no_onion_garlic && "no onion or garlic", d.no_root_vegetables && "no root vegetables"].filter(Boolean).join(", "),
  },
  {
    id: "taste", name: "Taste", title: "What do you enjoy?", lead: "A start is enough. The planner learns more when you rate dishes.", fields: ["max_spice", "regions", "dislikes"],
    form: ({ d, set }) => <>
      <Slide label="Spice" say={SPICE[d.max_spice!]} value={d.max_spice!} set={(max_spice) => set({ max_spice })} min={0} max={3} />
      <Glide open={d.max_spice === 0}><p className="hint">We cook mild dishes, like dal tadka, without chilli. Dishes that need chilli are left out. Some dishes still have a little black pepper.</p></Glide>
      <fieldset className="ticks-grid"><legend>Cooking you like best</legend>{Object.entries(REGIONS).map(([k, name]) => <Tick key={k} on={d.regions!.includes(k)} set={() => set({ regions: flip(d.regions!, k) })}>{name} Indian</Tick>)}</fieldset>
      <p className="hint">Leave all of them empty if you like everything.</p>
      <Pick label="Ingredients you don't like" hint="Type brinjal, karela, mushroom" chosen={d.dislikes!} set={(k) => set({ dislikes: k.slice(0, 60) })} suggest={["karela", "brinjal", "mushroom", "beetroot", "lauki", "okra"]} />
    </>,
    missing: () => null, say: (d) => [SPICE[d.max_spice!], d.regions!.length ? `${list(d.regions!.map(cap))} Indian` : "all regions", d.dislikes!.length > 0 && `${d.dislikes!.length} ${d.dislikes!.length === 1 ? "ingredient" : "ingredients"} left out`].filter(Boolean).join(", "),
  },
  {
    id: "home", name: "Household", title: "How many people eat?", lead: "Plans and costs are for one person. The shopping list is for everyone.", fields: ["household"],
    form: ({ d, set }) => <><Stepper label="People" value={d.household!} set={(household) => set({ household })} min={1} max={12} say={d.household === 1 ? "Just me" : `${d.household} people`} /><div className="heads" aria-hidden>{Array.from({ length: d.household! }, (_, i) => <Plate key={i} items={HEADS[i % HEADS.length]} size={36} px={2} />)}</div></>,
    missing: () => null, say: (d) => (d.household === 1 ? "Just me" : `${d.household} people`),
  },
];
const it = (dish: string, role = "main"): Item => ({ dish, name: "", role, servings: 1 });
const HEADS = [[it("dal_tadka"), it("roti", "staple"), it("palak_paneer")], [it("rajma_masala"), it("rice_plain", "staple")]];
const FILL = [it("rice_plain", "staple"), it("dal_tadka"), it("palak_paneer"), it("kachumber", "side")];

function Doctor({ d, set }: Omit<Part, "saved">) {
  const doc = d.doctor!, put = (p: Partial<Profile["doctor"]>) => set({ doctor: { ...doc, ...p } });
  return (
    <div className="doctor">
      <h2>Your doctor's yes</h2>
      <p>Because of what you told us, please ask your doctor before you follow a food plan. We can't check this, and it counts for 6 months. The plan is a general healthy-eating plan and is not adjusted to treat anything.</p>
      <Tick on={doc.confirmed} set={(confirmed) => put({ confirmed, approved_on: confirmed ? doc.approved_on ?? today() : null })}>My doctor said I can follow a general food plan</Tick>
      <Glide open={doc.confirmed}><>
        <div className="field"><label htmlFor="doc-day">Day they said yes</label><span><input id="doc-day" type="date" max={today()} value={doc.approved_on ?? ""} onChange={(e) => put({ approved_on: e.target.value || null })} /></span></div>
        {!noLoss(d) && <Tick on={doc.covers_weight_loss} set={(covers_weight_loss) => put({ covers_weight_loss })} note="Only tick this if you talked about it.">They also said weight loss is fine</Tick>}
      </></Glide>
      {!doc.confirmed && <p className="hint">Not yet? You can finish your profile now and add this later. We will plan your meals once it is here.</p>}
    </div>
  );
}
function Other({ d, set }: Omit<Part, "saved">) {
  const [text, setText] = useState(""), all = d.unlisted_allergies!;
  const add = () => { const t = text.trim().slice(0, 60); if (t && !all.includes(t) && all.length < 10) set({ unlisted_allergies: [...all, t], allergies_answered: true }); setText(""); };
  return (
    <div className="other">
      <div className="field"><label htmlFor="other-allergy">Something that is not in the list</label><span><input id="other-allergy" value={text} maxLength={60} autoComplete="off" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /><button type="button" className="btn" disabled={!text.trim()} onClick={add}>Add</button></span></div>
      <p className="hint">We can't check dishes for an allergy that is not in the list, so we can't make a plan if you add one. If it is a single ingredient, you can leave it out under Taste instead.</p>
      {all.length > 0 && <ul className="chosen">{all.map((a) => <li key={a}><button type="button" className="btn" aria-label={`Remove ${a}`} onClick={() => set({ unlisted_allergies: all.filter((x) => x !== a) })}>{a} <Icon name="close" px={1} /></button></li>)}</ul>}
    </div>
  );
}

/** Send the whole profile. Answers that no longer apply are cleared, so an old one can't linger. */
async function save(d: Draft) {
  const male = d.sex === "male", steady = d.goal === "maintain" || hidden(d);
  const body = { ...d, pregnant: male ? "no" : d.pregnant, breastfeeding: male ? "no" : d.breastfeeding, goal: hidden(d) || (d.goal === "lose" && noLoss(d)) ? "maintain" : d.goal, goal_weight_kg: steady ? null : d.goal_weight_kg, rate_kg_week: (!steady && d.rate_kg_week) || 0.5, doctor: needsDoctor(d) ? d.doctor : BLANK.doctor };
  return (await call<{ safety: Safety }>("PUT", "/profile", body)).safety;
}
const wrongStep = (f: Fail) => STEPS.findIndex((s) => s.fields.includes((f.extra.fields?.[0]?.field ?? "").split(".")[0]));
const wrongText = (f: Fail) => inr(f.extra.fields?.[0]?.problem ?? f.message);

/** The first time: eight short questions, one page each. */
export function Setup() {
  const { state } = useHome(), [d, setD] = useState(BLANK), [at, setAt] = useState(0), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false), title = useRef<HTMLHeadingElement>(null), moved = useRef(false), reached = useRef(0);
  const step = STEPS[at], end = at === STEPS.length - 1;
  useEffect(() => { if (moved.current) { scrollTo(0, 0); title.current?.focus({ preventScroll: true }); } moved.current = true; }, [at]);
  // Each page is a step in the browser's history, so the Back button of a phone goes back one question instead of leaving.
  useEffect(() => {
    history.replaceState({ step: 0 }, "");
    const f = (e: PopStateEvent) => { setWrong(null); setAt(Math.min(e.state?.step ?? 0, reached.current)); };
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  useEffect(() => { // answers are only sent at the end, so ask before a closed tab loses them
    if (!at) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", f);
    return () => removeEventListener("beforeunload", f);
  }, [at]);
  const next = async () => {
    const m = step.missing(d);
    setWrong(m);
    if (m) return;
    if (!end) { reached.current = Math.max(reached.current, at + 1); history.pushState({ step: at + 1 }, ""); return setAt(at + 1); }
    setBusy(true);
    try { await save(d); await state.open(); scrollTo(0, 0); } catch (e) { const f = e as Fail, k = wrongStep(f); if (k >= 0) setAt(k); setWrong(wrongText(f)); }
    setBusy(false);
  };
  return (
    <div className="setup">
      <div className="cloth setup-plate"><Plate items={FILL.slice(0, Math.floor(at / 2) + (at ? 1 : 0))} size={76} px={4} /></div>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void next(); }}>
        <p className="steps"><span aria-hidden>{STEPS.map((s, i) => <i key={s.id} data-on={i <= at || undefined} />)}</span>Step {at + 1} of {STEPS.length}: {step.name}</p>
        <h1 ref={title} tabIndex={-1}>{step.title}</h1>
        {step.lead && <p className="lead">{step.lead}</p>}
        {at === 0 && <p className="hint">Eight short pages, and then you make your first plan. You can change every answer later.</p>}
        <div className="step" key={step.id}>{step.form({ d, set: (p) => { setD((o) => ({ ...o, ...p })); setWrong(null); }, saved: false })}</div>
        <div className="step-go">
          <p className="say" role="alert" hidden={!wrong}>{wrong}</p>
          {at > 0 && <button type="button" className="btn" onClick={() => history.back()}><Icon name="left" /> Back</button>}
          <button type="submit" className="btn btn-main btn-big" aria-busy={busy}>{busy ? "Saving" : end ? "Save my answers" : "Next"} <Icon name="right" /></button>
        </div>
      </form>
    </div>
  );
}

/** Later: every answer on one page, each one a tap away from changing. */
export function ProfilePage() {
  const { state } = useHome(), { data, fail, again, set } = useData(() => call<Profile>("GET", "/profile"), []);
  const [open, setOpen] = useState<string | null>(null), [d, setD] = useState<Draft>(BLANK), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false), [after, setAfter] = useState<Notice[] | null>(null), [saved, setSaved] = useState("");
  if (!data) return <Waiting fail={fail} again={again} what="your profile" />;
  const start = (id: string) => { setD(data); setWrong(null); setAfter(null); setOpen(open === id ? null : id); };
  const keep = async (s: Step) => {
    const m = s.missing(d);
    setWrong(m);
    if (m || busy) return;
    setBusy(true);
    try {
      const safety = await save(d);
      set(await call<Profile>("GET", "/profile"));
      setAfter([...safety.blocks, ...safety.notices]); setSaved(s.id); setOpen(null);
      await state.open();
      document.getElementById(`edit-${s.id}`)?.focus();
    } catch (e) { setWrong(wrongText(e as Fail)); }
    setBusy(false);
  };
  const bad = state.phase === "ready" && clearBlocked(state.plan!).can.length > 0, old = state.phase === "ready" && !bad ? clearUnwanted(state.plan!) : null;
  return (
    <>
      <Head title="Your profile" lead="Change an answer whenever something changes. Your next meals will follow it." />
      <div className="frame">
        <ul className="rows">
          {STEPS.map((s) => (
            <li key={s.id} data-open={open === s.id || undefined}>
              <div className="rowline"><h2>{s.name}</h2><p>{s.say(data)}</p><button type="button" id={`edit-${s.id}`} className="btn" aria-expanded={open === s.id} onClick={() => start(s.id)}>{open === s.id ? "Close" : "Change"}<span className="sr"> {s.name}</span></button></div>
              <div role="status">{after && saved === s.id && <div className="after"><p><b>Saved.</b> {bad ? <>Some dishes in your plan no longer fit. <a className="link" href="#/meals">See which ones</a></> : old?.can.length ? <>{old.can.length === 1 ? "One meal" : `${old.can.length} meals`} in your plan still {old.can.length === 1 ? "has" : "have"} {list(old.foods.map((f) => f.toLowerCase()))}.</> : "Your next meals will follow it."}</p>{old && old.can.length > 0 && <div className="row"><button type="button" className="btn btn-main" onClick={() => { go("#/meals"); void state.edit(old.edits, old.opts); }}>{old.label}</button><a className="btn" href="#/meals">See {old.can.length === 1 ? "it" : "them"} first</a></div>}{old?.all && <p>Making new meals also changes your other unlocked meals.</p>}{after.map((n) => <p key={n.code}>{inr(n.message)}</p>)}</div>}</div>
              <Glide open={open === s.id}>{open === s.id && <form noValidate className="step" onSubmit={(e) => { e.preventDefault(); void keep(s); }}>
                {s.form({ d, set: (p) => { setD((o) => ({ ...o, ...p })); setWrong(null); }, saved: true })}
                <p className="say" role="alert" hidden={!wrong}>{wrong}</p>
                <div className="row"><button type="submit" className="btn btn-main" aria-busy={busy}>{busy ? "Saving" : "Save"}</button><button type="button" className="btn" onClick={() => setOpen(null)}>Cancel</button></div>
              </form>}</Glide>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

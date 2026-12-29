import { useEffect, useId, useRef, useState } from "react";
import { call, type Fail, type Item } from "../api";
import { Icon } from "../art/Icon";
import { cap, inr } from "../format";
import type { Session } from "../session";
import { Glide } from "../ui/Meal";
import { Plate } from "../ui/Plate";
import { Good, Tick } from "../ui/bits";
import { Practice } from "../ui/Practice";
import { Questions } from "../ui/Questions";
import { useMedia } from "../ui/useMedia";

const d = (dish: string, role = "main", servings = 1): Item => ({ dish, name: "", role, servings });
/** Four meals and the things that go into them, all from the real dish list. */
const DAY = [
  { slot: "breakfast", items: [d("idli_sambar", "breakfast")], from: ["rice", "tomato", "carrot", "toor_dal", "tamarind", "urad_dal"] },
  { slot: "lunch", items: [d("rajma_masala"), d("jeera_rice", "staple"), d("kachumber", "side")], from: ["rajma", "onion", "cucumber", "rice", "lemon", "tomato"] },
  { slot: "snack", items: [d("fruit_chaat", "snack")], from: ["apple", "banana", "papaya", "pomegranate", "lemon"] },
  { slot: "dinner", items: [d("palak_paneer"), d("roti", "staple", 1.5), d("dal_tadka")], from: ["spinach", "paneer", "garlic", "atta", "toor_dal", "ghee"] },
];
function Scene() {
  const wide = useMedia("(min-width: 1080px)"), [at, setAt] = useState(1), [auto, setAuto] = useState(3);
  useEffect(() => { // goes round the day once, then rests
    if (!auto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => { setAt((at + 1) % 4); setAuto(auto - 1); }, 4200);
    return () => clearTimeout(t);
  }, [at, auto]);
  const { items, from, slot } = DAY[at], px = wide ? 3 : 2;
  return (
    <div className="cloth scene">
      <div className="scene-table">
        <div key={"a" + slot} className="scene-side">{from.slice(0, 3).map((g, i) => <span key={g} style={{ "--i": i } as React.CSSProperties}><Good id={g} px={px} /></span>)}</div>
        <Plate items={items} size={92} px={wide ? 4 : 2} />
        <div key={"b" + slot} className="scene-side">{from.slice(3).map((g, i) => <span key={g} style={{ "--i": i + 1 } as React.CSSProperties}><Good id={g} px={px} /></span>)}</div>
      </div>
      <div className="scene-day" role="group" aria-label="Show a meal">{DAY.map((m, i) => <button key={m.slot} type="button" className="tool" aria-pressed={i === at} onClick={() => { setAuto(0); setAt(i); }}>{cap(m.slot)}</button>)}</div>
    </div>
  );
}

/** The front page. It explains the planner before it asks for anything. */
export function Landing({ gone }: { gone: boolean }) {
  useEffect(() => { document.title = "Thali, home cooking to your budget"; }, []);
  const lunch = DAY[1].items, dinner = DAY[3].items;
  const look = () => document.getElementById("how")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <>
      <div className="welcome">
        <Scene />
        <div className="join hello">
          {gone && <p className="say" role="status">Your account and everything in it are deleted.</p>}
          <h1>Home cooking, planned to your budget</h1>
          <p className="lead">Get a week or a month of Indian home meals that fit your needs, your time and your rupees. Change anything you don't like, then shop from one list.</p>
          <a className="btn btn-main btn-big" href="#/join">Make my first plan <Icon name="right" /></a>
          <div className="row"><a className="btn" href="#/signin">Sign in</a><button type="button" className="btn" onClick={look}>See how it works</button></div>
          <p className="hint">For adults aged 18 and over. Dishes are drafted by AI and not yet checked by a cook or dietitian. This is a planning tool, not medical advice.</p>
        </div>
      </div>
      <section className="frame block" id="how">
        <h2>Five steps, one at a time</h2>
        <ol className="ways">
          <li><span><Good id="scale" px={3} /></span><h3>Tell us about you</h3><p>Eight short pages: your body, health, allergies, diet, taste and household.</p></li>
          <li><span><Plate items={lunch} size={66} px={2} /></span><h3>Pick days and a budget</h3><p>Tap what is at home, then choose 1 to 28 days and what you can spend.</p></li>
          <li><span><Plate items={dinner} size={66} px={2} /></span><h3>Check your meals</h3><p>Swap a dish, lock a favourite, or type a request like “no brinjal”.</p></li>
          <li><span>{["onion", "tomato", "rice"].map((g) => <Good key={g} id={g} px={2} />)}</span><h3>Shop from one list</h3><p>Everything for your household, without what you already have at home.</p></li>
          <li><span><Plate items={DAY[0].items} size={66} px={2} /></span><h3>Cook day by day</h3><p>Open the app and see the next meal, with its recipes and how long they take.</p></li>
        </ol>
      </section>
      <div className="cloth"><section className="frame"><div className="practice-head"><h2>Try it now</h2><p>These are example dinners. Your own plan will follow your answers.</p></div><Practice /></section></div>
      <section className="frame block"><h2>Good to know</h2><Questions /></section>
      <section className="frame block last"><h2>Ready to cook?</h2><p>Make an account, answer eight short pages, and your first plan is next.</p><a className="btn btn-main btn-big" href="#/join">Make my first plan <Icon name="right" /></a></section>
    </>
  );
}

const isEmail = (t: string) => /^\S+@\S+\.\S+$/.test(t.trim()), NO_EMAIL = "Please type your full email address.";
const toWrong = () => void setTimeout(() => document.querySelector<HTMLElement>(".join [aria-invalid=true], .join [data-wrong] input")?.focus());
function Email({ value, set, wrong, hint }: { value: string; set: (t: string) => void; wrong?: string; hint?: string }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>Email</label><span><input id={id} type="email" name="email" autoComplete="email" inputMode="email" value={value} aria-invalid={Boolean(wrong)} aria-describedby={`${id}h`} onChange={(e) => set(e.target.value)} /></span><p className="hint" id={`${id}h`} data-wrong={wrong ? true : undefined}>{wrong ?? hint}</p></div>;
}
function Password({ value, set, wrong, fresh, label = "Password" }: { value: string; set: (t: string) => void; wrong?: string; fresh: boolean; label?: string }) {
  const id = useId(), [show, setShow] = useState(false);
  return <div className="field"><label htmlFor={id}>{label}</label><span><input id={id} type={show ? "text" : "password"} name="password" autoComplete={fresh ? "new-password" : "current-password"} value={value} aria-invalid={Boolean(wrong)} aria-describedby={`${id}h`} onChange={(e) => set(e.target.value)} /><button type="button" className="btn" aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button></span><p className="hint" id={`${id}h`} data-wrong={wrong ? true : undefined}>{wrong ?? (fresh && "At least 10 characters.")}</p></div>;
}

/** Create an account, or sign in. */
export function Door({ session, isNew }: { session: Session; isNew: boolean }) {
  const [email, setEmail] = useState(""), [pass, setPass] = useState("");
  const [adult, setAdult] = useState(false), [ok, setOk] = useState(false), [keep, setKeep] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<Record<string, string>>({});
  useEffect(() => { document.title = `${isNew ? "Create an account" : "Sign in"}, Thali`; setWrong({}); }, [isNew]);
  const send = async () => {
    const w: Record<string, string> = {};
    if (!isEmail(email)) w.email = NO_EMAIL;
    if (isNew && pass.length < 10) w.password = "Use at least 10 characters.";
    if (!pass) w.password = "Please type your password.";
    if (isNew && !adult) w.adult = "This planner is only for adults aged 18 and over.";
    if (isNew && !ok) w.ok = "We need your yes to store health answers. Without them we can't plan meals that suit you.";
    setWrong(w);
    if (Object.keys(w).length) return toWrong();
    setBusy(true);
    try {
      const r = await call<{ token: string }>("POST", isNew ? "/auth/register" : "/auth/login", { email: email.trim(), password: pass, ...(isNew && { consent_health_data: ok, over_18: adult }) });
      session.enter(r.token, keep);
    } catch (e) {
      const f = e as Fail, bad = f.extra.fields?.[0];
      setWrong(bad && ["email", "password"].includes(bad.field) ? { [bad.field]: bad.problem } : { form: inr(f.message), ...(f.code === "account_exists" && { exists: "1" }) });
      setBusy(false);
    }
  };
  return (
    <div className="welcome door">
      <Scene />
      <div className="join">
        <h1>{isNew ? "Create your account" : "Welcome back"}</h1>
        <p className="lead">{isNew ? "It keeps your plan, so you can open it on your phone in the shop and at home." : "Sign in to open your plan."}</p>
        {session.ended && !wrong.form && <p className="say" role="status">You have been signed out. Please sign in again. Your plan is saved.</p>}
        <nav className="join-tabs" aria-label="New or returning"><a className="tool" aria-current={isNew ? "page" : undefined} href="#/join">Create an account</a><a className="tool" aria-current={isNew ? undefined : "page"} href="#/signin">Sign in</a></nav>
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
          <Email value={email} set={setEmail} wrong={wrong.email} hint={isNew ? "Use an address you can open. It is the only way to get back in if you forget your password." : undefined} />
          <Password value={pass} set={setPass} fresh={isNew} wrong={wrong.password} />
          {!isNew && <p className="forgot"><a className="link" href="#/forgot">Forgot your password?</a></p>}
          <Glide open={isNew}><div className="ticks">
            <div data-wrong={wrong.adult ? true : undefined}><Tick on={adult} set={setAdult} note={wrong.adult}>I am 18 or older</Tick></div>
            <div data-wrong={wrong.ok ? true : undefined}><Tick on={ok} set={setOk} note={wrong.ok ?? "Your profile, plans, kitchen, prices and log are stored in encrypted form and used to plan your meals. You can download or delete everything at any time."}>You may store my health answers</Tick></div>
          </div></Glide>
          <Tick on={keep} set={setKeep} note="Leave this off on a shared phone or computer.">Stay signed in on this device</Tick>
          <p className="say" role="alert" hidden={!wrong.form}>{wrong.form} {wrong.exists && <a className="link" href="#/signin">Sign in instead</a>}</p>
          <button type="submit" className="btn btn-main btn-big" aria-busy={busy}>{busy ? "One moment" : isNew ? "Create my account" : "Sign in"} <Icon name="right" /></button>
        </form>
        <p className="hint">Dishes are drafted by AI and not yet checked by a cook or dietitian. This is a planning tool, not medical advice.</p>
      </div>
    </div>
  );
}

/** Ask for a reset link. It never says whether an account exists, because that is nobody else's business. */
export function Forgot() {
  const [email, setEmail] = useState(""), [wrong, setWrong] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [sent, setSent] = useState<{ to: string; minutes: number } | null>(null), done = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = "Forgot your password, Thali"; }, []);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);
  const send = async () => {
    if (!isEmail(email)) { setWrong({ email: NO_EMAIL }); return toWrong(); }
    setWrong({}); setBusy(true);
    try { setSent({ to: email.trim(), ...(await call<{ minutes: number }>("POST", "/auth/forgot", { email: email.trim() })) }); } catch (e) { setWrong({ form: inr((e as Fail).message) }); }
    setBusy(false);
  };
  return (
    <div className="welcome door"><Scene /><div className="join">
      {sent ? <>
        <h1 ref={done} tabIndex={-1}>Check your email</h1>
        <p className="lead">If <b className="address">{sent.to}</b> has an account here, a link is on its way. It works once, for {sent.minutes} minutes.</p>
        <p>Nothing after a few minutes? Look in your spam folder, and check that this is the address you signed up with.</p>
        <div className="row"><button type="button" className="btn" onClick={() => setSent(null)}>Try again</button><a className="btn" href="#/signin">Back to sign in</a></div>
      </> : <>
        <h1>Forgot your password?</h1>
        <p className="lead">Type the email address you signed up with. We send you a link to choose a new password. Your plan is safe.</p>
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
          <Email value={email} set={setEmail} wrong={wrong.email} />
          <p className="say" role="alert" hidden={!wrong.form}>{wrong.form}</p>
          <button type="submit" className="btn btn-main btn-big" aria-busy={busy}>{busy ? "One moment" : "Send me a link"} <Icon name="right" /></button>
        </form>
        <p><a className="link" href="#/signin">Back to sign in</a></p>
      </>}
    </div></div>
  );
}

/** Where the link from the email leads. The token leaves the address bar at once, so it does not stay in the history. */
export function NewPassword({ session, id }: { session: Session; id: string }) {
  const [token, setToken] = useState<string>(() => id || (history.state?.reset ?? "")), [pass, setPass] = useState(""), [keep, setKeep] = useState(false), [wrong, setWrong] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [dead, setDead] = useState(!token);
  useEffect(() => { document.title = "Choose a new password, Thali"; }, []);
  useEffect(() => { if (id) { setToken(id); setDead(false); history.replaceState({ reset: id }, "", "#/reset"); } }, [id]); // the tab remembers it, so a reload does not lose it
  const send = async () => {
    if (pass.length < 10) { setWrong({ password: "Use at least 10 characters." }); return toWrong(); }
    setWrong({}); setBusy(true);
    try { session.enter((await call<{ token: string }>("POST", "/auth/reset", { token, password: pass })).token, keep); } catch (e) {
      const f = e as Fail, field = f.extra.fields?.[0];
      if (f.code === "link_used" || field?.field === "token") setDead(true); else setWrong(field ? { password: field.problem } : { form: inr(f.message) });
      setBusy(false);
    }
  };
  return (
    <div className="welcome door"><Scene /><div className="join">
      {dead ? <section role="alert">
        <h1>This link does not work any more</h1>
        <p className="lead">A link works once, and only for a short time. Nothing was changed just now. Ask for a new link and open the latest email.</p>
        <a className="btn btn-main btn-big" href="#/forgot">Send me a new link <Icon name="right" /></a>
      </section> : <>
        <h1>Choose a new password</h1>
        <p className="lead">You will be signed in here, and signed out everywhere else.</p>
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
          <Password value={pass} set={setPass} wrong={wrong.password} fresh label="New password" />
          <Tick on={keep} set={setKeep} note="Leave this off on a shared phone or computer.">Stay signed in on this device</Tick>
          <p className="say" role="alert" hidden={!wrong.form}>{wrong.form}</p>
          <button type="submit" className="btn btn-main btn-big" aria-busy={busy}>{busy ? "One moment" : "Save and sign in"} <Icon name="right" /></button>
        </form>
      </>}
    </div></div>
  );
}

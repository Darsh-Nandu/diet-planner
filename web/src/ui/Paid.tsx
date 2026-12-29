import { useEffect, useId, useRef, useState } from "react";
import type { Fail, Ingredient } from "../api";
import { inr, perUnit, rupees, splitName } from "../format";
import { forPack, LEAST, MOST, packOf, packs, perKilo, savePrice } from "../prices";
import { Good } from "./bits";

/** What someone typed: rupees for a pack. `kilo` is what gets saved, and undefined means "use the estimate". */
export function usePaid(i: Ingredient, price: number | undefined) {
  const [g, setG] = useState(() => packOf(i.key, i.group)), [text, setText] = useState(price === undefined ? "" : String(forPack(price, g)));
  const n = text === "" ? undefined : Number(text), kilo = n === undefined ? undefined : perKilo(n, g);
  const wrong = kilo === undefined || (kilo >= LEAST && kilo <= MOST) ? null : Number.isNaN(kilo) ? "Please type a number." : `That is ${rupees(kilo)} ${perUnit(i.key)}. It has to be between ${rupees(LEAST)} and ${rupees(MOST)}.`;
  return { i, g, setG, text, setText, kilo, wrong, clear: () => setText("") };
}
type Paid = ReturnType<typeof usePaid>;
/** One box for the rupees and one for the size of the pack. */
export function PaidBox({ paid, about, autoFocus }: { paid: Paid; about: string; autoFocus?: boolean }) {
  const { i, g, setG, text, setText, wrong } = paid, name = splitName(i.name)[0];
  return (
    <span className="paid" data-wrong={wrong ? true : undefined}>
      <i>₹</i><input aria-label={`What you pay for ${name}, in rupees`} aria-describedby={about} aria-invalid={Boolean(wrong)} autoFocus={autoFocus} inputMode="decimal" enterKeyHint="done" autoComplete="off" value={text} placeholder={i.price_estimate === null ? "" : `about ${Math.max(1, Math.round(forPack(i.price_estimate, g)))}`}
        onChange={(e) => setText(e.target.value.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 7))} />
      <i>for</i><select aria-label={`Pack size of ${name}`} value={g} onChange={(e) => setG(Number(e.target.value))}>{packs(i.key, perUnit(i.key) === "a litre").map((p) => <option key={p.g} value={p.g}>{p.name}</option>)}</select>
    </span>
  );
}
const guess = (i: Ingredient) => (i.price_estimate === null ? "We have no estimate" : `Our estimate is ${rupees(i.price_estimate)} ${perUnit(i.key)}`);

/** One line of the price list. It saves when you leave the line or press Enter. */
export function PriceRow({ i, price, onSaved }: { i: Ingredient; price: number | undefined; onSaved: (all: Record<string, number>) => void }) {
  const paid = usePaid(i, price), id = useId(), [a, b] = splitName(i.name), { kilo, wrong, g } = paid;
  const [was, setWas] = useState(price), [state, setState] = useState<"" | "busy" | "saved">(""), [fail, setFail] = useState("");
  const dirty = kilo !== was, sent = useRef(was);
  const save = async () => {
    if (wrong || kilo === sent.current) return;
    const before = sent.current;
    sent.current = kilo; setState("busy"); setFail("");
    try { const all = await savePrice(i.key, kilo, g); setWas(kilo); setState("saved"); onSaved(all); }
    catch (e) { sent.current = before; setState(""); setFail(inr((e as Fail).message)); }
  };
  const last = useRef(save);
  last.current = save;
  useEffect(() => () => void last.current(), []); // leaving the page counts as leaving the line
  return (
    <li className="price" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) void save(); }}>
      <Good id={i.key} />
      <div><b>{a}</b>{b && <small>{b}</small>}</div>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}><PaidBox paid={paid} about={id} /><button type="submit" className="btn" data-on={(dirty && !wrong) || undefined} disabled={!dirty || Boolean(wrong) || state === "busy"}>Save</button></form>
      <p className="hint" id={id} role="status" data-wrong={wrong || fail ? true : undefined}>{wrong || fail || (dirty ? (state === "busy" ? "Saving" : kilo === undefined ? `${guess(i)}. Save to use it.` : `That is ${rupees(kilo)} ${perUnit(i.key)}.`) : kilo === undefined ? `${guess(i)}.` : `${state === "saved" ? "Saved. " : ""}You pay ${rupees(kilo)} ${perUnit(i.key)}.`)}</p>
    </li>
  );
}
/** The same thing for one item, in a panel. `need` is what the shopping list asks for. */
export function PriceForm({ i, price, need, onSaved }: { i: Ingredient; price: number | undefined; need?: string; onSaved: (kilo: number | undefined) => void }) {
  const paid = usePaid(i, price), id = useId(), [busy, setBusy] = useState(false), [fail, setFail] = useState(""), { kilo, wrong } = paid;
  const send = async (k: number | undefined) => { if (busy) return; setBusy(true); setFail(""); try { await savePrice(i.key, k, paid.g); onSaved(k); } catch (e) { setFail(inr((e as Fail).message)); setBusy(false); } };
  return (
    <form className="price-one" onSubmit={(e) => { e.preventDefault(); if (!wrong) void send(kilo); }}>
      <Good id={i.key} px={4} />
      <div>
        <p>What do you pay for it?{need && ` You need ${need}.`}</p>
        <PaidBox paid={paid} about={id} autoFocus />
        <p className="hint" id={id} role="status" data-wrong={wrong || fail ? true : undefined}>{wrong || fail || (kilo === undefined ? `${guess(i)}.` : `That is ${rupees(kilo)} ${perUnit(i.key)}. ${guess(i)}.`)}</p>
        <div className="row"><button type="submit" className="btn btn-main" aria-busy={busy} disabled={kilo === undefined || Boolean(wrong)}>{busy ? "Saving" : "Save my price"}</button>{price !== undefined && <button type="button" className="btn" onClick={() => void send(undefined)}>Use the estimate again</button>}</div>
      </div>
    </form>
  );
}

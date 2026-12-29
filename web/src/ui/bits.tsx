import { useEffect, useId, useRef, useState } from "react";
import type { Fail, Item } from "../api";
import { good, SIZE } from "../art/goods";
import { Icon } from "../art/Icon";
import { inr } from "../format";
import { Plate } from "./Plate";
import { useTheme } from "./theme";

/** The drawing of one ingredient. */
export const Good = ({ id, px = 2, className = "" }: { id: string; px?: number; className?: string }) => <img alt="" draggable={false} className={`good ${className}`} src={good(id, useTheme()).src} width={SIZE * px} height={SIZE * px} />;

export function Head({ title, lead, children }: { title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return <section className="head"><div className="frame"><div><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>{children}</div></section>;
}
/** A full page with one message on the cloth. */
export function Quiet({ title, children, busy, items = [] }: { title: string; children?: React.ReactNode; busy?: boolean; items?: Item[] }) {
  return <div className="cloth quiet" aria-busy={busy}><div className="frame"><Plate items={items} size={76} px={3} busy={busy} /><section><h1>{title}</h1>{children}</section></div></div>;
}
/** The wait for a page, or the reason it did not come. */
export function Waiting({ fail, again, what }: { fail: Fail | null; again: () => void; what: string }) {
  if (!fail) return <Quiet title={`Opening ${what}`} busy />;
  return <Quiet title={fail.code === "offline" ? (navigator.onLine ? "We can't reach the planner" : "You are offline") : `We can't open ${what}`}><p>{inr(fail.message)}</p><button type="button" className="btn btn-main" onClick={again}><Icon name="reload" /> Try again</button></Quiet>;
}

export function Tick({ on, set, children, note, disabled }: { on: boolean; set: (b: boolean) => void; children: React.ReactNode; note?: React.ReactNode; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /><span>{children}{note && <small>{note}</small>}</span></label>;
}
/** Pick one. Real radio buttons, drawn as ruled blocks big enough for a thumb. */
export function Choice<T extends string | number>({ label, value, set, options, wide }: { label: string; value: T | null; set: (v: T) => void; options: { v: T; name: string; note?: React.ReactNode; art?: React.ReactNode }[]; wide?: boolean }) {
  const id = useId();
  return (
    <fieldset className="choice" data-wide={wide || undefined}>
      <legend>{label}</legend>
      <div>{options.map((o) => <label key={o.v}><input type="radio" name={id} checked={value === o.v} onChange={() => set(o.v)} />{o.art}<span><b>{o.name}</b>{o.note && <small>{o.note}</small>}</span></label>)}</div>
    </fieldset>
  );
}
/** A slider you can read: one square for each step. */
export function Slide({ label, say, value, set, min, max, step = 1, hint, zero }: { label: string; say: string; value: number; set: (n: number) => void; min: number; max: number; step?: number; hint?: React.ReactNode; zero?: number }) {
  const id = useId(), n = Math.round((max - min) / step) + 1, on = Math.round((value - min) / step), mid = zero === undefined ? 0 : Math.round((zero - min) / step);
  return (
    <div className="slide-row">
      <label htmlFor={id}>{label} <b>{say}</b></label>
      <div className="pick">
        <span aria-hidden style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{Array.from({ length: n }, (_, i) => <i key={i} data-on={(i >= Math.min(mid, on) && i <= Math.max(mid, on)) || undefined} data-mid={(zero !== undefined && i === mid) || undefined} />)}</span>
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} aria-valuetext={say} />
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}
/** A number you type. It stays empty until there is one, so nothing is ever guessed for you. */
export function Num({ label, unit, value, set, hint, decimals, wrong, placeholder, autoFocus }: { label: React.ReactNode; unit?: string; value: number | null; set: (n: number | null) => void; hint?: React.ReactNode; decimals?: boolean; wrong?: string | null; placeholder?: string; autoFocus?: boolean }) {
  const id = useId(), [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => { if ((text === "" ? null : Number(text)) !== value) setText(value === null ? "" : String(value)); }, [value]); // eslint-disable-line
  return (
    <div className="num">
      <label htmlFor={id}>{label}</label>
      <span>{unit === "₹" && <i className="num-pre">₹</i>}<input id={id} autoFocus={autoFocus} inputMode={decimals ? "decimal" : "numeric"} autoComplete="off" value={text} placeholder={placeholder} aria-invalid={Boolean(wrong)} aria-describedby={`${id}h`}
        onChange={(e) => { const t = e.target.value.replace(",", ".").replace(decimals ? /[^\d.]/g : /\D/g, "").slice(0, 6); setText(t); const n = Number(t); set(t === "" || Number.isNaN(n) ? null : n); }} />{unit && unit !== "₹" && <i>{unit}</i>}</span>
      <p className="hint" id={`${id}h`} data-wrong={wrong ? true : undefined}>{wrong || hint}</p>
    </div>
  );
}
export function Stepper({ value, set, min, max, label, say }: { value: number; set: (n: number) => void; min: number; max: number; label: string; say: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="btn btn-icon" aria-label="One less" disabled={value <= min} onClick={() => set(value - 1)}>−</button>
      <output aria-live="polite">{say}</output>
      <button type="button" className="btn btn-icon" aria-label="One more" disabled={value >= max} onClick={() => set(value + 1)}>+</button>
    </div>
  );
}
/** A panel that slides up from the bottom edge. Escape, Close and a tap outside all put it away. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), id = useId(), kept = useRef<[string, React.ReactNode]>([title, children]);
  if (open) kept.current = [title, children];
  useEffect(() => { const d = box.current!; if (open && !d.open) d.showModal(); else if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={box} className="sheet" aria-labelledby={id} onClose={() => open && onClose()} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === box.current && onClose()}>
      <div className="frame"><header><h2 id={id}>{kept.current[0]}</h2><button type="button" className="btn btn-icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>{kept.current[1]}</div>
    </dialog>
  );
}

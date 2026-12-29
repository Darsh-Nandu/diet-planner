import { useMemo, useRef, useState } from "react";
import { call, type Fail, type Progress } from "../api";
import { Icon } from "../art/Icon";
import { addDays, dayMonth, dayMonthLong, inr, today } from "../format";
import { useHome } from "../home";
import { useData } from "../useData";
import { Head, Num, Quiet, Waiting } from "../ui/bits";
import { Glide } from "../ui/Meal";
import { useMedia } from "../ui/useMedia";

type Open = Exclude<Progress, { numbers_hidden: true }>;
const kg = (n: number) => `${Math.round(n * 10) / 10} kg`;
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function Weight() {
  const { state } = useHome();
  const { data, fail, again } = useData(() => call<Progress>("GET", "/progress"), []), [saved, setSaved] = useState("");
  const [w, setW] = useState<number | null>(null), [day, setDay] = useState(today()), [ate, setAte] = useState<number | null>(null), [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), [more, setMore] = useState(false);
  if (!data) return <Waiting fail={fail} again={again} what="your weight" />;
  if (data.numbers_hidden) return <Quiet title="This page is turned off for you"><p>{data.message}</p><a className="btn btn-main" href="#/">Go to your meals</a></Quiet>;
  const { weights, alerts, adaptation: a, forecast } = data, end = forecast[forecast.length - 1];
  const send = async () => {
    if (busy) return;
    if (w === null || w < 25 || w > 300) return setWrong("Please type your weight in kg, from 25 to 300.");
    setBusy(true); setWrong("");
    try { await call("POST", "/weights", { day, weight_kg: w, ...(ate !== null && { intake_kcal: ate }) }); setSaved(`${kg(w)} is saved for ${dayMonthLong(day)}.`); setW(null); setAte(null); again(); void state.refresh(); }
    catch (e) { const f = e as Fail; setWrong(inr(f.extra.fields?.[0]?.problem ?? f.message)); }
    setBusy(false);
  };
  return (
    <>
      <Head title="Weight" lead={end ? `If you follow your plan, we expect somewhere between ${kg(end.low)} and ${kg(end.high)} by ${dayMonthLong(addDays(today(), 84))}. Bodies differ, so this is a wide guess.` : "Log it when you feel like it. Once a week is plenty."} />
      {alerts.length > 0 && <div className="frame">{alerts.map((t) => <p key={t} className="say" role="alert">{t}</p>)}</div>}
      <form className="frame weigh" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Num label="Weight" unit="kg" decimals value={w} set={(n) => { setW(n); setWrong(""); setSaved(""); }} wrong={wrong} hint="Morning, before eating, is easiest to compare." />
        <div className="field"><label htmlFor="weigh-day">Day</label><span><input id="weigh-day" type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value || today())} /></span></div>
        <div className="weigh-more">
          <button type="button" className="link" aria-expanded={more} onClick={() => { setMore(!more); setAte(null); }}>{more ? "Leave out what I ate" : "I also counted what I ate"}</button>
          <Glide open={more}><Num label="Energy eaten that day" unit="kcal" value={ate} set={setAte} hint="Only if you really counted it." /></Glide>
        </div>
        <button type="submit" className="btn btn-main btn-big" aria-busy={busy}>{busy ? "Saving" : "Save"}</button>
        <p className="hint" role="status">{saved && <><Icon name="check" /> {saved}</>}</p>
      </form>
      {(weights.length > 0 || forecast.length > 0) && <Chart data={data} />}
      <section className="frame block"><h2>How this helps your plan</h2>
        <p>{a.used ? `Your log is in use. It covers ${a.days} days with ${a.points} good entries, so your energy needs now come partly from how your own weight moved, not only from a formula.` : `After 28 days with at least 12 entries, your plan starts to learn your real energy needs from how your weight moves. So far there ${a.points === 1 ? "is 1 entry" : `are ${a.points} entries`} over ${a.days} ${a.days === 1 ? "day" : "days"}.`}{a.rejected > 0 && ` ${a.rejected} looked like typing slips and ${a.rejected === 1 ? "is" : "are"} not used.`}</p>
        <p className="hint">Weight goes up and down by a kilo or two from water and meals. One entry says very little.</p><p>Your newest weight, from here or from your profile, is also what we check for safety. Weight loss stops when you reach your goal or the healthy range.</p></section>
      {weights.length > 0 && <section className="frame block"><h2>Your log</h2><ul className="log">{[...weights].reverse().map((x) => <li key={x.day}><span>{dayMonthLong(x.day)}</span><b>{kg(x.weight_kg)}</b></li>)}</ul></section>}
    </>
  );
}

/** Your entries as solid squares, and the range we expect as a field of pale ones. */
function Chart({ data }: { data: Open }) {
  const phone = useMedia("(max-width: 639px)"), box = useRef<SVGSVGElement>(null), [at, setAt] = useState<number | null>(null), [table, setTable] = useState(false);
  const g = useMemo(() => {
    const W = phone ? 358 : 1120, H = phone ? 260 : 340, L = 44, B = 30, s = phone ? 7 : 12, now = today(), logs = data.weights.filter((w) => gap(w.day, now) <= 180);
    const from = Math.min(0, ...logs.map((w) => -gap(w.day, now))) - (logs.length ? 2 : 0), to = data.forecast.length ? 84 : 7;
    const vals = [...logs.map((w) => w.weight_kg), ...data.forecast.flatMap((f) => [f.low, f.high])], lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = Math.max(1, (hi0 - lo0) * 0.12);
    const tick = [0.5, 1, 2, 5, 10, 20].find((t) => (hi0 - lo0 + 2 * pad) / t <= 6) ?? 50, lo = Math.floor((lo0 - pad) / tick) * tick, hi = Math.ceil((hi0 + pad) / tick) * tick;
    const X = (d: number) => L + ((d - from) / (to - from)) * (W - L - s), Y = (v: number) => (H - B) - ((v - lo) / (hi - lo)) * (H - B - 10);
    const cells: [number, number][] = [], cols = Math.floor((X(to) - X(0)) / s);
    if (data.forecast.length) for (let c = 0; c < cols; c++) {
      const d = ((c + 0.5) / cols) * 84, w = d / 7, a = data.forecast[Math.min(12, Math.floor(w))], b = data.forecast[Math.min(12, Math.floor(w) + 1)], k = w - Math.floor(w), l = a.low + (b.low - a.low) * k, h = a.high + (b.high - a.high) * k;
      for (let y = Math.round(Y(h) / s); y <= Math.round(Y(l) / s); y++) cells.push([X(0) + c * s, y * s - s / 2]);
    }
    const months = Array.from({ length: Math.floor((to - from) / 14) + 1 }, (_, i) => from + (Math.abs(from) % 14) + i * 14).filter((d) => d <= to - 3);
    return { W, H, B, L, s, logs, X, Y, cells, from, to, ticks: Array.from({ length: Math.round((hi - lo) / tick) + 1 }, (_, i) => Math.round((lo + i * tick) * 10) / 10), months: months.filter((_, i) => !phone || i % Math.ceil(months.length / 4) === 0) };
  }, [data, phone]);
  const move = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * g.W; setAt(Math.max(g.from, Math.min(g.to, Math.round(g.from + ((x - g.L) / (g.W - g.L - g.s)) * (g.to - g.from))))); };
  const say = (d: number) => {
    const near = g.logs.map((w) => ({ w, off: Math.abs(-gap(w.day, today()) - d) })).sort((a, b) => a.off - b.off)[0], f = d >= 0 && data.forecast.length ? data.forecast[Math.min(12, Math.round(d / 7))] : null;
    return near && near.off <= 3 ? `${dayMonth(near.w.day)}: you logged ${kg(near.w.weight_kg)}` : f ? `${dayMonth(addDays(today(), d))}: expected between ${kg(f.low)} and ${kg(f.high)}` : `${dayMonth(addDays(today(), d))}: nothing logged`;
  };
  return (
    <section className="frame chart" aria-label="Weight over time">
      <div className="legend">{g.logs.length > 0 && <span><i data-w="log" /> what you logged</span>}{g.cells.length > 0 && <span><i data-w="band" /> the range we expect</span>}<span className="legend-step" role="status">{at === null ? "Touch the chart to read a day" : say(at)}</span></div>
      <svg ref={box} className="weightplot" viewBox={`0 0 ${g.W} ${g.H}`} role="img" aria-label={`Chart from ${dayMonth(addDays(today(), g.from))} to ${dayMonth(addDays(today(), g.to))}. The table below has the same figures.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        {g.ticks.map((t) => <g key={t}><line x1={g.L} x2={g.W} y1={g.Y(t)} y2={g.Y(t)} /><text x={g.L - 8} y={g.Y(t) + 5} textAnchor="end">{t}</text></g>)}
        {g.months.map((d) => <text key={d} x={g.X(d)} y={g.H - 6}>{d === 0 ? "Today" : dayMonth(addDays(today(), d))}</text>)}
        {g.cells.map(([x, y], i) => <rect key={i} className="band" x={x} y={y} width={g.s - 1.5} height={g.s - 1.5} />)}
        {at !== null && <line className="cross" x1={g.X(at)} x2={g.X(at)} y1={4} y2={g.H - g.B} />}
        {g.logs.map((w) => <rect key={w.day} className="logged" x={g.X(-gap(w.day, today())) - 6} y={g.Y(w.weight_kg) - 6} width={12} height={12} />)}
      </svg>
      {data.forecast.length > 0 && <><button type="button" className="btn" aria-expanded={table} onClick={() => setTable(!table)}>{table ? "Hide the table" : "Show as a table"}</button>
        <Glide open={table}><div className="scroll" tabIndex={0} role="region" aria-label="Table"><table className="table-plain"><thead><tr><th scope="col">Day</th><th scope="col">Lowest we expect</th><th scope="col">Highest we expect</th></tr></thead><tbody>{data.forecast.map((f) => <tr key={f.week}><th scope="row">{dayMonth(addDays(today(), f.week * 7))}</th><td>{kg(f.low)}</td><td>{kg(f.high)}</td></tr>)}</tbody></table></div></Glide></>}
    </section>
  );
}

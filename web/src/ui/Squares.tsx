/** Cost as squares: solid for the low estimate, pale up to the high one, and a line at the budget. */
export function Squares({ low, high, budget, step, max = 16 }: { low: number; high: number; budget: number | null; step: number; max?: number }) {
  const n = Math.min(max, Math.ceil(high / step)), solid = Math.round(low / step), total = Math.max(n, budget ? Math.min(max, Math.ceil(budget / step)) : 0);
  return (
    <span aria-hidden className="squares">
      {Array.from({ length: total }, (_, i) => <i key={i} data-k={i < solid ? "low" : i < n ? "high" : "none"} />)}
      {budget !== null && budget / step <= max && <u style={{ "--at": budget / step } as React.CSSProperties} />}
    </span>
  );
}

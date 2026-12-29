import type { Meal, Plan, SlotName } from "../api";
import { amount, cap, list, splitName } from "../format";

/** What to say after "I ate this". It only mentions the kitchen when something really came off a shelf. */
export const saidEaten = (p: Plan, day: number, slot: SlotName) => `${cap(slot)} marked as eaten.${p.days[day]?.meals.find((m) => m.slot === slot)?.from_pantry?.length ? " We took its food off your kitchen shelves." : ""}`;
export const Used = ({ meal }: { meal: Meal }) => (meal.from_pantry?.length ? <p className="hint used">Taken off your kitchen shelves: {list(meal.from_pantry.map((x) => `${amount(x.grams, x.key)} ${splitName(x.name)[0].toLowerCase()}`))}.</p> : null);

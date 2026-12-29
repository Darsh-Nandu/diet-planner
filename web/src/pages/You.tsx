import { call, type Item, type Profile } from "../api";
import { Icon } from "../art/Icon";
import { useHome } from "../home";
import { Good, Head } from "../ui/bits";
import { Plate } from "../ui/Plate";
import { useData } from "../useData";

const PLATE: Item[] = [{ dish: "roti", name: "", role: "staple", servings: 1 }, { dish: "dal_tadka", name: "", role: "main", servings: 1 }];
export function You() {
  const { state } = useHome(), { data } = useData(() => call<Profile>("GET", "/profile"), []);
  // Weight has no page for someone whose numbers are hidden, so it is not offered either.
  const quiet = state.plan?.numbers_hidden || data?.eating_disorder_history !== "no" && data?.eating_disorder_history !== "unknown";
  const rows = [
    { to: "profile", name: "Your profile", say: "Body, health, allergies, diet, spice and household", art: <Plate items={PLATE} size={38} px={3} /> },
    ...(quiet ? [] : [{ to: "weight", name: "Weight", say: "Log your weight and see the range we expect", art: <Good id="scale" px={3} /> }]),
    { to: "taste", name: "Your taste", say: "What we have learned, and dishes to rate", art: <Good id="dabba" px={3} /> },
    { to: "charts", name: "Charts", say: "Cost and nutrition, your days side by side", art: <Good id="abacus" px={3} /> },
    { to: "settings", name: "Settings", say: "Day or night look, your data, sign out", art: <Good id="padlock" px={3} /> },
    { to: "help", name: "Help", say: "How your plan works and what every button does", art: <Plate items={[]} size={38} px={3} /> },
  ];
  return (
    <>
      <Head title="You" lead={data ? `Cooking for ${data.household === 1 ? "one" : data.household}.` : undefined} />
      <div className="cloth hub"><ul className="frame">{rows.map((r) => <li key={r.to}><a href={`#/${r.to}`}>{r.art}<span><b>{r.name}</b><small>{r.say}</small></span><Icon name="right" px={2} /></a></li>)}</ul></div>
    </>
  );
}

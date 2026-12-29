import { Icon, type IconName } from "../art/Icon";
import { Head } from "../ui/bits";
import { Practice } from "../ui/Practice";
import { Questions } from "../ui/Questions";

const WORDS: [IconName, string, string][] = [
  ["swap", "Swap", "Changes one dish or one whole meal. For a dish, you choose from a few that fit."],
  ["lock", "Lock", "Keeps a meal as it is when other meals change, such as for a new budget. Press it again to open it."],
  ["check", "I ate this", "Takes the meal off the shopping list, and the food it used off your kitchen. You can rate the dishes too."],
  ["tag", "Set price", "Type what you pay for an item, for the pack size you buy. All costs then use your price instead of our estimate."],
  ["sliders", "Budget and time", "Your budget, cooking time, variety and foods to leave out. Your open meals change to fit."],
  ["pot", "Start over", "Takes you back to days and budget for a new plan. It is at the end of Budget and time. Locked meals do not carry over."],
  ["undo", "Undo", "Takes back the last change to your plan. It shows once there is something to take back. After “I ate this”, the food goes back on your shelves. Food you added through the ask box is taken off again."],
];
const STAIRS = [
  ["Kitchen", "Tap what you already have at home, or add it from a photo."],
  ["Days and budget", "Pick how long the plan is and what you can spend."],
  ["Check meals", "Look through the meals and swap what you don't like."],
  ["Shop", "We make the list from your meals. Tick things off, and they go to your kitchen."],
  ["Cook", "Today shows the next meal with its recipes. Press “I ate this” and go on to the next one."],
];
const PLACES: [string, IconName, string, string][] = [
  ["you", "person", "You", "Your answers, taste, charts and settings."],
  ["kitchen", "jar", "Kitchen", "What you have at home. Your prices are here too."],
  ["meals", "plate", "All meals", "Your whole plan, day by day. Change meals here."],
  ["shopping", "bag", "Shopping", "The list we make from your meals. Tick things off as you buy them."],
  ["", "sun", "Today", "The one thing to do now, and the next meal to cook."],
];
export function Help() {
  return (
    <>
      <Head title="Help" lead="How your plan works, and what every button does." />
      <section className="frame block"><h2>Every plan goes the same way</h2><ol className="stairs">{STAIRS.map(([name, say], i) => <li key={name}><i>{i + 1}</i><b>{name}</b><span>{say}</span></li>)}</ol><p>Not sure where you are? Open <a className="link" href="#/">Today</a>. It always shows what comes next.</p></section>
      <div className="cloth"><section className="frame"><div className="practice-head"><h2>Practise here</h2><p>These are example dinners. Nothing here changes your plan.</p></div><Practice /></section></div>
      <section className="frame block"><h2>What the buttons do</h2><dl className="words">{WORDS.map(([icon, name, say]) => <div key={name}><dt><Icon name={icon} /> {name}</dt><dd>{say}</dd></div>)}</dl>
        <h3 className="gap">What the numbers mean</h3>
        <dl className="words">
          <div><dt><i className="sq" data-k="low" /><i className="sq" data-k="high" /> Cost</dt><dd>From our low estimate to our high estimate, for one person. The small squares show the same amounts, and the upright line is your budget.</dd></div>
          <div><dt>Minutes</dt><dd>The time you are busy with your hands. Soaking and cooking on the stove can take longer. The recipe shows both.</dd></div>
        </dl>
      </section>
      <section className="frame block"><h2>Where things are</h2><ul className="places">{PLACES.map(([to, icon, name, say]) => <li key={name}><a href={`#/${to}`}><Icon name={icon} px={2} /><b>{name}</b><span>{say}</span></a></li>)}</ul></section>
      <section className="frame block"><h2>Good to know</h2><Questions /></section>
    </>
  );
}

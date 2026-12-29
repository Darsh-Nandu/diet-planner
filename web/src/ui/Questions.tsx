const ASKED: [string, string][] = [
  ["Who made the recipes?", "The dishes and recipes were drafted by AI. A cook or a dietitian has not checked them yet. Use your own sense in the kitchen, and trust it over ours."],
  ["Is this medical advice?", "No. It is a planning tool. If you have a health condition, take regular medicine, are pregnant or are breastfeeding, we ask for your doctor's yes first. For some conditions, such as kidney disease, we do not make a plan at all."],
  ["I have an allergy. Can I use it?", "Tell us in your profile and we leave out dishes with that allergen, and dishes where a spice mix makes us unsure. We can still be wrong, and brands differ, so always read the label. For an allergy that is not in our list, we can't make a plan."],
  ["Can it see what is in my kitchen?", "You can add things from a photo. It does best with vegetables and fruit you can see clearly. It cannot see inside tins, tell flours and white powders apart, or know how much you have. It makes mistakes, so you check the list before anything is added. The photo is not saved."],
  ["How exact are the costs and nutrition?", "They are estimates. Costs are shown as a low and a high price, because shops differ. You can type the prices you really pay, on the shopping list or under Kitchen, then Your prices. Your plan will use them."],
  ["What happens to my health answers?", "They are used to plan your meals. Your profile, plans, kitchen, prices and log are stored in encrypted form. You can download everything or delete your account under You, then Settings."],
  ["Who is it for?", "Adults aged 18 and over who cook Indian food at home, alone or for up to 12 people."],
];
export const Questions = () => <div className="asked">{ASKED.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>;

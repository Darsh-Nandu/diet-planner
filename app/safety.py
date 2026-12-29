"""Safety rules. Plain, versioned code on purpose: no model may override it, and missing answers count as unsafe.

Sources are in docs/RESEARCH.md. basis = "guideline" (published advice) or "convention" (our cautious choice).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import date, timedelta

from app.schemas import Profile

RULES_VERSION = "2026-12-29.1"
APPROVAL_DAYS = 180
UNSUPPORTED = {"kidney_disease": "kidney disease", "liver_disease": "liver disease", "cancer": "cancer treatment",
               "post_bariatric": "recovery from weight-loss surgery"}
UNSUPPORTED_MEDS = {"maoi": "an MAOI medicine", "warfarin": "warfarin"}
# Conditions that rule out an allergen. Applied exactly like an allergy, so nobody has to tick it as well.
AVOID = {"coeliac": ("gluten",)}


@dataclass
class Notice:
    code: str
    message: str
    basis: str


@dataclass
class Decision:
    can_plan: bool = True
    goal: str = "maintain"
    hide_numbers: bool = False
    blocks: list[Notice] = field(default_factory=list)
    notices: list[Notice] = field(default_factory=list)
    rules_version: str = RULES_VERSION

    def as_dict(self):
        return asdict(self)


def bmi(p: Profile) -> float:
    return p.weight_kg / (p.height_cm / 100) ** 2


def approval_valid(p: Profile, today: date) -> bool:
    d = p.doctor
    return bool(d.confirmed and d.approved_on and today - timedelta(days=APPROVAL_DAYS) <= d.approved_on <= today)


def avoided_allergens(p: Profile) -> list[str]:
    """Every allergen to keep out: the ones ticked, plus the ones a condition rules out. Use this, never p.allergies, to check dishes."""
    return sorted({*p.allergies, *(a for c in p.conditions for a in AVOID.get(c, ()))})


def assess(p: Profile, today: date | None = None) -> Decision:
    today = today or date.today()
    d = Decision(goal=p.goal)
    b = bmi(p)

    def stop(code, msg, basis="guideline"):
        d.can_plan = False
        d.blocks.append(Notice(code, msg, basis))

    def note(code, msg, basis="guideline"):
        d.notices.append(Notice(code, msg, basis))

    if p.age < 18:
        stop("under_18", "This planner is for adults aged 18 and over. Please ask a parent and a doctor or dietitian "
             "about food plans for young people.")
        return d
    for c in p.conditions:
        if c in UNSUPPORTED:
            stop("unsupported_condition", f"With {UNSUPPORTED[c]}, food limits must be set by your own doctor or "
                 "dietitian, so this app does not make a plan.", "convention")
    for m in p.medicines:
        if m in UNSUPPORTED_MEDS:
            stop("unsupported_medicine", f"Some foods interact with {UNSUPPORTED_MEDS[m]}. Please get your food plan "
                 "from your doctor or dietitian.")
    if b < 17:
        stop("very_low_bmi", "Your weight is low for your height. Please see a doctor before starting any food plan.")

    ok = approval_valid(p, today)
    needs = [x for x, y in (("a medical condition", p.conditions or not p.conditions_answered),
                            ("regular medicines", p.medicines), ("pregnancy", p.pregnant == "yes"),
                            ("breastfeeding", p.breastfeeding == "yes"),
                            ("a past or current eating disorder", p.eating_disorder_history == "yes")) if y]
    if not p.conditions_answered and not p.conditions:
        stop("health_unanswered", "Please answer the health questions first. If none apply, say so.", "convention")
    elif needs and not ok:
        stop("doctor_approval", f"You told us about {' and '.join(needs)}. Please get your doctor's approval first, "
             "then record the date here. We cannot verify approval, and it expires after 6 months.", "convention")
    elif needs:
        note("general_plan_only", "This is a general healthy-eating plan. It is not adjusted to treat or manage any "
             "condition.", "convention")
    if "coeliac" in p.conditions:
        note("coeliac_gluten", "Because of coeliac disease, we leave out dishes that list gluten, may contain it, or use a ready "
             "spice mix. We go by ingredient lists only, so please still check every label for gluten.")
    if not p.allergies_answered and not p.allergies:
        stop("allergies_unanswered", "Please answer the allergy question first. If you have none, say so.", "convention")
    if p.unlisted_allergies:
        stop("unlisted_allergy", "We cannot check dishes for: " + ", ".join(p.unlisted_allergies) +
             ". Please exclude those ingredients by name instead, or talk to a dietitian.", "convention")

    if p.eating_disorder_history == "yes":
        d.hide_numbers = True
        note("numbers_hidden", "Calories and weight are hidden for you. If food or weight worries you, Tele-MANAS (14416) "
             "offers free mental health support in India.", "convention")

    if p.goal == "lose":
        why = None
        if "unknown" in (p.pregnant if p.sex == "female" else "no", p.breastfeeding if p.sex == "female" else "no",
                         p.eating_disorder_history):
            why = ("loss_unanswered", "Weight loss needs an answer to every health question.", "convention")
        elif p.pregnant == "yes":
            why = ("loss_pregnant", "Weight loss is not planned during pregnancy.", "guideline")
        elif p.breastfeeding == "yes":
            why = ("loss_breastfeeding", "Weight loss is not planned while breastfeeding.", "convention")
        elif p.eating_disorder_history == "yes":
            why = ("loss_ed", "Weight loss is not planned with a history of an eating disorder.", "guideline")
        elif b < 18.5:
            why = ("loss_underweight", "You are under the healthy weight range, so weight loss is not planned.", "guideline")
        elif p.goal_weight_kg and p.weight_kg <= p.goal_weight_kg:
            why = ("goal_reached", "You reached your goal weight, so this plan keeps your weight steady.", "convention")
        elif b < 23:
            why = ("loss_healthy_bmi", "Your weight is already in the healthy range for Asian adults (BMI 18.5-23), so this "
                   "plan keeps your weight steady.", "convention")
        elif needs and not p.doctor.covers_weight_loss:
            why = ("loss_not_approved", "Your doctor's approval does not cover weight loss, so this plan keeps your weight "
                   "steady.", "convention")
        elif p.age >= 65 and not (ok and p.doctor.covers_weight_loss):
            why = ("loss_older", "From age 65, weight loss needs a doctor's approval because of muscle loss.", "guideline")
        elif p.goal_weight_kg and p.goal_weight_kg / (p.height_cm / 100) ** 2 < 18.5:
            why = ("goal_too_low", "That goal weight is below the healthy range. Please choose at least "
                   f"{18.5 * (p.height_cm / 100) ** 2:.0f} kg.", "guideline")
        if why:
            d.goal = "maintain"
            note(*why)
        else:
            note("see_professional", "Indian guidelines advise that a doctor and dietitian watch over any weight-loss diet.")
    elif p.goal == "gain" and b >= 25:
        d.goal = "maintain"
        note("gain_high_bmi", "Weight gain is not planned at a BMI of 25 or more.", "convention")
    elif p.goal == "gain" and p.goal_weight_kg and p.weight_kg >= p.goal_weight_kg:
        d.goal = "maintain"
        note("goal_reached", "You reached your goal weight, so this plan keeps your weight steady.", "convention")
    if b < 18.5 and d.goal == "maintain":
        d.goal = "gain" if p.eating_disorder_history == "no" and p.pregnant != "yes" else "maintain"
        note("underweight", "Your weight is a little low for your height. Please consider seeing a doctor.")
    return d

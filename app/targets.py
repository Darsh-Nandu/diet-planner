"""Nutrition targets: published equations with an honest range, then slow adaptation to the user's own weight log.

Deliberately not a trained model. On 6,497 doubly labelled water measurements, random forest, XGBoost and SVR did not
beat linear regression, and training on formula output would only copy the formula.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from app.safety import Decision
from app.schemas import Profile

PAL = {"sedentary": 1.40, "light": 1.60, "moderate": 1.80, "heavy": 2.30}  # 1.60 is our interpolation
SCHOFIELD = {"male": ((30, 15.057, 692.2), (60, 11.472, 873.1), (999, 11.711, 587.7)),
             "female": ((30, 14.818, 486.6), (60, 8.126, 845.6), (999, 9.082, 658.5))}
INDIAN_ADJ = {"male": 0.90, "female": 0.91}  # ICMR-NIN 2020 correction
PRIOR_SD = 0.17  # wider than the 14% implied by the best published equation, because activity is self-reported
KCAL_PER_KG = 7700.0
FLOOR = {"male": 1500, "female": 1200}
RDA = {  # ICMR-NIN 2020: (EAR, RDA)
    "male": {"calcium_mg": (800, 1000), "iron_mg": (11, 19), "zinc_mg": (14, 17), "magnesium_mg": (370, 440),
             "folate_ug": (250, 300), "b12_ug": (2.0, 2.2), "vitc_mg": (65, 80), "vita_ug": (460, 1000)},
    "female": {"calcium_mg": (800, 1000), "iron_mg": (15, 29), "zinc_mg": (11, 13), "magnesium_mg": (310, 370),
               "folate_ug": (180, 220), "b12_ug": (2.0, 2.2), "vitc_mg": (55, 65), "vita_ug": (390, 840)},
}


@dataclass
class Energy:
    bmr: float
    tdee: float
    low: float
    high: float
    source: str


def energy(p: Profile) -> Energy:
    _, a, b = next(t for t in SCHOFIELD[p.sex] if p.age < t[0])
    bmr = INDIAN_ADJ[p.sex] * (a * p.weight_kg + b)
    mifflin = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age + (5 if p.sex == "male" else -161)
    if p.weight_kg / (p.height_cm / 100) ** 2 >= 30 or p.weight_kg > 110:
        bmr = mifflin  # weight-only equations drift at high body weight; Mifflin was validated there
    t = bmr * PAL[p.activity]
    if p.pregnant == "yes":
        t += 350
    if p.breastfeeding == "yes":
        t += 520
    return Energy(bmr, t, t * (1 - 1.28 * PRIOR_SD), t * (1 + 1.28 * PRIOR_SD), "formula")


def adapt(e: Energy, log: list[tuple[int, float, float | None]], assumed_intake: float | None = None) -> tuple[Energy, dict]:
    """Two-state Kalman filter over (true weight, maintenance energy). log = [(day number, kg, logged kcal or None)].

    Unlogged intake is allowed only with much wider uncertainty. Before 28 days the estimate is shown but not used.
    """
    info = {"days": 0, "points": len(log), "used": False, "rejected": 0}
    pts = sorted({d: (w, k) for d, w, k in log if w and np.isfinite(w)}.items())
    if len(pts) < 2:
        return e, info
    x = np.array([np.median([w for _, (w, _) in pts[:5]]), e.tdee])
    cov = np.diag([1.5 ** 2, (PRIOR_SD * e.tdee) ** 2])
    last = pts[0][0]
    for day, (w, k) in pts:
        gap = day - last
        if gap > 0:
            logged = k is not None and 0.4 * e.tdee < k < 2.2 * e.tdee
            intake = k if logged else (assumed_intake or e.tdee)
            f = np.array([[1, -gap / KCAL_PER_KG], [0, 1]])
            x = f @ x + np.array([intake * gap / KCAL_PER_KG, 0])
            bias = (0.12 if logged else 0.25) * e.tdee  # food logs are unreliable; assumed intake more so
            cov = f @ cov @ f.T + np.diag([(bias * np.sqrt(gap) / KCAL_PER_KG) ** 2 + 0.03 ** 2 * gap, 6.0 ** 2 * gap])
        last = day
        r = w - x[0]
        s = cov[0, 0] + 0.8 ** 2
        if abs(r) > max(3.0, 4 * np.sqrt(s)):  # typo or wrong person on the scale
            info["rejected"] += 1
            continue
        g = cov[:, 0] / s
        x, cov = x + g * r, cov - np.outer(g, cov[0])
    info["days"] = pts[-1][0] - pts[0][0]
    est = float(np.clip(x[1], 0.75 * e.tdee, 1.25 * e.tdee))
    # Steady under-logging or not following the plan never averages out, so a 9% floor stays however long the log is.
    sd = float(np.hypot(np.sqrt(max(cov[1, 1], 0)), 0.09 * e.tdee))
    info |= {"estimate": round(est), "sd": round(sd), "trend_kg": round(float(x[0]), 1)}
    good = len(pts) - info["rejected"]
    if info["days"] < 28 or good < 12 or info["rejected"] > 0.25 * len(pts):
        return e, info
    info["used"] = True
    return Energy(e.bmr, est, est - 1.28 * sd, est + 1.28 * sd, "adapted to your weight log"), info


def targets(p: Profile, dec: Decision, e: Energy, calorie_adjust: int = 0, protein_boost: float = 1.0) -> dict:
    floor = max(e.bmr, FLOOR[p.sex])
    kcal, notes = e.tdee, []
    if dec.goal == "lose":
        deficit = min(p.rate_kg_week * KCAL_PER_KG / 7, 500, 0.25 * e.tdee)
        kcal = e.tdee - deficit
        if kcal < floor:
            kcal = min(floor, e.tdee)
            notes.append("Your calorie target is held at the safe minimum, so weight loss will be slower than you asked. "
                         "More activity helps more than eating less here.")
    elif dec.goal == "gain":
        kcal = e.tdee + 300
    lo_adj = 0 if dec.goal == "lose" or dec.hide_numbers or p.pregnant == "yes" or p.breastfeeding == "yes" else -300
    kcal += max(calorie_adjust, lo_adj)
    if dec.goal != "lose":
        floor = max(floor, 0.85 * e.tdee)  # a "keep weight" plan must not become a hidden diet
    kcal = max(kcal, min(floor, e.tdee))
    kg = min(p.weight_kg, 25 * (p.height_cm / 100) ** 2)  # protein per kg of reference weight at high BMI
    per_kg = 1.2 if dec.goal == "lose" or p.age >= 60 else 1.0
    protein = min(per_kg * protein_boost, 2.0) * kg
    if p.pregnant == "yes":
        protein += 22
    if p.breastfeeding == "yes":
        protein += 17
    protein_floor = 0.83 * kg
    fibre = 25 if p.sex == "female" else 30
    return {
        "kcal": round(kcal), "kcal_floor": round(min(floor, kcal)), "maintenance_kcal": round(e.tdee),
        "maintenance_range": [round(e.low), round(e.high)], "source": e.source, "goal": dec.goal,
        "protein_g": round(protein, 1), "protein_floor_g": round(min(protein_floor, protein), 1), "fibre_g": fibre,
        "fat_g_max": round(0.35 * kcal / 9, 1), "satfat_g_max": round(0.10 * kcal / 9, 1),
        "free_sugar_g_max": round(0.05 * kcal / 4, 1), "sodium_mg_max": 2000,
        "micronutrients": {k: {"minimum": a, "goal": b} for k, (a, b) in RDA[p.sex].items()}, "notes": notes,
    }


def forecast(p: Profile, e: Energy, kcal: float, weeks: int = 12) -> list[dict]:
    """Expected weight path. Maintenance falls as weight falls, so loss slows; the band is the energy uncertainty."""
    sd = (e.high - e.low) / 2.56
    slope = 22.0  # kcal/day of maintenance per kg, consistent with the Hall model's roughly one-year half-time
    out = []
    for wk in range(weeks + 1):
        vals = []
        for t in (e.tdee + sd, e.tdee, e.tdee - sd):
            eq = (kcal - t) / slope
            vals.append(p.weight_kg + eq * (1 - np.exp(-slope * 7 * wk / KCAL_PER_KG)))
        out.append({"week": wk, "low": round(vals[0], 1), "mid": round(vals[1], 1), "high": round(vals[2], 1)})
    return out

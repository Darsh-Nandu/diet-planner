"""Hand-written English and Hinglish edit requests. Written by the developer, so real users will be messier.

python -m ml.eval_chat            pattern rules only
OLLAMA_MODEL=qwen3.5:4b python -m ml.eval_chat --model     the model alone, on every message
"""
import json
import sys
import time
from pathlib import Path

SETTINGS = {"budget_per_day": 100, "max_minutes": 60, "variety": 2, "protein_boost": 1.0}
W = lambda d, s: [{"op": "swap", "day": d, "slot": s}]  # noqa: E731
M = lambda o, d, s: [{"op": o, "day": d, "slot": s}]  # noqa: E731
X = lambda *k: [{"op": "exclude", "ingredient": i} for i in k]  # noqa: E731
P = lambda i, g=None: [{"op": "pantry", "ingredient": i, "grams": g}]  # noqa: E731
T = lambda k, v: [{"op": "set", "setting": k, "value": v}]  # noqa: E731
CASES = [  # Day 0 is Monday, and today is day 0
    ("swap tuesday dinner", W(1, "dinner")), ("Change Friday lunch please", W(4, "lunch")), ("kal ka lunch badlo", W(1, "lunch")),
    ("give me something else for wednesday breakfast", W(2, "breakfast")), ("I don't want tonight's dinner", W(0, "dinner")),
    ("replace sunday snack", W(6, "snack")), ("aaj raat ka khana badal do", W(0, "dinner")), ("day 3 dinner change", W(2, "dinner")),
    ("swap thursday dinner with chole", [{"op": "swap", "day": 3, "slot": "dinner", "new_dish": "chole"}]),
    ("shukravar ka nashta badlo", W(4, "breakfast")), ("tomorrow's breakfast looks boring, switch it", W(1, "breakfast")),
    ("lock monday lunch", M("lock", 0, "lunch")), ("keep saturday dinner", M("lock", 5, "dinner")), ("unlock monday lunch", M("unlock", 0, "lunch")),
    ("I ate today's breakfast", M("eaten", 0, "breakfast")), ("somvar ka lunch pakka karo", M("lock", 0, "lunch")),
    ("no brinjal", X("brinjal")), ("I hate karela", X("karela")), ("avoid paneer", X("paneer")), ("baingan mat dalo", X("brinjal")),
    ("remove mushrooms and okra", X("mushroom", "okra")), ("don't like bhindi", X("okra")), ("without soya chunks", X("soya_chunks")),
    ("stop giving me lauki", X("lauki")), ("no more poha", X("poha")), ("bina curd ke", X("curd")), ("skip coconut", X("coconut_fresh")),
    ("please exclude eggs", X("egg")), ("no potatos", X("potato")), ("I dont like cauliflower", X("cauliflower")),
    ("I have 500 g spinach", P("spinach", 500)), ("1 kg aloo ghar pe hai", P("potato", 1000)), ("I have paneer at home", P("paneer")),
    ("use up leftover rice", P("rice")), ("I've got 250g mushrooms", P("mushroom", 250)), ("ghar mein tamatar pada hai", P("tomato")),
    ("got 2 kg onion", P("onion", 2000)), ("budget 120 a day", T("budget_per_day", 120)), ("I can spend 80 rs per day", T("budget_per_day", 80)),
    ("make my budget 700 per week", T("budget_per_day", 100)), ("kharcha 90 rupaye roz", T("budget_per_day", 90)),
    ("max 30 minutes cooking", T("max_minutes", 30)), ("nothing over 20 min", T("max_minutes", 20)), ("make it cheaper", T("budget_per_day", 85)),
    ("thoda sasta karo", T("budget_per_day", 85)), ("quicker meals please", T("max_minutes", 45)), ("more protein", T("protein_boost", 1.2)),
    ("protein zyada chahiye", T("protein_boost", 1.2)), ("more variety please", T("variety", 3)), ("too repetitive", T("variety", 3)),
    ("undo", [{"op": "undo"}]), ("undo that", [{"op": "undo"}]), ("regenerate the plan", [{"op": "regenerate"}]), ("naya plan banao", [{"op": "regenerate"}]),
    ("lock monday lunch and swap tuesday dinner", M("lock", 0, "lunch") + W(1, "dinner")), ("no paneer and budget 100", X("paneer") + T("budget_per_day", 100)),
    ("what is the weather", []), ("hello", []), ("tell me a joke about samosas", []), ("who won the match", []),
    ("I'm bored of dal", X("toor_dal")), ("can friday night be something lighter", W(4, "dinner")), ("I only get half an hour to cook", T("max_minutes", 30)),
    ("we're out of money this month, cut costs", T("budget_per_day", 85)), ("there's a bag of carrots in my fridge", P("carrot")),
]


def matches(got, want):
    if len(got) != len(want):
        return False
    return all(g.get(k) == v or (isinstance(v, (int, float)) and isinstance(g.get(k), (int, float)) and abs(g[k] - v) <= 0.02 * abs(v) + 1e-6)
               for g, w in zip(got, want) for k, v in w.items())


def main():
    from app.catalogue import Catalogue
    from app.chat import Matcher, parse, parse_llm
    mt, model = Matcher(Catalogue()), "--model" in sys.argv
    part = next((a.split("=")[1] for a in sys.argv if a.startswith("--part=")), "0/1").split("/")
    ok = wrong = 0
    misses, times = [], []
    cases = CASES[int(part[0])::int(part[1])]
    for text, want in cases:
        t = time.time()
        got = [e.model_dump() for e in (parse_llm(text, mt, 0, 7, 0) or [])] if model else parse(text, mt, SETTINGS, 0, 7)["edits"]
        times.append(time.time() - t)
        good = matches(got, want)
        ok += good
        wrong += bool(got) and not good
        if not good:
            misses.append((text, got))
    out = {"messages": len(cases), "correct": ok, "wrong_edit_proposed": wrong, "median_seconds": round(sorted(times)[len(times) // 2], 2)}
    print(json.dumps(out))
    for m in misses:
        print("  MISS", *m)
    if "--save" in sys.argv:
        Path("data/models/chat_metrics" + ("_model" if model else "") + ".json").write_text(json.dumps(out | {"misses": [m[0] for m in misses]}, indent=1))


if __name__ == "__main__":
    main()

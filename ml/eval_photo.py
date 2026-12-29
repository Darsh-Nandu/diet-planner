"""Score the photo model on a folder of photos:  uv run python -m ml.eval_photo FOLDER [--save] [--online]

--online scores the AI service instead (PHOTO_MODEL and the other PHOTO_ or CHAT_ settings must be set). Every photo is sent to it, so use only
photos you may share. It goes slowly, to stay inside the free limit of a minute.

FOLDER/labels.json names each photo and what is in it: {"shelf.jpg": {"there": ["onion", "egg"], "maybe_there": ["curd"]}}.
"maybe_there" is for things you are not certain about. Finding them counts as neither right nor wrong.
"""
import json
import resource
import sys
import time
from pathlib import Path

from app.catalogue import Catalogue
from app.chat import Matcher
from app.vision import Finder, Online, Resting


TOOK: list[float] = []  # without the waiting between photos


def look(f, photo: bytes) -> list[dict]:
    for wait in (20, 30, 40, 60, 0):
        try:
            t = time.time()
            found = f.find(photo)
            TOOK.append(time.time() - t)
            return found
        except Resting:
            if not wait:
                raise
            time.sleep(wait)


def main(folder: Path, save: bool, online: bool):
    f = Online() if online else Finder()
    if online:
        names = Matcher(Catalogue())
        f.match = names.ingredient
    labels = json.loads((folder / "labels.json").read_text())
    total = {"sure": [0, 0], "maybe": [0, 0]}
    rows = []
    for name, l in labels.items():
        if online and rows:
            time.sleep(21)  # the free limit is about three photos a minute
        there, skip = set(l["there"]), set(l.get("maybe_there", []))
        right, wrong = {"sure": set(), "maybe": set()}, {"sure": [], "maybe": []}
        for x in look(f, (folder / name).read_bytes()):
            k, how = set(x["ingredients"]), "sure" if x["sure"] else "maybe"
            if k & there:
                right[how] |= k & there
            elif not k & skip:
                wrong[how].append("/".join(sorted(k)))
        right["maybe"] -= right["sure"]
        for how, t in total.items():
            t[0] += len(right[how])
            t[1] += len(wrong[how])
        missed = sorted(there - right["sure"] - right["maybe"])
        rows.append({"photo": l.get("title", name), "licence": l.get("licence"), "in_photo": len(there), "missed": missed, "wrong_sure": wrong["sure"], "wrong_maybe": wrong["maybe"]})
        print(f"{name}: sure {len(right['sure'])}, maybe {len(right['maybe'])}, of {len(there)}. Missed {missed}. Wrong and sure {wrong['sure']}", flush=True)
    out = {"photos": len(rows), "things_in_photos": sum(r["in_photo"] for r in rows), **{f"{h}_{w}": t[i] for h, t in total.items() for i, w in enumerate(("right", "wrong"))},
           "seconds_each": round(sum(TOOK) / len(TOOK), 1), "peak_memory_mb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024}
    print(out)
    if save:
        Path(f"data/models/photo_{'online_' if online else ''}metrics.json").write_text(json.dumps({**out, "each": rows}, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main(Path(sys.argv[1]), "--save" in sys.argv, "--online" in sys.argv)

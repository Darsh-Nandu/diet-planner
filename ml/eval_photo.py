"""Score the photo model on a folder of photos:  uv run python -m ml.eval_photo FOLDER [--save]

FOLDER/labels.json names each photo and what is in it: {"shelf.jpg": {"there": ["onion", "egg"], "maybe_there": ["curd"]}}.
"maybe_there" is for things you are not certain about. Finding them counts as neither right nor wrong.
"""
import json
import resource
import sys
import time
from pathlib import Path

from app.vision import Finder


def main(folder: Path, save: bool):
    labels, f, t0 = json.loads((folder / "labels.json").read_text()), Finder(), time.time()
    total = {"sure": [0, 0], "maybe": [0, 0]}
    rows = []
    for name, l in labels.items():
        there, skip = set(l["there"]), set(l.get("maybe_there", []))
        right, wrong = {"sure": set(), "maybe": set()}, {"sure": [], "maybe": []}
        for x in f.find((folder / name).read_bytes()):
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
           "seconds_each": round((time.time() - t0) / len(rows), 1), "peak_memory_mb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024}
    print(out)
    if save:
        Path("data/models/photo_metrics.json").write_text(json.dumps({**out, "each": rows}, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main(Path(sys.argv[1]), "--save" in sys.argv)

import csv
import json
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "twiggy_genie_v1"


def read(name):
    return json.loads((root / (name + ".json")).read_text(encoding="utf8"))


restaurants, dishes, intents = map(read, ("restaurants", "dishes", "intents"))
for name, rows, prefix, width, size in [
    ("restaurants", restaurants, "R", 3, 120),
    ("dishes", dishes, "D", 4, 3000),
]:
    assert len(rows) == size
    assert {x["id"] for x in rows} == {prefix + str(i).zfill(width) for i in range(1, size + 1)}
    with (root / (name + ".csv")).open(encoding="utf8", newline="") as f:
        for row, copy in zip(rows, csv.DictReader(f), strict=True):
            assert row.keys() == copy.keys()
            for key, value in row.items():
                expected = ";".join(value) if isinstance(value, list) else str(value)
                assert expected.lower() == copy[key].lower(), (row["id"], key)

assert Counter(d["restaurant_id"] for d in dishes) == {r["id"]: 25 for r in restaurants}
assert len(intents) == 40 and {i["id"] for i in intents} == set(range(1, 41))
assert all(i["profile"] and i["text"] and i["expect"] for i in intents)
for rows, key in [(restaurants, "city"), (restaurants, "is_open"), (dishes, "veg_type")]:
    print(key, Counter(row[key] for row in rows))
print("Nonstandard descriptions", [r["id"] for r in restaurants if not r["description"].endswith("cooked fresh.")])
print("Intent checks", Counter(k for i in intents for k in i["expect"]))

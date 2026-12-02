"""Independent fixture oracle: pip install nrbf==0.1.2, then run this script."""
import gzip
import json
import struct
import sys
from pathlib import Path

import nrbf

ROOT = Path(__file__).resolve().parents[1]


def expectations(path):
    payload = gzip.decompress(path.read_bytes()[24:])
    parser = nrbf.NRBFParser(payload)
    previous = sys.getrecursionlimit()
    sys.setrecursionlimit(20000)
    try:
        try:
            parser.parse()
        except RecursionError:
            pass
    finally:
        sys.setrecursionlimit(previous)
    objects = parser.objects

    def deref(value):
        seen = set()
        while isinstance(value, dict) and set(value) == {"__ref__"}:
            oid = value["__ref__"]
            if oid in seen:
                raise ValueError("Reference cycle")
            seen.add(oid)
            value = objects[oid]
        return value

    player = deref(objects[1]["TG:PC"])
    inventory = deref(player["C1:B"])
    items = []
    for slot in range(inventory["IC:I:Count"]):
        item = deref(inventory[f"IC:I:{slot}"])
        definition = deref(item["II:DP"])
        for _ in range(8):
            if isinstance(definition, str):
                datafile = definition
                break
            if definition.get("I:N"):
                datafile = "custom:" + definition["__class__"]
                break
            definition = deref(definition.get("LIDP:P", definition.get("IIDP:D")))
        else:
            raise ValueError("Unmapped definition")
        items.append({"slot": slot, "path": datafile, "stack": item.get("II:S"),
                      "quality": item.get("CII:QL"), "durability": item.get("II:D"),
                      "battery": item.get("II:B")})

    wrapper = deref(objects[1]["TG:F"])
    faction_state = deref(wrapper["FSW:FS"])
    data = bytes(deref(faction_state["FS1:D"]))
    pos = 0

    def integer():
        nonlocal pos
        value = struct.unpack_from("<i", data, pos)[0]
        pos += 4
        return value

    def string():
        nonlocal pos
        length = shift = 0
        while True:
            b = data[pos]
            pos += 1
            length += (b & 127) << shift
            if b < 128:
                break
            shift += 7
        value = data[pos:pos + length].decode("utf-8")
        pos += length
        return value

    rows = []
    for _ in range(integer()):
        faction_id, repeated, name = string(), string(), string()
        assert faction_id == repeated
        pos += 19
        for _ in range(integer()):
            target = string()
            offset = pos
            value, extra = integer(), integer()
            if target == "player":
                rows.append({"id": faction_id, "name": name, "value": value,
                             "extra": extra, "relativeOffset": offset})
        assert data[pos] in (0, 1)
        pos += 1
    assert pos == len(data)
    return {"items": items}, rows


for fixture in ["assault", "jetski"]:
    items, factions = expectations(ROOT / "tests/fixtures" / f"{fixture}_global.dat")
    for suffix, value in [("extended", items), ("factions", factions)]:
        (ROOT / "tests/fixtures" / f"{fixture}-{suffix}.json").write_text(
            json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{fixture}: {len(items['items'])} items, {len(factions)} player relations")

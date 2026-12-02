"""Reproduce short UI names from a locally supplied C patch; never bundle the patch."""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
knowledge = Path(sys.argv[1])


def entries(name):
    text = (knowledge / name).read_text(encoding="utf-8-sig")
    return {key: value.strip() for key, value in re.findall(r"^::([^\n]+)\n(.*?)(?=^::|\Z)", text, re.M | re.S)}


enums = entries("enums.txt")
feats = entries("featnames.txt")
labels = {}
for key, value in enums.items():
    if key.startswith(("BaseAbilityEnum.", "SkillEnum.")):
        labels[key.split(".", 1)[1]] = re.sub(r"\([^)]*\)", "", value).strip()
ids = json.loads((root / "src/data/feat_ids.json").read_text())
labels = {key: value for key, value in labels.items() if key not in ("HeavyGuns", "ThoughtControl", "TemporalManipulation")}
labels.update({name: feats.get(name, name) for name in ids})
labels.update({"Increased Base Ability": "基础属性提升（暂译）", "Rearm": "重新布置（暂译）", "Shadow Tricks": "暗影诡术（暂译）", "Shroomhead": "蘑菇脑袋（暂译）"})
(root / "src/data/zh.json").write_text(json.dumps(labels, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Updated {len(labels)} short UI names.")

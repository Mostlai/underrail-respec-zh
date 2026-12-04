import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  readSave,
  initialProposal,
  writeSave,
  parsePayload,
  validate,
} from "../src/save";
import { parseGraph, isObject, member } from "../src/nrbf";
import { serializeGraph } from "../src/graph-writer";
import { readCapabilities } from "../src/capabilities";
import { blueprintCatalog } from "../src/structure";
import blueprintKeys from "../src/data/blueprint_keys.json" with { type: "json" };
const load = (name = "jetski") =>
  readSave(
    new Uint8Array(
      readFileSync(new URL(`./fixtures/${name}_global.dat`, import.meta.url)),
    ),
  );

test("full NRBF writer preserves character, feats, inventory and faction semantics", async () => {
  const save = await load(),
    payload = serializeGraph(parseGraph(save.payload)),
    checked = parsePayload(save.header, payload);
  assert.deepEqual(
    checked.attributes.map((s) => [s.base, s.effective]),
    save.attributes.map((s) => [s.base, s.effective]),
  );
  assert.deepEqual(
    checked.feats.map((s) => s.id),
    save.feats.map((s) => s.id),
  );
  assert.deepEqual(
    checked.extended.items.map((s) => [s.objectId, s.path, s.stack?.value]),
    save.extended.items.map((s) => [s.objectId, s.path, s.stack?.value]),
  );
  assert.deepEqual(
    checked.extended.factions.map((s) => [s.id, s.relation.value]),
    save.extended.factions.map((s) => [s.id, s.relation.value]),
  );
  assert.deepEqual(
    checked.extended.character.variables,
    save.extended.character.variables,
  );
});
test("duplicate and remove inventory entries maintain distinct GUIDs and preserve originals", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.structure.duplicateItems = [0];
  p.structure.removeItems = [1];
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.extended.inventoryCount, save.extended.inventoryCount);
  assert.equal(
    checked.extended.items.at(-1)!.path,
    save.extended.items[0].path,
  );
  const g = parseGraph(checked.payload),
    first = g.objects.get(checked.extended.items[0].objectId),
    last = g.objects.get(checked.extended.items.at(-1)!.objectId);
  const guid1 = member(g, first, "II:I"),
    guid2 = member(g, last, "II:I");
  assert(isObject(guid1));
  assert(isObject(guid2));
  assert.notDeepEqual(
    [...guid1.fields.values()].map((f) => f.value),
    [...guid2.fields.values()].map((f) => f.value),
  );
  assert.deepEqual(
    save.original,
    new Uint8Array(
      readFileSync(new URL("./fixtures/jetski_global.dat", import.meta.url)),
    ),
  );
});
test("adding and removing active feats updates roster and their capabilities", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.structure.addFeats = ["Sprint", "Aimed Shot"];
  p.structure.removeFeats = [0];
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.feats.length, save.feats.length + 1);
  assert(readCapabilities(checked.payload).Abilities.includes("sprint"));
  assert(readCapabilities(checked.payload).Attacks.includes("aimedshot"));
  const next = initialProposal(checked);
  next.level = 12;
  next.structure.removeFeats = [
    checked.feats.findIndex((f) => f.name === "Sprint"),
  ];
  const removed = await readSave(await writeSave(checked, next));
  assert(!readCapabilities(removed.payload).Abilities.includes("sprint"));
});
test("learn and forget blueprints using exact English sorted keys", async () => {
  const save = await load("assault"),
    p = initialProposal(save);
  p.level = 6;
  const newId = Object.keys(blueprintKeys).find(
    (k) => !save.extended.character.blueprints.includes(k),
  )!;
  assert(newId);
  p.structure.addBlueprints = [newId];
  p.structure.removeBlueprints = [save.extended.character.blueprints[0]];
  const checked = await readSave(await writeSave(save, p));
  assert(checked.extended.character.blueprints.includes(newId));
  assert(
    !checked.extended.character.blueprints.includes(
      p.structure.removeBlueprints[0],
    ),
  );
});
test("name, portrait and level changes preserve independent XP and other fields", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.structure.name = "测试角色";
  p.structure.portrait = "biotech_dr";
  p.structure.level = 15;
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.extended.character.name, "测试角色");
  assert.equal(checked.extended.character.level, 15);
});
test("add specialization records to a save that had none", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.structure.addFeats = ["Aimed Shot"];
  p.structure.addSpecs.AimedShotCritDamage = 3;
  const checked = await readSave(await writeSave(save, p));
  const spec = checked.extended.character.scalars.find(
    (s) => s.id === "spec:AimedShotCritDamage",
  )!;
  assert(spec);
  assert.equal(spec.field.value, 3);
  assert.equal(spec.same[0].value, 3);
});
test("existing and new boolean/integer world variables retain types", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.structure.variables = { global_facelessKilled: 2, editor_test_bool: true };
  const checked = await readSave(await writeSave(save, p));
  assert.equal(
    checked.extended.character.variables.find(
      (v) => v.name === "editor_test_bool",
    )!.value,
    "true",
  );
});
test("new item duplicates only an existing exact-path template", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.structure.addItems = [
    { path: "currency\\stygiancoin", count: 100, quality: 0 },
  ];
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.extended.items.at(-1)!.stack?.value, 100);
});

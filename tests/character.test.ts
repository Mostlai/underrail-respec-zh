import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSave, writeSave, initialProposal } from "../src/save";
import {
  parseGraph,
  member,
  isObject,
  isArray,
  type NObject,
} from "../src/nrbf";
import { readCharacter } from "../src/character";
import { relationLabel, extraFields } from "../src/extended";

const load = (name = "jetski") =>
  readSave(
    new Uint8Array(
      readFileSync(new URL(`./fixtures/${name}_global.dat`, import.meta.url)),
    ),
  );
test("character values and collection counts match independently decoded fixture values", async () => {
  for (const [name, xp, hp, oddities] of [
    ["assault", 253, 290, 14],
    ["jetski", 22553, 425, 40],
  ] as const) {
    const save = await load(name),
      c = save.extended.character;
    assert.equal(c.scalars.find((s) => s.id === "PC1:E")!.field.value, xp);
    assert.equal(c.scalars.find((s) => s.id === "health")!.field.value, hp);
    assert.equal(
      c.scalars.filter((s) => s.group === "oddities").length,
      oddities,
    );
    assert(c.blueprints.length);
    assert(c.variables.length);
  }
});
test("XP, free point counters, health, oddities and personal attitudes round-trip together", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.extra.scalars["PC1:E"] = 30000;
  p.extra.scalars["PC1:BAPC"] = 3;
  p.extra.scalars["PC1:SPC"] = 80;
  p.extra.scalars["PC1:FC"] = 1;
  p.extra.scalars["PC1:SP"] = 5;
  p.extra.scalars.health = 100.5;
  p.extra.scalars["oddity:Oddity.RathoundEar"] = 0;
  const attitude = save.extended.character.scalars.find(
    (s) => s.group === "attitudes",
  )!;
  assert(attitude);
  p.extra.scalars[attitude.id] = 4;
  const checked = await readSave(await writeSave(save, p));
  for (const [id, value] of Object.entries(p.extra.scalars))
    assert.equal(
      checked.extended.character.scalars.find((s) => s.id === id)!.field.value,
      value,
    );
  assert.deepEqual(
    checked.extended.character.blueprints,
    save.extended.character.blueprints,
  );
  assert.deepEqual(
    checked.extended.character.variables,
    save.extended.character.variables,
  );
  const allowed = new Set<number>();
  for (const id of Object.keys(p.extra.scalars)) {
    const f = extraFields(save.extended).scalars.get(id)!;
    for (let at = f.offset; at < f.offset + (f.type === 6 ? 8 : 4); at++)
      allowed.add(at);
  }
  save.payload.forEach((v, at) => {
    if (!allowed.has(at)) assert.equal(checked.payload[at], v);
  });
});
test("durability and battery changes preserve float encoding and physical bounds", async () => {
  const save = await load(),
    p = initialProposal(save);
  const item = save.extended.items.find(
      (i) => i.durabilityField && i.durability! > 0,
    )!,
    powered = save.extended.items.find((i) => i.batteryField)!;
  assert(item);
  assert(powered);
  p.extra.durability[item.slot] = 0;
  p.extra.batteries[powered.slot] = powered.batteryField!.max;
  const checked = await readSave(await writeSave(save, p));
  assert.equal(
    checked.extended.items.find((i) => i.slot === item.slot)!.durability,
    0,
  );
  assert.equal(
    checked.extended.items.find((i) => i.slot === powered.slot)!.battery,
    powered.batteryField!.max,
  );
  p.extra.batteries[powered.slot] = powered.batteryField!.max + 1;
  await assert.rejects(writeSave(save, p));
});
test("invalid scalar values are blocked even with all feat and skill checks unlocked", async () => {
  const save = await load();
  for (const [id, value] of [
    ["PC1:E", -1],
    ["PC1:FC", 0.1],
    ["health", 1000000],
    ["health", NaN],
    ["PC1:SP", Infinity],
    ["absent", 1],
  ] as const) {
    const p = initialProposal(save);
    p.extra.scalars[id] = value;
    await assert.rejects(
      writeSave(save, p, { unlockFeats: true, unlockSkills: true }),
    );
  }
});
test("specialization mirror fields are mapped together and use catalog limits", async () => {
  const source = await load(),
    graph = parseGraph(source.payload),
    pc = member(graph, graph.root, "TG:PC");
  assert(isObject(pc));
  const fields = new Map(pc.fields);
  fields.set("C1:SPC:Count", { value: 1, offset: 0 });
  fields.set("C1:SPC:0:Key", { value: "AimedShotCritDamage", offset: 0 });
  fields.set("C1:SPC:0:Value", { value: { ref: 999999 }, offset: 0 });
  const mock: NObject = {
    id: 999999,
    name: "SNF",
    fields: new Map([
      ["SNF:V", { value: 3, offset: 1, type: 8 }],
      ["SNF:M", { value: 3, offset: 5, type: 8 }],
    ]),
  };
  graph.objects.set(pc.id, { ...pc, fields });
  graph.objects.set(mock.id, mock);
  const spec = readCharacter(graph).scalars.find((s) => s.group === "specs")!;
  assert.equal(spec.field.max, 10);
  assert.equal(spec.field.offset, 1);
  assert.equal(spec.same[0].offset, 5);
});
test("faction labels and full enum range follow the game values", async () => {
  assert.equal(relationLabel(0), "敌对");
  assert.equal(relationLabel(2), "中立");
  assert.equal(relationLabel(4), "同盟");
  const save = await load(),
    p = initialProposal(save);
  p.extra.relations.campHathor = 4;
  const checked = await readSave(await writeSave(save, p));
  assert.equal(
    checked.extended.factions.find((f) => f.id === "campHathor")!.relation
      .value,
    4,
  );
});
test("faction metadata with optional float is accepted without shifting relation boundaries incorrectly", async () => {
  const source = await load(),
    graph = parseGraph(source.payload),
    fs = member(graph, member(graph, graph.root, "TG:F"), "FSW:FS"),
    data = member(graph, fs, "FS1:D");
  assert(isArray(data));
  // Insert the optional float into the first record and update only the byte-array length.
  const at = data.offset + 4;
  let p = at;
  for (let i = 0; i < 3; i++) p += 1 + source.payload[p];
  const hasFloat = p + 18,
    bytes = new Uint8Array(source.payload.length + 4);
  bytes.set(source.payload.subarray(0, hasFloat + 1));
  bytes[hasFloat] = 1;
  new DataView(bytes.buffer).setFloat32(hasFloat + 1, 1.5, true);
  bytes.set(source.payload.subarray(hasFloat + 1), hasFloat + 5);
  new DataView(bytes.buffer).setInt32(
    data.offset - 5,
    data.values.length + 4,
    true,
  );
  const { readExtended } = await import("../src/extended");
  const extra = readExtended(bytes);
  assert.deepEqual(extra.errors, []);
  assert.equal(extra.factionCount, 271);
  assert.equal(extra.factions.length, 222);
});

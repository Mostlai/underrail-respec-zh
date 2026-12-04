import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readSave, writeSave, initialProposal, validate } from "../src/save";
import { extraFields, readExtended } from "../src/extended";
import { isArray, member, parseGraph } from "../src/nrbf";

const fixture = (name = "jetski") =>
  new Uint8Array(
    readFileSync(new URL(`./fixtures/${name}_global.dat`, import.meta.url)),
  );
const load = (name = "jetski") => readSave(fixture(name));
const expected = (name: string, suffix: string) =>
  JSON.parse(
    readFileSync(
      new URL(`./fixtures/${name}-${suffix}.json`, import.meta.url),
      "utf8",
    ),
  );

for (const name of ["jetski", "assault"]) {
  test(`${name}: inventory matches upstream Python object graph, including primitive offsets`, async () => {
    const save = await load(name),
      items = expected(name, "extended").items;
    assert.deepEqual(save.extended.errors, []);
    assert.equal(save.extended.inventoryCount, name === "jetski" ? 114 : 121);
    assert.equal(save.extended.items.length, items.length);
    save.extended.items.forEach((item, i) => {
      const expected = items[i];
      assert.equal(item.slot, expected.slot);
      assert.equal(item.path, expected.path);
      assert.equal(item.stack?.value, expected.stack);
      assert.equal(item.quality?.value ?? null, expected.quality);
      assert.equal(item.durability, expected.durability);
      assert.equal(item.battery, expected.battery);
      if (item.stack)
        assert.equal(
          new DataView(save.payload.buffer).getInt32(item.stack.offset, true),
          expected.stack,
        );
    });
  });
  test(`${name}: all faction records are framed and bounded within FS1:D`, async () => {
    const save = await load(name),
      rows = expected(name, "factions"),
      graph = parseGraph(save.payload);
    const fs = member(graph, member(graph, graph.root, "TG:F"), "FSW:FS"),
      data = member(graph, fs, "FS1:D");
    assert(isArray(data));
    assert.equal(save.extended.factionCount, 271);
    assert.equal(save.extended.factions.length, 222);
    assert.deepEqual(
      save.extended.factions.map((f) => ({
        id: f.id,
        name: f.name,
        value: f.relation.value,
        extra: f.extra,
        relativeOffset: f.relation.offset - data.offset,
      })),
      rows,
    );
  });
  test(`${name}: editing quantity, quality and faction changes only selected int32 fields`, async () => {
    const save = await load(name),
      proposal = initialProposal(save);
    const component = save.extended.items.find(
      (i) => i.quality && i.quality.value > 0,
    )!;
    if (name === "assault") assert(component);
    proposal.extra.stacks["0"] = 5000;
    if (component) proposal.extra.qualities[String(component.slot)] = 150;
    proposal.extra.relations.campHathor = 0;
    assert.deepEqual(validate(save, proposal), []);
    const result = await readSave(await writeSave(save, proposal));
    const allowed = new Set<number>();
    [
      save.extended.items[0].stack!,
      ...(component ? [component.quality!] : []),
      save.extended.factions.find((f) => f.id === "campHathor")!.relation,
    ].forEach((f) => {
      for (let i = f.offset; i < f.offset + 4; i++) allowed.add(i);
    });
    assert.equal(result.payload.length, save.payload.length);
    save.payload.forEach((v, i) => {
      if (!allowed.has(i))
        assert.equal(result.payload[i], v, `unexpected mutation at ${i}`);
    });
    assert.equal(result.extended.items[0].stack!.value, 5000);
    if (component)
      assert.equal(
        result.extended.items.find((i) => i.slot === component.slot)!.quality!
          .value,
        150,
      );
    assert.equal(
      result.extended.factions.find((f) => f.id === "campHathor")!.relation
        .value,
      0,
    );
    assert.deepEqual(save.original, fixture(name));
  });
}

test("variable-length feat replacement and extra edits can be exported together", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.feats[save.feats.findIndex((f) => f.name === "Fast Metabolism")] =
    "Conditioning";
  p.extra.stacks["0"] = 4000;
  p.extra.relations.campHathor = 1;
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.extended.items[0].stack!.value, 4000);
  assert.equal(
    checked.extended.factions.find((f) => f.id === "campHathor")!.relation
      .value,
    1,
  );
  assert(checked.feats.some((f) => f.name === "Conditioning"));
});

test("bad quantities, qualities, faction codes and unknown IDs cannot be exported", async () => {
  const save = await load("assault"),
    component = save.extended.items.find(
      (i) => i.quality && i.quality.value > 0,
    )!;
  for (const [kind, id, value] of [
    ["stacks", "0", 0],
    ["stacks", "0", 1.5],
    ["stacks", "0", NaN],
    ["stacks", "0", 1000000],
    ["stacks", "99999", 5],
    ["qualities", String(component.slot), 1000],
    ["relations", "campHathor", -1],
    ["relations", "campHathor", 5],
    ["relations", "nonexistent", 2],
    ["relations", "playerHouse", 2],
  ] as const) {
    const p = initialProposal(save);
    p.extra[kind][id] = value;
    assert(validate(save, p).length > 0);
    await assert.rejects(writeSave(save, p));
  }
  const noQuality = save.extended.items.find((i) => i.quality?.value === 0)!;
  const p = initialProposal(save);
  p.extra.qualities[noQuality.slot] = 100;
  await assert.rejects(writeSave(save, p), /没有有效品质/);
});

test("changing character stats along with inventory still requires level and point validation", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.extra.stacks["0"] = 5000;
  p.level = 0;
  p.attributes[0]--;
  p.attributes[1]++;
  assert(validate(save, p).some((e) => e.includes("等级")));
  p.level = 12;
  assert.deepEqual(validate(save, p), []);
  p.attributes[0]++;
  assert(validate(save, p).some((e) => e.includes("总数")));
});

test("faction count, truncation and malformed tables fail independently of inventory", async () => {
  const save = await load(),
    graph = parseGraph(save.payload);
  const fs = member(graph, member(graph, graph.root, "TG:F"), "FSW:FS"),
    bytes = member(graph, fs, "FS1:D");
  assert(isArray(bytes));
  for (const mutate of [
    (p: Uint8Array) => new DataView(p.buffer).setInt32(bytes.offset, 272, true),
    (p: Uint8Array) => {
      p[bytes.offset + bytes.values.length - 1] = 255;
    },
    (p: Uint8Array) => {
      p[bytes.offset + 4] = 255;
    },
  ]) {
    const payload = save.payload.slice();
    mutate(payload);
    const extra = readExtended(payload);
    assert.equal(extra.factions.length, 0);
    assert.equal(extra.items.length, save.extended.items.length);
    assert(extra.errors.some((e) => e.startsWith("阵营")));
  }
});

test("NRBF corruption disables extended editing without guessing offsets", async () => {
  const original = gunzipSync(fixture().slice(24));
  for (const payload of [
    new Uint8Array(5),
    original.subarray(0, 100),
    new Uint8Array([0, ...new Uint8Array(16), 255]),
  ]) {
    assert.throws(() => parseGraph(payload));
    const extra = readExtended(payload);
    assert.deepEqual(extra.items, []);
    assert.deepEqual(extra.factions, []);
    assert(extra.errors.length);
  }
});

test("unmodified unknown and special faction codes are preserved", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.extra.stacks["0"] = 4000;
  const checked = await readSave(await writeSave(save, p));
  assert.deepEqual(checked.extended.factions, save.extended.factions);
  const fields = extraFields(save.extended);
  assert(!fields.relations.has("playerHouse"));
});

test("item labels use actual wiki page titles rather than nested infobox captions", async () => {
  const save = await load("assault");
  assert.equal(save.extended.items[0].name, "南门站信用点");
  assert.equal(save.extended.items.find((i) => i.slot === 40)!.name, "鼠犬皮");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSave, initialProposal, writeSave } from "../src/save";
import { parseGraph, type NObject } from "../src/nrbf";
import { setMember } from "../src/graph-writer";
import {
  gameItems,
  importItem,
  gameBlueprints,
  importKnowledge,
} from "../src/game-data";

const load = () =>
  readSave(
    new Uint8Array(
      readFileSync(new URL("./fixtures/assault_global.dat", import.meta.url)),
    ),
  );
test("locally imported item templates enable new paths with actual game stack limits", async () => {
  const source = await load(),
    graph = parseGraph(source.payload);
  const object: NObject = {
    id: 900000,
    name: "CI",
    fields: new Map(),
    schema: { library: 2, types: new Map(), extra: new Map() },
  };
  graph.objects.set(object.id, object);
  graph.root = { ref: object.id };
  for (const [name, value, type] of [
    ["I:N", "Synthetic Component", undefined],
    ["I:MS", 25, 8],
    ["I:MB", 0, 8],
    ["I:L", 0, 8],
    ["CI:AVPQ", 2, 6],
  ] as const)
    setMember(object, name, value, type);
  const item = importItem("data/rules/items/components/test_only.item", graph);
  assert.equal(item.maxStack, 25);
  const p = initialProposal(source);
  p.structure.addItems = [
    { path: "components\\test_only", count: 10, quality: 150 },
  ];
  const checked = await readSave(await writeSave(source, p));
  assert.equal(checked.extended.items.at(-1)!.path, "components\\test_only");
  assert.equal(checked.extended.items.at(-1)!.quality!.value, 150);
  p.structure.addItems[0].count = 26;
  await assert.rejects(writeSave(source, p), /游戏上限/);
  gameItems.clear();
});
test("knowledge import exposes exact blueprint names for sorted insertion", async () => {
  const source = await load(),
    graph = parseGraph(source.payload),
    object: NObject = {
      id: 900001,
      name: "KI",
      fields: new Map(),
      schema: { library: 2, types: new Map(), extra: new Map() },
    };
  graph.objects.set(object.id, object);
  graph.root = { ref: object.id };
  setMember(object, "KI:S:Count", 1, 8);
  setMember(object, "KI:S:0:Key", "testblueprint_name");
  setMember(object, "KI:S:0:Value", "Test Blueprint");
  importKnowledge("itemblueprints", graph);
  assert.equal(gameBlueprints.get("testblueprint"), "Test Blueprint");
  const p = initialProposal(source);
  p.structure.addBlueprints = ["testblueprint"];
  const checked = await readSave(await writeSave(source, p));
  assert(checked.extended.character.blueprints.includes("testblueprint"));
  gameBlueprints.clear();
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSave } from "../src/save";
import { parseGraph, isObject, member, type NObject } from "../src/nrbf";
import {
  itemStats,
  equippedStats,
  statsFromDefinition,
  detectBuilds,
} from "../src/item-stats";
import { setMember } from "../src/graph-writer";
import {
  project,
  importWorld,
  world,
  importLocations,
} from "../src/world-data";
import { portraitCrop } from "../src/portrait-ui";
const load = () =>
  readSave(
    new Uint8Array(
      readFileSync(new URL("./fixtures/jetski_global.dat", import.meta.url)),
    ),
  );
test("crafted item definitions expose readable armor and weapon comparisons", async () => {
  const save = await load(),
    graph = parseGraph(save.payload),
    equipped = equippedStats(save, graph);
  assert(equipped.length > 0);
  const items = save.extended.items
    .map((i) => itemStats(graph, graph.objects.get(i.objectId), {}))
    .filter(Boolean);
  assert(items.length > 0);
  assert(items.every((i) => Number.isFinite(i!.values.weight)));
  const build = detectBuilds(save, equipped);
  assert.equal(build.length, 14);
  assert(build[0].score >= build.at(-1)!.score);
});
test("weapon comparison computes damage per AP and skill scaling", async () => {
  const source = await load(),
    graph = parseGraph(source.payload);
  const weapon: NObject = {
    id: 900001,
    name: "WI",
    fields: new Map(),
    schema: { types: new Map(), extra: new Map(), library: 2 },
  };
  const damage: NObject = {
    id: 900002,
    name: "DR",
    fields: new Map(),
    schema: { types: new Map(), extra: new Map(), library: 2 },
  };
  graph.objects.set(weapon.id, weapon);
  graph.objects.set(damage.id, damage);
  for (const [k, v] of [
    ["L", 10],
    ["U", 20],
    ["T", 0],
  ] as const)
    setMember(damage, k, v, 8);
  for (const [k, v] of [
    ["WI:WT", 2],
    ["WI:D:Count", 1],
    ["WI:AP", 25],
    ["WI:EB", 3],
  ] as const)
    setMember(weapon, k, v, 8);
  setMember(weapon, "WI:D:0", { ref: damage.id });
  const stats = statsFromDefinition(graph, weapon, "Test Rifle", "test", {
    Guns: 100,
  });
  assert.equal(stats.values.damage, 45);
  assert.equal(stats.values.perAP, 1.8);
  assert(Math.abs(stats.values.yourPerAP - 3.06) < 1e-10);
});
test("world projection and imported map preserve entity coordinates", async () => {
  assert.deepEqual(project({ x: 2, y: 1, z: 0 }), { x: 50, y: 75 });
  const save = await load(),
    graph = parseGraph(save.payload);
  const root: NObject = {
    id: 900003,
    name: "ZMEA",
    fields: new Map(),
    schema: { types: new Map(), extra: new Map(), library: 2 },
  };
  setMember(root, "ZMEA:R:Count", 1, 8);
  setMember(root, "ZMEA:R:0", "test_zone");
  setMember(root, "ZMEA:CN", "Test Zone");
  graph.objects.set(root.id, root);
  assert.equal(importWorld(graph), 1);
  assert.equal(world.zones[0].ids[0], "test_zone");
  assert(importLocations(graph, "test_zone_l1.uzl") > 0);
  world.zones = [];
  world.links = [];
  world.locations = [];
});
test("portrait center crop uses the shorter dimension", () => {
  assert.deepEqual(portraitCrop(400, 200), { x: 100, y: 0, size: 200 });
  assert.deepEqual(portraitCrop(100, 300), { x: 0, y: 100, size: 100 });
  assert.throws(() => portraitCrop(0, 100));
});

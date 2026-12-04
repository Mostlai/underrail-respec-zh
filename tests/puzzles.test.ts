import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decipher,
  parseIntervals,
  codeParts,
  addReagent,
  parseReagents,
  solveMutagen,
  phoneButtons,
} from "../src/puzzles";
import {
  facelessVerdict,
  checkpointChanges,
  skipMindreadingChanges,
} from "../src/faction-tools";

test("note cipher intervals, aliases, corrupt and missing octave digits are handled", () => {
  assert.deepEqual(
    parseIntervals("major sixth, perfect fourth, major seventh"),
    [9, 5, 11],
  );
  assert.equal(decipher("C D E", "135111", [0, 0, 0]), "a c e");
  assert.equal(decipher("C C C", "1351?*", [0, 0, 0]), "a * *");
  assert.equal(decipher("C C", "1351", [0, 0, 0]), "a ¿");
  assert.deepEqual(codeParts("one two nine"), ["1", "2", "9"]);
  assert.throws(() => decipher("C", "bad", [1, 2, 3]));
});
test("mutagen parser follows append/remove atom order and finds shortest solution", () => {
  assert.deepEqual(addReagent(["GP", "DW"], ["-DW", "S2", "GP"]), ["GP", "S2"]);
  const reagents = parseReagents("Io-1: GP DW\nIo-2: -DW S2\nExitus-1: GP S2");
  const result = solveMutagen(["GP", "S2"], reagents);
  assert(result);
  assert.deepEqual(
    result.map((r) => r.name),
    ["Io-1", "Io-2"],
  );
  assert.deepEqual(result.at(-1)!.state, ["GP", "S2"]);
  assert.equal(solveMutagen(["ZZ"], reagents), null);
  assert.throws(() => solveMutagen(["GP", "S2"], reagents, 12, 1), /上限/);
});
test("phone mapping validates a real permutation", () => {
  assert.deepEqual(phoneButtons("314", [3, 1, 4, 2, 6, 5]), [
    "红色十字",
    "红色鼠犬",
    "绿色盾牌",
  ]);
  assert.throws(() => phoneButtons("1", [1, 1, 2, 3, 4, 5]));
  assert.throws(() => phoneButtons("0", [1, 2, 3, 4, 5, 6]));
});
test("faceless score matches recon, rescue, kill thresholds and high-TC penalty bypass", () => {
  const flags: Record<string, boolean | number> = {
    quest_fo_facelessRecon_finished: true,
    npc_rcmindreader_removed: true,
    npc_cc16_faceless_released: true,
  };
  const get = (k: string) => flags[k];
  assert.equal(facelessVerdict(get, () => undefined).score, 3);
  flags.global_facelessKilled = 11;
  assert.equal(facelessVerdict(get, () => undefined).score, -5);
  flags.loc_dc_flo_mindreading_passedHighTC = true;
  assert.equal(facelessVerdict(get, () => undefined).score, 3);
  assert.equal(
    skipMindreadingChanges(get, () => undefined).loc_dc_flo_attitudeCalculation,
    3,
  );
  assert.deepEqual(checkpointChanges("allowed"), {
    faction_faceless_allowPassCaves: true,
    faction_faceless_forbiddenPassCaves: false,
    dc_checkpointGuard_met: true,
  });
});

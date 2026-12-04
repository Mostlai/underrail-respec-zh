import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  readSave,
  writeSave,
  initialProposal,
  validate,
  parsePayload,
  FEAT_IDS,
} from "../src/save";
import { readCapabilities } from "../src/capabilities";
import { parseGraph, member, isObject } from "../src/nrbf";
import {
  concat,
  int32,
  reference,
  stringRecord,
  patchPayload,
  fieldPatch,
} from "../src/patches";

const load = () =>
  readSave(
    new Uint8Array(
      readFileSync(new URL("./fixtures/jetski_global.dat", import.meta.url)),
    ),
  );
test("active feat replacement adds granted ability and removes it when replaced with a passive feat", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  const slot = save.feats.findIndex((f) => f.name === "Fast Metabolism");
  p.feats[slot] = "Sprint";
  assert.deepEqual(validate(save, p), []);
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.feats[slot].id, FEAT_IDS.Sprint);
  assert.deepEqual(readCapabilities(checked.payload).Abilities, [
    "stealthmode",
    "pickpocket",
    "lock",
    "sprint",
  ]);
  const next = initialProposal(checked);
  next.level = 12;
  next.feats[slot] = "Conditioning";
  const removed = await readSave(await writeSave(checked, next));
  assert.deepEqual(
    readCapabilities(removed.payload),
    readCapabilities(save.payload),
  );
});
test("attack granted by Aimed Shot is inserted without dropping existing attacks", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.feats[0] = "Aimed Shot";
  const checked = await readSave(await writeSave(save, p));
  assert(readCapabilities(checked.payload).Attacks.includes("aimedshot"));
  assert(readCapabilities(checked.payload).Attacks.includes("autoattack"));
  assert(readCapabilities(checked.payload).Attacks.includes("burst"));
});
test("unlockFeats skips prerequisites but preserves binary and duplicate checks", async () => {
  const save = await load(),
    p = initialProposal(save);
  p.level = 12;
  p.feats[0] = "Blitz";
  assert(validate(save, p).some((e) => e.includes("前置条件")));
  assert.deepEqual(validate(save, p, { unlockFeats: true }), []);
  const checked = await readSave(
    await writeSave(save, p, { unlockFeats: true }),
  );
  assert(readCapabilities(checked.payload).Abilities.includes("blitz"));
  p.feats[0] = p.feats[1];
  await assert.rejects(writeSave(save, p, { unlockFeats: true }), /重复/);
  p.feats[0] = "Psi Empathy";
  await assert.rejects(writeSave(save, p, { unlockFeats: true }));
  p.feats[0] = "not_a_feat";
  await assert.rejects(writeSave(save, p, { unlockFeats: true }));
});
test("repairAbilities restores missing abilities in saves edited by the old writer", async () => {
  const source = await load(),
    g = parseGraph(source.payload),
    pc = member(g, g.root, "TG:PC"),
    owner = member(g, pc, "C1:F");
  const record = member(g, owner, "F:F:0");
  assert(isObject(record));
  const payload = patchPayload(source.payload, [
    fieldPatch(
      record.fields.get("FR:FTN")!,
      stringRecord(200000, FEAT_IDS.Sprint),
    ),
  ]);
  const save = parsePayload(source.header, payload),
    p = initialProposal(save);
  p.level = 12;
  assert(!readCapabilities(save.payload).Abilities.includes("sprint"));
  const checked = await readSave(
    await writeSave(save, p, { repairAbilities: true }),
  );
  assert(readCapabilities(checked.payload).Abilities.includes("sprint"));
  const next = initialProposal(checked);
  next.level = 12;
  const again = await readSave(
    await writeSave(checked, next, { repairAbilities: true }),
  );
  assert.deepEqual(again.payload, checked.payload);
});
test("replacing a shared string reference does not mutate other references", async () => {
  const source = await load(),
    graph = parseGraph(source.payload),
    owner = member(graph, member(graph, graph.root, "TG:PC"), "C1:F"),
    record = member(graph, owner, "F:F:0");
  assert(isObject(record));
  const patches = [
    fieldPatch(record.fields.get("FR:FTN")!, reference(200001)),
    {
      offset: graph.messageEnd,
      end: graph.messageEnd,
      bytes: stringRecord(200001, "fastmetabolism"),
    },
  ];
  const save = parsePayload(
    source.header,
    patchPayload(source.payload, patches),
  );
  assert.equal(save.feats[0].name, "Fast Metabolism");
  assert.equal(save.feats[0].writable, false);
  const p = initialProposal(save);
  p.level = 12;
  p.feats[0] = "Sprint";
  const checked = await readSave(await writeSave(save, p));
  assert.equal(
    parseGraph(checked.payload).objects.get(200001),
    "fastmetabolism",
  );
  assert(readCapabilities(checked.payload).Abilities.includes("sprint"));
});

test("feat unlock and ability repair do not require manually supplied level", async () => {
  const source = await load(),
    p = initialProposal(source);
  p.feats[0] = "Blitz";
  const checked = await readSave(
    await writeSave(source, p, { unlockFeats: true }),
  );
  assert(readCapabilities(checked.payload).Abilities.includes("blitz"));
  const unchanged = initialProposal(checked);
  assert.deepEqual(validate(checked, unchanged, { repairAbilities: true }), []);
});

test("inline feat strings referenced elsewhere remain defined after replacement", async () => {
  const source = await load(),
    graph = parseGraph(source.payload),
    owner = member(graph, member(graph, graph.root, "TG:PC"), "C1:F"),
    first = member(graph, owner, "F:F:0");
  assert(isObject(first));
  const field = first.fields.get("FR:FTN")!,
    oldId = new DataView(source.payload.buffer).getInt32(
      field.offset + 1,
      true,
    );
  const p = initialProposal(source);
  p.level = 12;
  p.feats[0] = "Sprint";
  const checked = await readSave(await writeSave(source, p));
  assert.equal(
    parseGraph(checked.payload).objects.get(oldId),
    "fastmetabolism",
  );
});

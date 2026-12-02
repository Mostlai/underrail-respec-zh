import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  initialProposal,
  parsePayload,
  readSave,
  writeSave,
} from "../src/save";
import { parseGraph } from "../src/nrbf";

const load = async () =>
  readSave(
    new Uint8Array(
      readFileSync(new URL("./fixtures/jetski_global.dat", import.meta.url)),
    ),
  );
function replaceId(
  payload: Uint8Array,
  offset: number,
  old: string,
  id: string,
) {
  const next = new Uint8Array(payload.length - old.length + id.length);
  next.set(payload.subarray(0, offset));
  next[offset - 1] = id.length;
  next.set(new TextEncoder().encode(id), offset);
  next.set(payload.subarray(offset + old.length), offset + id.length);
  return next;
}

test("short serialized ID o is read as Opportunist from an actual player feat slot", async () => {
  const source = await load(),
    f = source.feats.find((f) => f.name === "Fast Metabolism")!;
  const save = parsePayload(
    source.header,
    replaceId(source.payload, f.offset, f.id, "o"),
  );
  assert.equal(save.feats.length, source.feats.length);
  assert.equal(save.feats[0].name, "Opportunist");
  assert.equal(save.feats[0].id, "o");
  const proposal = initialProposal(save);
  proposal.level = 12;
  const checked = await readSave(await writeSave(save, proposal));
  assert.equal(checked.feats[0].id, "o");
});

test("unknown feat IDs remain visible, immutable, and survive respec", async () => {
  const source = await load(),
    f = source.feats.find((f) => f.name === "Fast Metabolism")!;
  const save = parsePayload(
    source.header,
    replaceId(source.payload, f.offset, f.id, "unknown_test_feat"),
  );
  assert.equal(save.feats.length, source.feats.length);
  assert.equal(save.feats[0].name, "未知专长（unknown_test_feat）");
  const p = initialProposal(save);
  p.level = 12;
  p.attributes[0]--;
  p.attributes[1]++;
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.feats[0].id, "unknown_test_feat");
  assert.equal(checked.attributes[0].base, save.attributes[0].base - 1);
  p.feats[0] = "Conditioning";
  await assert.rejects(writeSave(save, p), /特殊专长/);
});

test("legacy inferred Opportunist ID stays readable for backward compatibility", async () => {
  const source = await load(),
    f = source.feats[0];
  const save = parsePayload(
    source.header,
    replaceId(source.payload, f.offset, f.id, "opportunist"),
  );
  assert.equal(save.feats[0].name, "Opportunist");
  const p = initialProposal(save);
  p.level = 12;
  const checked = await readSave(await writeSave(save, p));
  assert.equal(checked.feats[0].id, "opportunist");
});

test("unrelated FR objects outside the player feat container are excluded", async () => {
  const source = await load(),
    feat = source.feats[0];
  const graph = parseGraph(source.payload);
  const object = [...graph.objects.values()].find(
    (v) => v && typeof v === "object" && "fields" in v && v.name === "FR",
  );
  assert(object && typeof object === "object" && "fields" in object);
  // Remove the slot reference from the player by replacing it with null and shifting that slot to another FR.
  // A slot count of one exposes exactly the first player slot despite other FR objects remaining in the graph.
  const player = [...graph.objects.values()].find(
    (v) =>
      v && typeof v === "object" && "fields" in v && v.fields.has("F:F:Count"),
  );
  assert(player && typeof player === "object" && "fields" in player);
  const data = source.payload.slice();
  new DataView(data.buffer).setInt32(
    player.fields.get("F:F:Count")!.offset,
    1,
    true,
  );
  const checked = parsePayload(source.header, data);
  assert.equal(checked.feats.length, 1);
  assert.equal(checked.feats[0].id, feat.id);
});

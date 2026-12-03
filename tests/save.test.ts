import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import expected from "./fixtures/expected.json";
import {
  ATTRS,
  SKILLS,
  MAX_FILE,
  initialProposal,
  parsePayload,
  readSave,
  validate,
  writeSave,
} from "../src/save.ts";

const fixture = (name = "jetski") =>
  new Uint8Array(
    readFileSync(new URL(`./fixtures/${name}_global.dat`, import.meta.url)),
  );
const load = (name = "jetski") => readSave(fixture(name));

for (const name of ["assault", "jetski"] as const) {
  test(`${name}: browser parser matches independent upstream Python output`, async () => {
    const save = await load(name);
    assert.deepEqual(
      save.attributes.map((s) => [s.base, s.effective]),
      expected[name].attributes,
    );
    assert.deepEqual(
      save.skills.map((s) => [s.base, s.effective]),
      expected[name].skills,
    );
    assert.equal(save.attributes.length, 7);
    assert.equal(save.skills.length, 24);
    assert(save.feats.length > 0);
  });
  test(`${name}: unchanged export preserves the entire decompressed payload and header`, async () => {
    const save = await load(name),
      proposal = initialProposal(save);
    proposal.level = name === "assault" ? 6 : 12;
    assert.deepEqual(validate(save, proposal), []);
    const output = await writeSave(save, proposal);
    assert.deepEqual(output.slice(0, 24), fixture(name).slice(0, 24));
    assert.deepEqual(
      gunzipSync(output.slice(24)),
      gunzipSync(fixture(name).slice(24)),
    );
  });
}

test("balanced attribute and skill respec changes only intended bytes and preserves bonus deltas", async () => {
  const save = await load(),
    proposal = initialProposal(save);
  proposal.level = 12;
  proposal.attributes[0]--;
  proposal.attributes[1]++;
  proposal.skills[3]--;
  proposal.skills[8]++;
  const original = save.payload.slice(),
    blob = fixture();
  const output = await writeSave(save, proposal),
    checked = await readSave(output);
  assert.deepEqual(save.payload, original);
  assert.deepEqual(save.original, blob);
  assert.deepEqual(
    checked.attributes.map((s) => s.base),
    proposal.attributes,
  );
  assert.deepEqual(
    checked.skills.map((s) => s.base),
    proposal.skills,
  );
  for (const [before, after] of [
    [save.attributes, checked.attributes],
    [save.skills, checked.skills],
  ]) {
    before.forEach((s, i) =>
      assert.equal(s.effective - s.base, after[i].effective - after[i].base),
    );
  }
  const allowed = new Set<number>();
  [
    save.attributes[0],
    save.attributes[1],
    save.skills[3],
    save.skills[8],
  ].forEach((s) => {
    for (let p = s.offset; p < s.offset + 8; p++) allowed.add(p);
  });
  original.forEach((byte, i) => {
    if (!allowed.has(i))
      assert.equal(checked.payload[i], byte, `unexpected mutation at ${i}`);
  });
});

test("changing total budgets, fractional values, NaN, caps and invalid levels blocks export", async () => {
  const save = await load();
  for (const change of [
    (p: ReturnType<typeof initialProposal>) => p.attributes[0]++,
    (p: ReturnType<typeof initialProposal>) => p.skills[8]--,
    (p: ReturnType<typeof initialProposal>) => {
      p.attributes[0] = 3.5;
    },
    (p: ReturnType<typeof initialProposal>) => {
      p.skills[0] = NaN;
    },
    (p: ReturnType<typeof initialProposal>) => {
      p.level = 1;
    },
    (p: ReturnType<typeof initialProposal>) => {
      p.level = 31;
    },
    (p: ReturnType<typeof initialProposal>) => {
      p.level = 0;
    },
  ]) {
    const proposal = initialProposal(save);
    proposal.level = 12;
    change(proposal);
    assert(validate(save, proposal).length > 0);
    await assert.rejects(writeSave(save, proposal));
  }
});

test("feat prerequisites block balanced but incompatible attribute changes", async () => {
  const save = await load(),
    proposal = initialProposal(save);
  proposal.level = 12;
  const constitution = ATTRS.indexOf("Constitution");
  proposal.attributes[constitution]--;
  proposal.attributes[0]++;
  assert(validate(save, proposal).some((e) => /前置条件/.test(e)));
});

test("different-length feat replacement round-trips without mutating original", async () => {
  const save = await load(),
    proposal = initialProposal(save);
  proposal.level = 12;
  const index = save.feats.findIndex((f) => f.id === "fastmetabolism");
  assert(index >= 0);
  proposal.feats[index] = "Conditioning";
  assert.deepEqual(validate(save, proposal), []);
  const output = await writeSave(save, proposal),
    checked = await readSave(output);
  assert(checked.feats.some((f) => f.id === "conditioning"));
  assert(!checked.feats.some((f) => f.id === "fastmetabolism"));
  assert.deepEqual(
    checked.attributes.map((s) => s.base),
    proposal.attributes,
  );
  assert.deepEqual(
    checked.skills.map((s) => s.base),
    proposal.skills,
  );
  assert.deepEqual(save.original, fixture());
  assert.equal(
    checked.payload.length,
    save.payload.length + "conditioning".length - "fastmetabolism".length,
  );
});

test("duplicate, unknown and protected feats block export", async () => {
  const save = await load();
  for (const name of [save.feats[1].name, "not_a_feat", "Hunter"]) {
    const proposal = initialProposal(save);
    proposal.level = 12;
    proposal.feats[0] = name;
    assert(validate(save, proposal).length > 0);
    await assert.rejects(writeSave(save, proposal));
  }
  const proposal = initialProposal(save);
  proposal.level = 12;
  proposal.feats[save.feats.findIndex((f) => f.name === "Psi Empathy")] =
    "Conditioning";
  await assert.rejects(writeSave(save, proposal), /特殊专长/);
});

test("truncated files, invalid gzip, oversized input and incompatible record counts fail closed", async () => {
  await assert.rejects(readSave(new Uint8Array(10)), /global.dat/);
  await assert.rejects(readSave(new Uint8Array(MAX_FILE + 1)), /32 MiB/);
  const broken = fixture();
  broken[40] ^= 255;
  await assert.rejects(readSave(broken));
  const save = await load(),
    payload = save.payload.slice();
  payload[save.skills[0].offset - 18] = 0;
  assert.throws(() => parsePayload(save.header, payload), /24 项技能/);
  await assert.rejects(readSave(fixture().slice(0, 100)));
});

test("ambiguous attribute anchors are rejected rather than guessed", async () => {
  const save = await load();
  const attr = save.attributes[0],
    start = attr.offset - 5;
  const record = save.payload.slice(start, attr.offset + 20 + ATTRS[0].length);
  const payload = new Uint8Array(save.payload.length + record.length);
  payload.set(save.payload);
  payload.set(record, save.payload.length);
  assert.throws(() => parsePayload(save.header, payload), /记录不唯一/);
});

test("gzip CRC corruption is rejected", async () => {
  const data = fixture();
  data[data.length - 8] ^= 1;
  await assert.rejects(readSave(data), /解压失败/);
});

test("unrecognized serialized content survives editing", async () => {
  const save = await load(),
    tail = new TextEncoder().encode("UNKNOWN_STATE_KEEP_ME");
  const payload = new Uint8Array(save.payload.length + tail.length);
  payload.set(save.payload);
  payload.set(tail, save.payload.length);
  const data = new Uint8Array(24 + gzipSync(payload).length);
  data.set(save.header);
  data.set(gzipSync(payload), 24);
  const next = await readSave(data),
    proposal = initialProposal(next);
  proposal.level = 12;
  const output = await readSave(await writeSave(next, proposal));
  assert.deepEqual(output.payload.slice(-tail.length), tail);
});

test("decompression is bounded", async () => {
  const compressed = gzipSync(new Uint8Array(96 * 1024 * 1024 + 1));
  const blob = new Uint8Array(24 + compressed.length);
  blob.set(compressed, 24);
  await assert.rejects(readSave(blob), /96 MiB/);
});

test("all 24 skills remain ordered correctly", async () => {
  assert.deepEqual(
    (await load()).skills.map((s) => s.name),
    SKILLS,
  );
});

test("unlockSkills skips the skill budget and per-skill cap checks and still exports", async () => {
  const save = await load(),
    proposal = initialProposal(save);
  proposal.level = 12;
  proposal.skills[0] = 400;
  const strict = validate(save, proposal);
  assert.ok(
    strict.some((e) => e.includes("技能点必须全部重新分配")),
    "默认应拦截技能点总数不一致",
  );
  assert.ok(
    strict.some((e) => e.includes("技能上限")),
    "默认应拦截超过等级上限的技能",
  );
  assert.deepEqual(validate(save, proposal, { unlockSkills: true }), []);
  // Attribute budget stays enforced even with skill checks unlocked.
  proposal.attributes[0]++;
  assert.ok(
    validate(save, proposal, { unlockSkills: true }).some((e) =>
      e.includes("属性点"),
    ),
  );
  proposal.attributes[0]--;
  const checked = await readSave(
    await writeSave(save, proposal, { unlockSkills: true }),
  );
  assert.equal(checked.skills[0].base, 400);
  assert.equal(
    checked.skills[0].effective,
    save.skills[0].effective + 400 - save.skills[0].base,
  );
});

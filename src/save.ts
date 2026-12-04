import {
  emptyStructure,
  verifyStructure,
  applyStructure,
  structureErrors,
  structureChanged,
  finalFeats,
  type Structure,
} from "./structure";
import { binaryRules, featProblems } from "./feat-rules";
import { knownPsi } from "./capabilities";
import { replaceFeats, featCatalog } from "./capabilities";
import { parseGraph, type Graph } from "./nrbf";
import { playerFeats, FEAT_ALIASES } from "./player-feats";
import {
  readExtended,
  extraInitial,
  validateExtra,
  applyExtra,
  checkExtra,
  type Extended,
  type ExtraProposal,
} from "./extended";
import ids from "./data/feat_ids.json" with { type: "json" };
import rawRules from "./data/feat_rules.json" with { type: "json" };
import labels from "./data/zh.json" with { type: "json" };

export const ATTRS = [
  "Strength",
  "Dexterity",
  "Agility",
  "Constitution",
  "Perception",
  "Will",
  "Intelligence",
] as const;
export const SKILLS = [
  "Guns",
  "Heavy Guns",
  "Throwing",
  "Crossbows",
  "Melee",
  "Dodge",
  "Evasion",
  "Stealth",
  "Hacking",
  "Lockpicking",
  "Pickpocketing",
  "Traps",
  "Mechanics",
  "Electronics",
  "Chemistry",
  "Biology",
  "Tailoring",
  "Thought Control",
  "Psychokinesis",
  "Metathermics",
  "Temporal Manipulation",
  "Persuasion",
  "Intimidation",
  "Mercantile",
] as const;
type Rule = {
  attributes?: Record<string, number>;
  skills?: Record<string, number>;
  any_skill_groups?: { skills: string[]; min: number }[];
  other_feats?: string[];
  level_min?: number;
  raw_requirements?: string[];
};
export const RULES: Record<string, Rule> = rawRules;
export const FEAT_IDS: Record<string, string> = ids;
export const zh = (name: string) =>
  (labels as Record<string, string>)[name] ?? name;
export type Stat = {
  name: string;
  offset: number;
  base: number;
  effective: number;
};
export type Feat = {
  name: string;
  id: string;
  offset: number;
  writable?: boolean;
};
export type Save = {
  original: Uint8Array;
  header: Uint8Array;
  payload: Uint8Array;
  attributes: Stat[];
  skills: Stat[];
  feats: Feat[];
  extended: Extended;
  psi: string[];
};
export type Proposal = {
  attributes: number[];
  skills: number[];
  feats: string[];
  level: number;
  extra: ExtraProposal;
  structure: Structure;
};
export const MAX_FILE = 32 * 1024 * 1024;
const MAX_PAYLOAD = 96 * 1024 * 1024;
const encoder = new TextEncoder();
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const matches = (data: Uint8Array, at: number, pattern: Uint8Array) =>
  at >= 0 &&
  at + pattern.length <= data.length &&
  pattern.every((v, i) => data[at + i] === v);
function findAll(data: Uint8Array, pattern: Uint8Array) {
  const found: number[] = [];
  for (
    let i = data.indexOf(pattern[0]);
    i >= 0 && i <= data.length - pattern.length;
    i = data.indexOf(pattern[0], i + 1)
  ) {
    if (matches(data, i, pattern)) found.push(i);
  }
  return found;
}

async function transform(data: Uint8Array, decompress: boolean) {
  const stream = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(
      decompress
        ? new DecompressionStream("gzip")
        : new CompressionStream("gzip"),
    );
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      // A compressed file must not exhaust the browser before structural validation.
      if (size > MAX_PAYLOAD) {
        await reader.cancel();
        throw new Error("解压后的存档超过 96 MiB，已停止读取。");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function parsePayload(
  header: Uint8Array,
  payload: Uint8Array,
  original: Uint8Array = new Uint8Array(),
): Save {
  const view = new DataView(
    payload.buffer,
    payload.byteOffset,
    payload.byteLength,
  );
  const attributes = ATTRS.map((name) => {
    const text = encoder.encode(name);
    const pattern = new Uint8Array([text.length, ...text]);
    const positions = findAll(payload, pattern)
      .map((i) => i + 1)
      .filter(
        (p) =>
          p >= 25 &&
          payload[p - 25] === 9 &&
          payload[p - 7] === 10 &&
          payload[p - 6] === 6 &&
          view.getInt32(p - 20, true) >= 1 &&
          view.getInt32(p - 20, true) <= 20 &&
          view.getInt32(p - 16, true) >= 0 &&
          view.getInt32(p - 16, true) <= 40,
      );
    if (positions.length !== 1)
      throw new Error(
        `${zh(name)}记录不唯一（${positions.length} 条）。存档格式不受支持，已拒绝编辑。`,
      );
    const offset = positions[0] - 20;
    return {
      name,
      offset,
      base: view.getInt32(offset, true),
      effective: view.getInt32(offset + 4, true),
    };
  });
  const marker = new Uint8Array([
    4, 101, 83, 75, 67, 2, 0, 0, 0, 2, 0, 0, 0, 9,
  ]);
  const skillPositions = findAll(payload, marker).map((p) => p + 18);
  if (skillPositions.length !== 24)
    throw new Error(
      `需要 24 项技能，实际找到 ${skillPositions.length} 项。支持已验证的 1.3.1.2 格式，不支持的存档不会被修改。`,
    );
  const skills = SKILLS.map((name, i) => {
    const offset = skillPositions[i];
    if (offset + 8 > payload.length) throw new Error("技能记录被截断。");
    const base = view.getInt32(offset, true),
      effective = view.getInt32(offset + 4, true);
    if (base < 0 || base > 400 || Math.abs(effective) > 100000)
      throw new Error("技能记录数值异常，已停止读取。");
    return { name, offset, base, effective };
  });
  let feats: Feat[] = [];
  let graph: Graph | undefined;
  const seen = new Set<number>();
  for (const [name, id] of [
    ...Object.entries(FEAT_IDS),
    ...Object.entries(FEAT_ALIASES).map(([id, name]) => [name, id]),
  ]) {
    for (const p of findAll(payload, encoder.encode(id))) {
      if (
        p >= 8 &&
        payload[p - 1] === id.length &&
        payload[p - 6] === 6 &&
        payload[p - 8] === 10 &&
        payload[p - 7] === 10 &&
        !seen.has(p)
      ) {
        feats.push({ name, id, offset: p });
        seen.add(p);
      }
    }
  }
  feats.sort((a, b) => a.offset - b.offset);
  try {
    graph = parseGraph(payload);
    feats = playerFeats(graph, payload, FEAT_IDS);
  } catch {
    /* Older payloads retain the validated anchor reader. */
  }
  return {
    header,
    payload,
    original,
    attributes,
    skills,
    feats,
    extended: readExtended(payload, graph),
    psi: graph ? knownPsi(graph) : [],
  };
}

export async function readSave(blob: Uint8Array) {
  if (blob.length > MAX_FILE)
    throw new Error("文件超过 32 MiB，请选择存档内的 global.dat。");
  if (blob.length < 26 || blob[24] !== 31 || blob[25] !== 139)
    throw new Error(
      "文件不是受支持的 global.dat（24 字节文件头 + gzip）。请选择存档文件夹内的 global.dat。",
    );
  if (typeof DecompressionStream === "undefined")
    throw new Error(
      "浏览器不支持本地解压，请更新 Chrome、Edge、Firefox 或 Safari。",
    );
  let payload: Uint8Array;
  try {
    payload = await transform(blob.slice(24), true);
  } catch (error) {
    throw new Error(
      `存档解压失败：${error instanceof Error ? error.message : "文件可能已损坏"}`,
    );
  }
  return parsePayload(blob.slice(0, 24), payload, blob.slice());
}

export const initialProposal = (save: Save): Proposal => ({
  attributes: save.attributes.map((s) => s.base),
  skills: save.skills.map((s) => s.base),
  feats: save.feats.map((f) => f.name),
  level: save.extended.character.level ?? 0,
  extra: extraInitial(),
  structure: emptyStructure(),
});

// Quest, psi unlocks and special feats may carry state outside the serialized feat slot.
export const canReplace = (name: string) =>
  Boolean(FEAT_IDS[name]) &&
  !["Psi Empathy", "Advanced Psi Empathy"].includes(name) &&
  ((featCatalog.selectable as Record<string, boolean>)[name] === true ||
    Boolean(RULES[name]?.raw_requirements?.length));
export const replacementNames = Object.keys(FEAT_IDS)
  .filter(canReplace)
  .sort((a, b) => zh(a).localeCompare(zh(b), "zh-CN"));

export function requirements(name: string): string[] {
  const rule = RULES[name];
  if (!rule) return ["前置条件未映射"];
  return [
    ...Object.entries(rule.attributes ?? {}).map(
      ([key, n]) => `${zh(key)} ≥ ${n}`,
    ),
    ...Object.entries(rule.skills ?? {}).map(([key, n]) => `${zh(key)} ≥ ${n}`),
    ...(rule.any_skill_groups ?? []).map(
      (g) => `${g.skills.map(zh).join(" / ")} 任一 ≥ ${g.min}`,
    ),
    ...(rule.other_feats ?? []).map((f) => `专长：${zh(f)}`),
    ...(rule.level_min ? [`等级 ≥ ${rule.level_min}`] : []),
  ];
}

export interface ValidateOptions {
  // Skill budgets can be bypassed explicitly while binary field limits remain enforced.
  unlockSkills?: boolean;
  unlockFeats?: boolean;
  repairAbilities?: boolean;
}

export function validate(
  save: Save,
  proposal: Proposal,
  options: ValidateOptions = {},
): string[] {
  const errors: string[] = [];
  const { attributes, skills, feats } = proposal;
  const level = proposal.structure.level ?? proposal.level;
  if (
    attributes.length !== 7 ||
    skills.length !== 24 ||
    feats.length !== save.feats.length
  )
    return ["记录数量不匹配，无法导出。"];
  const extraErrors = validateExtra(save.extended, proposal.extra).concat(
    structureErrors(save, proposal, FEAT_IDS, options.unlockFeats),
  );
  const selectedFeats = finalFeats(save, proposal);
  for (const spec of save.extended.character.scalars.filter(
    (s) => s.group === "specs",
  )) {
    const parent = (featCatalog.specs as Record<string, { feat: string }>)[
      spec.name
    ]?.feat;
    if (
      !proposal.structure.removeSpecs.includes(spec.name) &&
      (proposal.structure.addSpecs[spec.name] ??
        proposal.extra.scalars[spec.id] ??
        spec.field.value) > 0 &&
      parent &&
      !selectedFeats.some((name) => FEAT_IDS[name] === parent)
    )
      extraErrors.push(`专精 ${spec.name} 仍有点数，不能移除对应专长。`);
  }
  const characterUnchanged =
    attributes.every((v, i) => v === save.attributes[i].base) &&
    skills.every((v, i) => v === save.skills[i].base) &&
    feats.every((v, i) => v === save.feats[i].name);
  const extraChanged = Object.values(proposal.extra).some(
    (values) => Object.keys(values).length > 0,
  );
  if (
    characterUnchanged &&
    (extraChanged ||
      options.repairAbilities ||
      structureChanged(proposal.structure)) &&
    !proposal.structure.addFeats.length &&
    !proposal.structure.removeFeats.length &&
    proposal.structure.level === undefined
  )
    return extraErrors;
  errors.push(...extraErrors);
  const psi = save.psi;
  const onlyUnlockedFeats =
    options.unlockFeats &&
    attributes.every((v, i) => v === save.attributes[i].base) &&
    skills.every((v, i) => v === save.skills[i].base);
  if (
    !onlyUnlockedFeats &&
    (!Number.isInteger(level) || level < 1 || level > 30)
  )
    errors.push(
      "请填写角色的真实等级（1–30），用于检查技能上限；此处不会修改角色等级。",
    );
  if (attributes.some((v) => !Number.isInteger(v) || v < 3 || v > 20))
    errors.push("基础属性必须为 3–20 的整数。");
  if (skills.some((v) => !Number.isInteger(v) || v < 0 || v > 400))
    errors.push("技能投入必须为 0–400 的整数。");
  // Unspent counters remain untouched, so every allocated point must be redistributed.
  if (sum(attributes) !== sum(save.attributes.map((s) => s.base)))
    errors.push("属性点必须全部重新分配，且总数必须与原存档一致。");
  if (!options.unlockSkills) {
    if (sum(skills) !== sum(save.skills.map((s) => s.base)))
      errors.push("技能点必须全部重新分配，且总数必须与原存档一致。");
    if (level >= 1 && level <= 30)
      skills.forEach((v, i) => {
        if (v > level * 5 + 10)
          errors.push(
            `${zh(SKILLS[i])}超过 ${level} 级技能上限 ${level * 5 + 10}。`,
          );
      });
  }
  if (new Set(selectedFeats).size !== selectedFeats.length)
    errors.push("不能选择重复专长。");
  const attrMap: Record<string, number> = Object.fromEntries(
    ATTRS.map((n, i) => [n, attributes[i]]),
  );
  const skillMap: Record<string, number> = Object.fromEntries(
    SKILLS.map((n, i) => [n, skills[i]]),
  );
  feats.forEach((name, i) => {
    if (proposal.structure.removeFeats.includes(i)) return;
    if (!FEAT_IDS[name]) {
      if (name !== save.feats[i].name) errors.push("包含未知专长。");
      return;
    }
    if (
      name !== save.feats[i].name &&
      (!canReplace(name) || !canReplace(save.feats[i].name))
    )
      errors.push(
        `${zh(save.feats[i].name)}不能替换为${zh(name)}：特殊专长受保护。`,
      );
    if (options.unlockFeats) return;
    if (binaryRules[name]) {
      const problems = featProblems(
        name,
        attrMap,
        skillMap,
        level,
        selectedFeats.map((n) => FEAT_IDS[n]).filter(Boolean),
        psi,
        zh,
        Object.fromEntries(Object.entries(FEAT_IDS).map(([n, id]) => [id, n])),
        Object.fromEntries(
          save.attributes.map((s, i) => [
            s.name,
            s.effective + attributes[i] - s.base,
          ]),
        ),
        Object.fromEntries(
          save.skills.map((s, i) => [s.name, s.effective + skills[i] - s.base]),
        ),
      );
      if (problems.length)
        errors.push(`${zh(name)}不满足前置条件：${problems.join("；")}。`);
      return;
    }
    const rule = RULES[name];
    if (!rule) return;
    const failed =
      Object.entries(rule.attributes ?? {}).some(
        ([k, v]) => (attrMap[k] ?? 0) < v,
      ) ||
      Object.entries(rule.skills ?? {}).some(
        ([k, v]) => (skillMap[k] ?? 0) < v,
      ) ||
      (rule.any_skill_groups ?? []).some(
        (g) => !g.skills.some((k) => (skillMap[k] ?? 0) >= g.min),
      ) ||
      (rule.other_feats ?? []).some((f) => !selectedFeats.includes(f)) ||
      (level > 0 && !!rule.level_min && level < rule.level_min);
    if (failed)
      errors.push(
        `${zh(name)}不满足前置条件：${requirements(name).join("；")}。`,
      );
  });
  if (!options.unlockFeats)
    for (const name of proposal.structure.addFeats) {
      if (!canReplace(name)) {
        errors.push(`${zh(name)}不是常规可学习专长`);
        continue;
      }
      const problems = featProblems(
        name,
        attrMap,
        skillMap,
        proposal.structure.level ?? level,
        selectedFeats.map((n) => FEAT_IDS[n]).filter(Boolean),
        save.psi,
        zh,
        Object.fromEntries(Object.entries(FEAT_IDS).map(([n, id]) => [id, n])),
      );
      if (problems.length)
        errors.push(`${zh(name)}不满足前置条件：${problems.join("；")}`);
    }
  return errors;
}

export async function writeSave(
  save: Save,
  proposal: Proposal,
  options: ValidateOptions = {},
) {
  const errors = validate(save, proposal, options);
  if (errors.length) throw new Error(errors.join("\n"));
  let payload: Uint8Array = save.payload.slice();
  const view = new DataView(payload.buffer);
  for (const [records, values] of [
    [save.attributes, proposal.attributes],
    [save.skills, proposal.skills],
  ] as const) {
    records.forEach((stat, i) => {
      view.setInt32(stat.offset, values[i], true);
      view.setInt32(
        stat.offset + 4,
        stat.effective + values[i] - stat.base,
        true,
      );
    });
  }
  applyExtra(payload, save.extended, proposal.extra);
  payload = replaceFeats(
    payload,
    save.feats,
    proposal.feats,
    FEAT_IDS,
    options.repairAbilities,
  );
  if (structureChanged(proposal.structure)) {
    payload = applyStructure(payload, save, proposal, FEAT_IDS);
    const current = parsePayload(save.header, payload);
    payload = replaceFeats(
      payload,
      current.feats,
      current.feats.map((f) => f.name),
      FEAT_IDS,
      true,
      save.feats,
    );
  }
  // Reparse the output before it can be offered for download.
  const checked = parsePayload(save.header, payload);
  if (
    checked.attributes.some((s, i) => s.base !== proposal.attributes[i]) ||
    checked.skills.some((s, i) => s.base !== proposal.skills[i]) ||
    checked.feats.map((f) => f.name).join("|") !==
      finalFeats(save, proposal).join("|") ||
    (!structureChanged(proposal.structure) &&
      !checkExtra(save.extended, checked.extended, proposal.extra))
  )
    throw new Error("导出回读校验失败，未生成文件。");
  if (structureChanged(proposal.structure))
    verifyStructure(save, proposal, checked);
  const compressed = await transform(payload, false);
  const result = new Uint8Array(24 + compressed.length);
  result.set(save.header);
  result.set(compressed, 24);
  return result;
}

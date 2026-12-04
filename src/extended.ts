import { gameItems, maximumDurability } from "./game-data";
import {
  readCharacter,
  emptyCharacter,
  numericField,
  readNumber,
  writeNumber,
  type Character,
} from "./character";
import {
  isArray,
  isObject,
  member,
  parseGraph,
  resolve,
  type Field,
  type Graph,
  type Value,
} from "./nrbf";
import factionNames from "./data/faction_names.json" with { type: "json" };
import names from "./data/item_names.json" with { type: "json" };

export type Editable = {
  value: number;
  offset: number;
  type: number;
  min: number;
  max: number;
};
export type Item = {
  slot: number;
  objectId: number;
  path: string;
  name: string;
  stack: Editable | null;
  quality: Editable | null;
  durability: number | null;
  battery: number | null;
  durabilityField: Editable | null;
  durabilityKnown: boolean;
  batteryField: Editable | null;
};
export type Faction = {
  id: string;
  name: string;
  relation: Editable;
  extra: number;
};
export type Extended = {
  items: Item[];
  inventoryCount: number;
  factions: Faction[];
  factionCount: number;
  relations: Record<string, Record<string, number>>;
  errors: string[];
  character: Character;
};
export type ExtraProposal = {
  stacks: Record<string, number>;
  qualities: Record<string, number>;
  relations: Record<string, number>;
  scalars: Record<string, number>;
  durability: Record<string, number>;
  batteries: Record<string, number>;
};
export const factionName = (f: Faction) =>
  (factionNames as Record<string, string>)[f.id] ?? f.name;
export const normalizePath = (path: string) =>
  path
    .replaceAll("/", "\\")
    .replace(/\\+/g, "\\")
    .replace(/\.item$/i, "")
    .toLowerCase();
export const relationLabel = (value: number) =>
  ({ 0: "敌对", 1: "警惕", 2: "中立", 3: "友好", 4: "同盟" })[value] ??
  `未知（${value}）`;
const numeric = (value: Value | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const field = (
  f: Field | undefined,
  min: number,
  max: number,
): Editable | null =>
  f?.type === 8 &&
  typeof f.value === "number" &&
  Number.isInteger(f.value) &&
  f.value >= 0
    ? { value: f.value, offset: f.offset, type: 8, min, max }
    : null;

function definition(
  graph: Graph,
  value: Value | undefined,
):
  | { path: string; name?: string; object?: import("./nrbf").NObject }
  | undefined {
  for (let depth = 0; depth < 8; depth++) {
    const o = resolve(graph, value);
    if (typeof o === "string") return { path: o };
    if (!isObject(o)) return;
    const name = member(graph, o, "I:N");
    if (typeof name === "string" && name)
      return { path: `custom:${o.name}`, name, object: o };
    value = o.fields.get("LIDP:P")?.value ?? o.fields.get("IIDP:D")?.value;
  }
}

function inventory(graph: Graph): { items: Item[]; inventoryCount: number } {
  const player = member(graph, graph.root, "TG:PC");
  if (!isObject(player) || member(graph, player, "C1:I") !== "player")
    throw new Error("未找到玩家对象");
  const container = member(graph, player, "C1:B");
  if (!isObject(container) || container.name !== "IC")
    throw new Error("未找到玩家背包");
  const count = member(graph, container, "IC:I:Count");
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 10000
  )
    throw new Error("背包槽位数量无效");
  const items: Item[] = [];
  const seen = new Set<number>();
  for (let slot = 0; slot < count; slot++) {
    const item = member(graph, container, `IC:I:${slot}`);
    if (item === null) continue;
    if (!isObject(item)) throw new Error(`背包槽位 ${slot} 引用无效`);
    if (seen.has(item.id))
      throw new Error("背包物品对象重复引用，无法独立编辑");
    seen.add(item.id);
    const def = definition(graph, item.fields.get("II:DP")?.value);
    if (!def) continue;
    const path = def.path;
    // Only confirmed primitive fields are writable; unidentified records stay untouched.
    const stack = field(item.fields.get("II:S"), 1, 999999);
    const library = gameItems.get(normalizePath(path));
    const stackable =
      (stack?.value ?? 0) > 1 || /^(currency|ammo)\\/i.test(path);
    const maxStack =
      library?.maxStack ??
      (def.object ? member(graph, def.object, "I:MS") : undefined);
    if (stack && typeof maxStack === "number" && maxStack > 0)
      stack.max = maxStack;
    else if (stack && !stackable) stack.max = stack.value;
    const quality =
      item.name === "CII" ? field(item.fields.get("CII:QL"), 0, 999) : null;
    if (quality && quality.value > 0) quality.min = 1;
    const batteryCapacity =
      library?.battery ?? numeric(member(graph, item, "II:MB"));
    const durabilityValue = numeric(member(graph, item, "II:D"));
    const level = def.object ? numeric(member(graph, def.object, "I:L")) : null;
    const durable =
      def.object && ["WI", "ASI", "HI", "BI", "SEI"].includes(def.object.name);
    const durabilityMax = library
      ? maximumDurability(library)
      : durable && level !== null
        ? (level > 0 ? 120 + 60 * level + 30 * Math.max(0, level - 5) : 200) *
          ([9, 10].includes(Number(member(graph, def.object, "WI:WT"))) ? 2 : 1)
        : null;
    items.push({
      slot,
      objectId: item.id,
      path,
      name:
        library?.name ??
        (def.name
          ? ((names as Record<string, string>)["name:" + def.name] ?? def.name)
          : (names as Record<string, string>)[normalizePath(path)]) ??
        path,
      stack,
      quality,
      durability: numeric(member(graph, item, "II:D")),
      battery: numeric(member(graph, item, "II:B")),
      durabilityKnown: durabilityMax !== null,
      durabilityField:
        durabilityMax !== null ||
        ["WII", "ASII", "HII", "BII", "SEII"].includes(item.name) ||
        (durabilityValue ?? 0) > 0
          ? numericField(
              item.fields.get("II:D"),
              0,
              durabilityMax ?? Math.max(100000, durabilityValue ?? 0),
            )
          : null,
      batteryField:
        batteryCapacity && batteryCapacity > 0
          ? numericField(item.fields.get("II:B"), 0, batteryCapacity)
          : null,
    });
  }
  return { items, inventoryCount: count };
}

function factions(graph: Graph): {
  factions: Faction[];
  factionCount: number;
  relations: Extended["relations"];
} {
  const wrapper = member(graph, graph.root, "TG:F");
  const fs = member(graph, wrapper, "FSW:FS");
  const array = member(graph, fs, "FS1:D");
  if (
    !isArray(array) ||
    array.type !== 2 ||
    !(array.values instanceof Uint8Array)
  )
    throw new Error("未找到阵营数据块");
  const data = array.values,
    view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let p = 0;
  const need = (n: number) => {
    if (p + n > data.length) throw new Error("阵营数据块被截断");
  };
  const i32 = () => {
    need(4);
    const value = view.getInt32(p, true);
    p += 4;
    return value;
  };
  const string = () => {
    let n = 0,
      shift = 0,
      b: number;
    do {
      need(1);
      b = data[p++];
      n += (b & 127) * 2 ** shift;
      shift += 7;
      if (shift > 28) throw new Error("阵营字符串长度无效");
    } while (b & 128);
    if (n > 4096) throw new Error("阵营字符串过长");
    need(n);
    const s = decoder.decode(data.subarray(p, p + n));
    p += n;
    return s;
  };
  const factionCount = i32();
  if (factionCount < 1 || factionCount > 10000) throw new Error("阵营数量无效");
  const relations: Extended["relations"] = {};
  const rows: Faction[] = [],
    seen = new Set<string>();
  for (let i = 0; i < factionCount; i++) {
    const id = string(),
      repeatedId = string(),
      name = string();
    if (!id || id !== repeatedId || seen.has(id))
      throw new Error("阵营标识重复或不匹配");
    seen.add(id);
    relations[id] = {};
    // The final metadata boolean controls an optional float in newer faction records.
    need(19);
    const hasFloat = data[p + 18];
    if (hasFloat > 1 || data[p + 4] > 1 || data[p + 17] > 1)
      throw new Error("阵营元数据无效");
    p += 19;
    if (hasFloat) {
      need(4);
      p += 4;
    }
    const count = i32();
    if (count < 0 || count > 10000) throw new Error("阵营关系数量无效");
    const targets = new Set<string>();
    for (let j = 0; j < count; j++) {
      const target = string();
      if (!target || targets.has(target)) throw new Error("阵营目标重复");
      targets.add(target);
      const offset = array.offset + p,
        value = i32(),
        extra = i32();
      relations[id][target] = value;
      if (target === "player")
        rows.push({
          id,
          name,
          relation: { value, offset, type: 8, min: 0, max: 4 },
          extra,
        });
    }
    need(1);
    if (data[p++] > 1) throw new Error("阵营记录结尾不匹配");
  }
  if (p !== data.length) throw new Error("阵营数据长度不匹配");
  return { factions: rows, factionCount, relations };
}

export function readExtended(
  payload: Uint8Array,
  parsedGraph?: Graph,
): Extended {
  const out: Extended = {
    items: [],
    inventoryCount: 0,
    factions: [],
    factionCount: 0,
    relations: {},
    errors: [],
    character: emptyCharacter(),
  };
  let graph: Graph;
  try {
    graph = parsedGraph ?? parseGraph(payload);
  } catch (error) {
    out.errors.push(
      `背包与阵营暂不可用：${error instanceof Error ? error.message : String(error)}`,
    );
    return out;
  }
  out.character = readCharacter(graph);
  try {
    Object.assign(out, inventory(graph));
  } catch (error) {
    out.errors.push(
      `背包暂不可用：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  try {
    Object.assign(out, factions(graph));
  } catch (error) {
    out.errors.push(
      `阵营暂不可用：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return out;
}

export const extraInitial = (): ExtraProposal => ({
  stacks: {},
  qualities: {},
  relations: {},
  scalars: {},
  durability: {},
  batteries: {},
});
export function extraFields(
  extra: Extended,
): Record<keyof ExtraProposal, Map<string, Editable>> {
  return {
    stacks: new Map(
      extra.items.filter((i) => i.stack).map((i) => [String(i.slot), i.stack!]),
    ),
    qualities: new Map(
      extra.items
        .filter((i) => i.quality)
        .map((i) => [String(i.slot), i.quality!]),
    ),
    scalars: new Map(extra.character.scalars.map((s) => [s.id, s.field])),
    durability: new Map(
      extra.items
        .filter((i) => i.durabilityField)
        .map((i) => [String(i.slot), i.durabilityField!]),
    ),
    batteries: new Map(
      extra.items
        .filter((i) => i.batteryField)
        .map((i) => [String(i.slot), i.batteryField!]),
    ),
    relations: new Map(
      extra.factions
        .filter(
          (f) =>
            f.extra === -1 && f.relation.value >= 0 && f.relation.value <= 4,
        )
        .map((f) => [f.id, f.relation]),
    ),
  };
}
export function validateExtra(extra: Extended, proposal: ExtraProposal) {
  const fields = extraFields(extra),
    errors: string[] = [];
  for (const kind of Object.keys(fields) as (keyof ExtraProposal)[]) {
    for (const [id, value] of Object.entries(proposal[kind])) {
      const f = fields[kind].get(id);
      if (!f) {
        errors.push(
          `无法修改未识别的${kind === "relations" ? "阵营" : "背包"}记录：${id}`,
        );
        continue;
      }
      if (value === f.value) continue;
      if (
        !Number.isFinite(value) ||
        (f.type === 8 && !Number.isInteger(value)) ||
        value < f.min ||
        value > f.max
      )
        errors.push(
          `${{ stacks: "物品数量", qualities: "组件品质", relations: "阵营关系", scalars: "角色或收集数值", durability: "物品耐久", batteries: "物品电量" }[kind]}必须是 ${f.min}–${f.max} 范围内的${f.type === 8 ? "整数" : "有效数值"}（${id}）。`,
        );
      if (kind === "qualities" && f.value === 0 && value !== 0)
        errors.push(`槽位 ${id} 的组件没有有效品质，不能增加品质。`);
    }
  }
  return errors;
}
export function applyExtra(
  payload: Uint8Array,
  extra: Extended,
  proposal: ExtraProposal,
) {
  const errors = validateExtra(extra, proposal);
  if (errors.length) throw new Error(errors.join("\n"));
  const fields = extraFields(extra),
    view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  for (const kind of Object.keys(fields) as (keyof ExtraProposal)[])
    for (const [id, value] of Object.entries(proposal[kind])) {
      const f = fields[kind].get(id)!;
      if (value === f.value) continue;
      writeNumber(view, f, value);
      if (kind === "scalars")
        for (const mirror of extra.character.scalars.find((s) => s.id === id)
          ?.same ?? [])
          writeNumber(view, mirror, value);
    }
}
export function checkExtra(
  before: Extended,
  after: Extended,
  proposal: ExtraProposal,
) {
  if (
    before.errors.length !== after.errors.length ||
    before.inventoryCount !== after.inventoryCount ||
    before.factionCount !== after.factionCount ||
    before.items.length !== after.items.length ||
    before.factions.length !== after.factions.length ||
    before.character.scalars.length !== after.character.scalars.length ||
    JSON.stringify(before.character.blueprints) !==
      JSON.stringify(after.character.blueprints) ||
    JSON.stringify(before.character.variables) !==
      JSON.stringify(after.character.variables)
  )
    return false;
  const oldFields = extraFields(before),
    newFields = extraFields(after);
  for (const kind of Object.keys(oldFields) as (keyof ExtraProposal)[])
    for (const [id, f] of oldFields[kind]) {
      if (newFields[kind].get(id)?.value !== (proposal[kind][id] ?? f.value))
        return false;
    }
  for (const scalar of after.character.scalars)
    if (scalar.same.some((f) => f.value !== scalar.field.value)) return false;
  return (
    before.items.every(
      (item, i) =>
        item.path === after.items[i].path &&
        item.objectId === after.items[i].objectId &&
        (proposal.durability[item.slot] ?? item.durability) ===
          after.items[i].durability &&
        (proposal.batteries[item.slot] ?? item.battery) ===
          after.items[i].battery,
    ) &&
    before.factions.every(
      (f, i) =>
        f.id === after.factions[i].id && f.extra === after.factions[i].extra,
    )
  );
}

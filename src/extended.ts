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
  errors: string[];
};
export type ExtraProposal = {
  stacks: Record<string, number>;
  qualities: Record<string, number>;
  relations: Record<string, number>;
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
  ({ 0: "敌对", 1: "中立", 2: "友好", 3: "同盟", 4: "特殊" })[value] ??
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
): { path: string; name?: string } | undefined {
  for (let depth = 0; depth < 8; depth++) {
    const o = resolve(graph, value);
    if (typeof o === "string") return { path: o };
    if (!isObject(o)) return;
    const name = member(graph, o, "I:N");
    if (typeof name === "string" && name)
      return { path: `custom:${o.name}`, name };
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
    const stackable =
      (stack?.value ?? 0) > 1 || /^(currency|ammo)\\/i.test(path);
    if (stack && !stackable) stack.max = stack.value;
    const quality =
      item.name === "CII" ? field(item.fields.get("CII:QL"), 0, 300) : null;
    if (quality && quality.value > 0) quality.min = 1;
    items.push({
      slot,
      objectId: item.id,
      path,
      name:
        (def.name
          ? ((names as Record<string, string>)["name:" + def.name] ?? def.name)
          : (names as Record<string, string>)[normalizePath(path)]) ?? path,
      stack,
      quality,
      durability: numeric(member(graph, item, "II:D")),
      battery: numeric(member(graph, item, "II:B")),
    });
  }
  return { items, inventoryCount: count };
}

function factions(graph: Graph): { factions: Faction[]; factionCount: number } {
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
  const rows: Faction[] = [],
    seen = new Set<string>();
  for (let i = 0; i < factionCount; i++) {
    const id = string(),
      repeatedId = string(),
      name = string();
    if (!id || id !== repeatedId || seen.has(id))
      throw new Error("阵营标识重复或不匹配");
    seen.add(id);
    // Both reference saves exhaust FS1:D exactly with this fixed framing.
    need(19);
    p += 19;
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
      if (target === "player")
        rows.push({
          id,
          name,
          relation: { value, offset, type: 8, min: 0, max: 2 },
          extra,
        });
    }
    need(1);
    if (data[p++] > 1) throw new Error("阵营记录结尾不匹配");
  }
  if (p !== data.length) throw new Error("阵营数据长度不匹配");
  return { factions: rows, factionCount };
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
    errors: [],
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
    relations: new Map(
      extra.factions
        .filter(
          (f) =>
            f.extra === -1 && f.relation.value >= 0 && f.relation.value <= 2,
        )
        .map((f) => [f.id, f.relation]),
    ),
  };
}
export function validateExtra(extra: Extended, proposal: ExtraProposal) {
  const fields = extraFields(extra),
    errors: string[] = [];
  for (const kind of ["stacks", "qualities", "relations"] as const) {
    for (const [id, value] of Object.entries(proposal[kind])) {
      const f = fields[kind].get(id);
      if (!f) {
        errors.push(
          `无法修改未识别的${kind === "relations" ? "阵营" : "背包"}记录：${id}`,
        );
        continue;
      }
      if (value === f.value) continue;
      if (!Number.isInteger(value) || value < f.min || value > f.max)
        errors.push(
          `${kind === "stacks" ? "物品数量" : kind === "qualities" ? "组件品质" : "阵营关系"}必须是 ${f.min}–${f.max} 的整数（${id}）。`,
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
  for (const kind of ["stacks", "qualities", "relations"] as const)
    for (const [id, value] of Object.entries(proposal[kind])) {
      const f = fields[kind].get(id)!;
      if (value === f.value) continue;
      if (view.getInt32(f.offset, true) !== f.value)
        throw new Error("待修改字段与原存档不匹配");
      view.setInt32(f.offset, value, true);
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
    before.factions.length !== after.factions.length
  )
    return false;
  const oldFields = extraFields(before),
    newFields = extraFields(after);
  for (const kind of ["stacks", "qualities", "relations"] as const)
    for (const [id, f] of oldFields[kind]) {
      if (newFields[kind].get(id)?.value !== (proposal[kind][id] ?? f.value))
        return false;
    }
  return (
    before.items.every(
      (item, i) =>
        item.path === after.items[i].path &&
        item.objectId === after.items[i].objectId &&
        item.durability === after.items[i].durability &&
        item.battery === after.items[i].battery,
    ) &&
    before.factions.every(
      (f, i) =>
        f.id === after.factions[i].id && f.extra === after.factions[i].extra,
    )
  );
}

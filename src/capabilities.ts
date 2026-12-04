import catalog from "./data/feat_catalog.json" with { type: "json" };
import {
  isObject,
  isArray,
  member,
  parseGraph,
  type Graph,
  type NObject,
  type NArray,
  type Value,
} from "./nrbf";
import {
  concat,
  fieldPatch,
  int32,
  patchPayload,
  reference,
  stringRecord,
  type Patch,
} from "./patches";
import type { Feat } from "./save";

export const featCatalog = catalog;
type SetName = "Attacks" | "Abilities";
const grants = catalog.grants as unknown as Record<string, [string, SetName][]>;
const order = catalog.abilityOrder as unknown as Record<
  string,
  [number, string]
>;
export type Capability = { id: string; object: NObject };
function capabilitySet(graph: Graph, name: SetName) {
  const player = member(graph, graph.root, "TG:PC"),
    owner = member(graph, player, name === "Attacks" ? "C1:SA" : "C1:SA1"),
    sl = member(graph, owner, "CS4:SL");
  if (!isObject(sl))
    throw new Error(`未找到${name === "Attacks" ? "攻击" : "能力"}列表`);
  const size = member(graph, sl, "_size"),
    keys = member(graph, sl, "keys"),
    values = member(graph, sl, "values");
  if (
    typeof size !== "number" ||
    !Number.isInteger(size) ||
    size < 0 ||
    !isArray(keys) ||
    !isArray(values) ||
    !Array.isArray(values.values) ||
    !Array.isArray(keys.values) ||
    size > values.values.length ||
    size > keys.values.length
  )
    throw new Error("能力列表结构无效");
  const entries: Capability[] = [];
  for (let i = 0; i < size; i++) {
    const o = values.values[i],
      obj =
        o && typeof o === "object" && "ref" in o ? graph.objects.get(o.ref) : o;
    if (!isObject(obj) || obj.name !== "CR" || keys.values[i] === null)
      throw new Error("能力引用无效");
    const id = member(graph, obj, "CR:CFTN");
    if (typeof id !== "string") throw new Error("能力 ID 无效");
    const key = keys.values[i];
    if (!(key && typeof key === "object" && "ref" in key && key.ref === obj.id))
      throw new Error("能力排序键与值不匹配");
    entries.push({ id, object: obj });
  }
  return { sl, entries, keys, values };
}
export function knownPsi(graph: Graph): string[] {
  try {
    const player = member(graph, graph.root, "TG:PC"),
      owner = member(graph, player, "C1:PA"),
      sl = member(graph, owner, "CS4:SL");
    const size = member(graph, sl, "_size"),
      arr = member(graph, sl, "values");
    if (typeof size !== "number" || !isArray(arr) || !Array.isArray(arr.values))
      return [];
    return arr.values
      .slice(0, size)
      .map((o) => member(graph, o, "CR:CFTN"))
      .filter((v): v is string => typeof v === "string");
  } catch {
    return [];
  }
}
export function readCapabilities(payload: Uint8Array) {
  const graph = parseGraph(payload);
  return {
    Attacks: capabilitySet(graph, "Attacks").entries.map((e) => e.id),
    Abilities: capabilitySet(graph, "Abilities").entries.map((e) => e.id),
  };
}
function sortCompare(a: string, b: string) {
  if (!order[a] || !order[b])
    throw new Error(`缺少能力排序定义：${!order[a] ? a : b}`);
  return (
    order[a][0] - order[b][0] ||
    order[a][1]
      .replace(/[-']/g, "")
      .localeCompare(order[b][1].replace(/[-']/g, ""), "en")
  );
}

// Append new records and redirect only the edited members, preserving shared strings and objects.
export function replaceFeats(
  payload: Uint8Array,
  feats: Feat[],
  selected: string[],
  ids: Record<string, string>,
  repair = false,
  previousFeats = feats,
) {
  const changed = feats.some((f, i) => f.name !== selected[i]);
  if (!changed && !repair) return payload;
  const graph = parseGraph(payload),
    player = member(graph, graph.root, "TG:PC"),
    owner = member(graph, player, "C1:F");
  if (!isObject(owner)) throw new Error("无法定位专长容器");
  const patches: Patch[] = [],
    appended: Uint8Array[] = [];
  let nextId =
    [...graph.objects.keys()].reduce(
      (max, id) => Math.max(max, Math.abs(id)),
      0,
    ) + 1;
  const allocate = () => {
    if (nextId > 2147483647) throw new Error("对象 ID 已耗尽");
    return nextId++;
  };
  const byName = (name: string) => ids[name];
  feats.forEach((f, i) => {
    if (f.name === selected[i]) return;
    const o = member(graph, owner, `F:F:${i}`);
    if (!isObject(o) || o.name !== "FR") throw new Error("专长槽位不匹配");
    const field = o.fields.get("FR:FTN");
    if (!field) throw new Error("缺少专长字段");
    if (payload[field.offset] !== 6 && payload[field.offset] !== 9)
      throw new Error("专长记录不可替换");
    // Replace a reference as well as an inline string with a fresh inline string.
    if (payload[field.offset] === 6) {
      const oldId = new DataView(
        payload.buffer,
        payload.byteOffset,
        payload.byteLength,
      ).getInt32(field.offset + 1, true);
      // Other objects may still reference the old string, so keep its definition alive.
      appended.push(stringRecord(oldId, f.id));
    }
    patches.push(
      fieldPatch(field, stringRecord(allocate(), byName(selected[i]))),
    );
  });
  const before = new Set(
    previousFeats.flatMap((f) =>
      (grants[byName(f.name)] ?? []).map(([id, name]) => `${name}:${id}`),
    ),
  );
  const after = new Set(
    selected.flatMap((name) =>
      (grants[byName(name)] ?? []).map(([id, set]) => `${set}:${id}`),
    ),
  );
  const allSets = {
    Attacks: capabilitySet(graph, "Attacks"),
    Abilities: capabilitySet(graph, "Abilities"),
  };
  const template = [
    ...allSets.Attacks.entries,
    ...allSets.Abilities.entries,
  ].find(
    (e) => e.object.fields.size === 1 && e.object.metadataId !== undefined,
  )?.object;
  const newRefs = new Map<string, number>();
  for (const setName of ["Attacks", "Abilities"] as const) {
    const { sl, entries } = allSets[setName];
    const remove = new Set(
      [...before]
        .filter((x) => x.startsWith(setName + ":") && !after.has(x))
        .map((x) => x.slice(setName.length + 1)),
    );
    const keep = entries.filter((e) => !remove.has(e.id));
    const add = [...after]
      .filter((x) => x.startsWith(setName + ":"))
      .map((x) => x.slice(setName.length + 1))
      .filter((id) => !keep.some((e) => e.id === id));
    if (!add.length && keep.length === entries.length) continue;
    if (add.length && !template)
      throw new Error("存档没有可复用的能力类型，无法同步专长");
    for (const id of add) {
      const objectId = allocate();
      appended.push(
        concat(
          new Uint8Array([1]),
          int32(objectId),
          int32(template!.metadataId!),
          stringRecord(allocate(), id),
        ),
      );
      newRefs.set(id, objectId);
    }
    const list = [
      ...keep.map((e) => ({ id: e.id, ref: e.object.id })),
      ...add.map((id) => ({ id, ref: newRefs.get(id)! })),
    ];
    // A sorted collection must be searched using the same ordering as its keys.
    list.sort((a, b) => sortCompare(a.id, b.id));
    for (const memberName of ["keys", "values"]) {
      const arrayId = allocate();
      appended.push(
        concat(
          new Uint8Array([16]),
          int32(arrayId),
          int32(list.length),
          ...list.map((e) => reference(e.ref)),
        ),
      );
      const f = sl.fields.get(memberName);
      if (!f || payload[f.offset] !== 9)
        throw new Error("能力数组不是独立引用，无法安全更新");
      patches.push(fieldPatch(f, reference(arrayId)));
    }
    const size = sl.fields.get("_size"),
      version = sl.fields.get("version");
    if (!size || size.type !== 8 || !version || version.type !== 8)
      throw new Error("能力列表计数格式无效");
    patches.push(
      fieldPatch(size, int32(list.length)),
      fieldPatch(version, int32((Number(version.value) + 1) & 2147483647)),
    );
  }
  if (appended.length)
    patches.push({
      offset: graph.messageEnd,
      end: graph.messageEnd,
      bytes: concat(...appended),
    });
  const result = patchPayload(payload, patches);
  const checked = readCapabilities(result);
  for (const setName of ["Attacks", "Abilities"] as const) {
    const expected = new Set(allSets[setName].entries.map((e) => e.id));
    for (const value of before)
      if (value.startsWith(setName + ":") && !after.has(value))
        expected.delete(value.slice(setName.length + 1));
    for (const value of after)
      if (value.startsWith(setName + ":"))
        expected.add(value.slice(setName.length + 1));
    if (
      checked[setName].length !== expected.size ||
      checked[setName].some((id) => !expected.has(id))
    )
      throw new Error("专长能力同步校验失败");
  }
  return result;
}

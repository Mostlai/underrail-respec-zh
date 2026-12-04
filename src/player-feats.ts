import catalog from "./data/feat_catalog.json" with { type: "json" };
import { isArray, isObject, member, type Graph, type Value } from "./nrbf";

export type FeatSlot = {
  name: string;
  id: string;
  offset: number;
  writable: boolean;
};
export const FEAT_ALIASES: Record<string, string> = {
  ...catalog.aliases,
  opportunist: "Opportunist",
};

export function playerFeats(
  graph: Graph,
  payload: Uint8Array,
  ids: Record<string, string>,
): FeatSlot[] {
  const container = member(graph, member(graph, graph.root, "TG:PC"), "C1:F");
  if (!isObject(container)) throw new Error("未找到玩家专长容器");
  const count = member(graph, container, "F:F:Count");
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 1000
  )
    throw new Error("专长槽位数量无效");
  const lookup = new Map([
    ...Object.entries(ids).map(([name, id]) => [id, name] as const),
    ...Object.entries(FEAT_ALIASES),
  ]);
  const referenced = new Set<number>();
  const noteReference = (v: Value) => {
    if (v && typeof v === "object" && "ref" in v) referenced.add(v.ref);
  };
  for (const object of graph.objects.values()) {
    if (isObject(object))
      for (const field of object.fields.values()) noteReference(field.value);
    if (isArray(object) && Array.isArray(object.values))
      object.values.forEach(noteReference);
  }
  const view = new DataView(
      payload.buffer,
      payload.byteOffset,
      payload.byteLength,
    ),
    rows: FeatSlot[] = [];
  const seen = new Set<number>();
  for (let slot = 0; slot < count; slot++) {
    const record = member(graph, container, `F:F:${slot}`);
    if (!isObject(record) || record.name !== "FR" || seen.has(record.id))
      throw new Error("专长槽位引用无效或重复");
    seen.add(record.id);
    const field = record.fields.get("FR:FTN"),
      id = member(graph, record, "FR:FTN");
    if (!field || typeof id !== "string" || !/^[a-zA-Z0-9_]+$/.test(id))
      throw new Error("专长 ID 无效");
    const tag = payload[field.offset];
    let objectId: number;
    if (tag === 6 || tag === 9)
      objectId = view.getInt32(field.offset + 1, true);
    else throw new Error("专长字符串记录不受支持");
    const string = graph.strings.get(objectId);
    if (!string) throw new Error("缺少专长字符串偏移");
    rows.push({
      name: lookup.get(id) ?? `未知专长（${id}）`,
      id,
      offset: string.offset,
      writable:
        tag === 6 && string.prefixBytes === 1 && !referenced.has(objectId),
    });
  }
  return rows;
}

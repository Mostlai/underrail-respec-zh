import { parseGraph, isObject, member, type Graph, type NObject } from "./nrbf";
export type LibraryItem = {
  path: string;
  name: string;
  cls: string;
  maxStack: number;
  battery: number;
  level: number;
  quality: boolean;
  weaponType: number | null;
  graph: Graph;
  root: NObject;
};
export const gameItems = new Map<string, LibraryItem>();
export const gameBlueprints = new Map<string, string>();
export const gameKnowledge = new Map<string, Record<string, string>>();
export const instanceClass: Record<string, string> = {
  ABCI: "CII",
  AI2: "AI3",
  ASI: "ASII",
  BI: "BII",
  BI1: "BII1",
  BSI: "NEII",
  C00: "NEII",
  CI: "CII",
  CI2: "NEII",
  ESI2: "NEII",
  EXI: "NEII",
  FI: "NEII",
  GBIX: "NEII",
  GI: "QSII",
  HI: "HII",
  JSI: "VPII",
  KI2: "NEII",
  MI: "NEII",
  NEI: "NEII",
  OD: "NEII",
  PMI: "NEII",
  QSI: "QSII",
  SBCI: "CII",
  SEI: "SEII",
  T5: "NEII",
  TI: "NEII",
  VAI: "VPII",
  VBI: "VPII",
  VEI: "VPII",
  VFI: "VPII",
  WI: "WII",
};
export async function unpackGameFile(raw: Uint8Array) {
  if (raw.length > 64 * 1024 * 1024) throw new Error("游戏数据文件超过 64 MiB");
  const body = raw.slice(24);
  if (body[0] === 31 && body[1] === 139) {
    const reader = new Blob([body])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
      .getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 96 * 1024 * 1024) {
          await reader.cancel();
          throw new Error("解压数据超过 96 MiB");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const result = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) {
      result.set(c, at);
      at += c.length;
    }
    return result;
  }
  if (body[0] === 0) return body;
  if (raw[0] === 0) return raw;
  throw new Error("不支持的游戏数据格式");
}
export function importItem(path: string, graph: Graph) {
  const root =
    member(graph, graph.root, "I:N") !== undefined
      ? graph.objects.get((graph.root as { ref: number }).ref)
      : undefined;
  if (!isObject(root) || !instanceClass[root.name])
    throw new Error("不支持的物品定义");
  const normalized = path
    .replaceAll("/", "\\")
    .replace(/^.*?(?:data\\rules\\)?items\\/i, "")
    .replace(/\.item$/i, "");
  const number = (key: string) => Number(member(graph, root, key) ?? 0);
  const item: LibraryItem = {
    path: normalized,
    name: String(member(graph, root, "I:N") ?? normalized),
    cls: root.name,
    maxStack: number("I:MS") || 1,
    battery: number("I:MB"),
    level: number("I:L"),
    quality: number("CI:AVPQ") > 0,
    weaponType:
      typeof member(graph, root, "WI:WT") === "number" ? number("WI:WT") : null,
    graph,
    root,
  };
  gameItems.set(normalized.toLowerCase(), item);
  return item;
}
export function importKnowledge(name: string, graph: Graph) {
  const root = graph.root,
    count = Number(member(graph, root, "KI:S:Count")),
    entries: Record<string, string> = {};
  if (!Number.isInteger(count) || count < 0 || count > 100000)
    throw new Error("知识库记录数量无效");
  for (let i = 0; i < count; i++) {
    const key = member(graph, root, `KI:S:${i}:Key`),
      value = member(graph, root, `KI:S:${i}:Value`);
    if (typeof key === "string" && typeof value === "string")
      entries[key.toLowerCase()] = value;
  }
  gameKnowledge.set(name.toLowerCase(), entries);
  if (name.toLowerCase() === "itemblueprints")
    for (const [key, value] of Object.entries(entries))
      if (key.endsWith("_name")) gameBlueprints.set(key.slice(0, -5), value);
  return Object.keys(entries).length;
}
export function maximumDurability(
  item: Pick<LibraryItem, "cls" | "level" | "weaponType">,
) {
  if (!["WI", "ASI", "HI", "BI", "SEI"].includes(item.cls)) return null;
  return (
    (item.level > 0
      ? 120 + 60 * item.level + 30 * Math.max(0, item.level - 5)
      : 200) * ([9, 10].includes(item.weaponType ?? -1) ? 2 : 1)
  );
}

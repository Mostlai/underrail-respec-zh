import {
  isObject,
  isArray,
  member,
  type Graph,
  type Value,
  type NObject,
} from "./nrbf";
export type Zone = {
  ids: string[];
  name: string;
  area: string;
  x: number;
  y: number;
  z: number;
};
export const world = {
  zones: [] as Zone[],
  links: [] as [string, string][],
  locations: [] as { zone: string; path: string; name: string }[],
};
function refs(value: Value | undefined): number[] {
  if (!value || typeof value !== "object") return [];
  if ("ref" in value) return [value.ref];
  if (isObject(value))
    return [...value.fields.values()].flatMap((f) => refs(f.value));
  if (isArray(value) && Array.isArray(value.values))
    return value.values.flatMap(refs);
  return [];
}
export function importWorld(graph: Graph) {
  const parent = new Map<number, number>();
  for (const [id, value] of graph.objects)
    for (const child of refs(value)) parent.set(child, id);
  const areas = new Map<number, string>(),
    root = graph.root;
  for (let i = 0; i < Number(member(graph, root, "Z:A:Count") ?? 0); i++) {
    const area = member(graph, root, `Z:A:${i}`),
      list = member(graph, area, "A6:E"),
      array = member(graph, list, "_items"),
      size = Number(member(graph, list, "_size") ?? 0);
    if (isArray(array) && Array.isArray(array.values))
      for (const value of array.values.slice(0, size))
        if (value && typeof value === "object" && "ref" in value)
          areas.set(value.ref, String(member(graph, area, "E2:N") ?? "world"));
  }
  const entities = (object: NObject) => {
    let o = object;
    const seen = new Set<number>();
    while (o.name !== "LE2" && !seen.has(o.id)) {
      seen.add(o.id);
      const next = graph.objects.get(parent.get(o.id)!);
      if (!isObject(next)) break;
      o = next;
    }
    return o;
  };
  const strings = (o: NObject, prefix: string) =>
    Array.from(
      { length: Number(member(graph, o, prefix + ":Count") ?? 0) },
      (_, i) => member(graph, o, `${prefix}:${i}`),
    ).filter((v): v is string => typeof v === "string");
  const zones: Zone[] = [],
    links: [string, string][] = [];
  for (const value of graph.objects.values())
    if (isObject(value)) {
      if (value.name === "ZMEA") {
        const entity = entities(value),
          location = member(graph, entity, "E4:L1"),
          ids = strings(value, "ZMEA:R");
        if (!ids.length || ids[0] === "unknown") continue;
        zones.push({
          ids,
          name: String(member(graph, value, "ZMEA:CN") ?? ids[0]),
          area: areas.get(entity.id) ?? "world",
          x: Number(member(graph, location, "X") ?? 0),
          y: Number(member(graph, location, "Y") ?? 0),
          z: Number(member(graph, location, "Z") ?? 0),
        });
      }
      if (value.name === "TRSMA")
        for (const a of strings(value, "TRSMA:L1"))
          for (const b of strings(value, "TRSMA:L2"))
            if (a !== b) links.push([a, b]);
    }
  if (!zones.length) throw new Error("地图文件中没有区域标记");
  world.zones = zones;
  world.links = links;
  return zones.length;
}
export function importLocations(graph: Graph, file: string) {
  const zone = file
    .split(/[\\/]/)
    .at(-1)!
    .replace(/_l\d+(?:_[a-z].*)?\.uzl$/i, "")
    .replace(/\.uzl$/i, "");
  const locations: typeof world.locations = [];
  for (const object of graph.objects.values())
    if (isObject(object)) {
      const path = member(graph, member(graph, object, "II:DP"), "LIDP:P");
      if (typeof path === "string") locations.push({ zone, path, name: path });
      if (object.fields.has("C1:N")) {
        const name = member(graph, object, "C1:N");
        if (typeof name === "string")
          locations.push({ zone, path: "NPC", name });
      }
    }
  world.locations = world.locations
    .filter((x) => x.zone !== zone)
    .concat(locations);
  return locations.length;
}
export function project(zone: Pick<Zone, "x" | "y" | "z">) {
  return { x: (zone.x - zone.y) * 50, y: (zone.x + zone.y) * 25 - zone.z * 30 };
}

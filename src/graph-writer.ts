// GPL-3.0-or-later; adapted from Chromdioxyde's NRBF writer and checked against its parser.
import {
  isObject,
  isArray,
  type Field,
  type Graph,
  type NObject,
  type NArray,
  type Value,
} from "./nrbf";
import { concat, int32, reference, stringRecord } from "./patches";
export const lps = (s: string) => stringRecord(1, s).slice(5);
export function primitiveBytes(type: number, value: Value) {
  if (type === 3) return new TextEncoder().encode(String(value));
  if (type === 5 || type === 18) return lps(String(value));
  const sizes: Record<number, number> = {
    1: 1,
    2: 1,
    6: 8,
    7: 2,
    8: 4,
    9: 8,
    10: 1,
    11: 4,
    12: 8,
    13: 8,
    14: 2,
    15: 4,
    16: 8,
  };
  if (!sizes[type]) throw new Error(`不支持的基础类型：${type}`);
  const bytes = new Uint8Array(sizes[type]),
    v = new DataView(bytes.buffer),
    n = Number(value);
  switch (type) {
    case 1:
      v.setUint8(0, value ? 1 : 0);
      break;
    case 2:
      v.setUint8(0, n);
      break;
    case 6:
      v.setFloat64(0, n, true);
      break;
    case 7:
      v.setInt16(0, n, true);
      break;
    case 8:
      v.setInt32(0, n, true);
      break;
    case 9:
    case 12:
      v.setBigInt64(0, BigInt(value as bigint), true);
      break;
    case 10:
      v.setInt8(0, n);
      break;
    case 11:
      v.setFloat32(0, n, true);
      break;
    case 13:
    case 16:
      v.setBigUint64(0, BigInt(value as bigint), true);
      break;
    case 14:
      v.setUint16(0, n, true);
      break;
    case 15:
      v.setUint32(0, n, true);
      break;
  }
  return bytes;
}
export function graphAllocator(graph: Graph) {
  let next =
    [...graph.objects.keys(), ...graph.libraries.keys()].reduce(
      (max, id) => Math.max(max, Math.abs(id)),
      0,
    ) + 1;
  return (negative = false) => {
    if (next >= 2147483647) throw new Error("对象 ID 已耗尽");
    const id = next++;
    return negative ? -id : id;
  };
}
export function setMember(
  object: NObject,
  name: string,
  value: Value,
  primitive?: number,
) {
  if (!object.schema) throw new Error("缺少对象字段类型");
  object.fields.set(name, { value, offset: -1, type: primitive });
  object.schema.types.set(name, primitive === undefined ? 2 : 0);
  object.schema.extra.set(
    name,
    primitive === undefined ? new Uint8Array() : new Uint8Array([primitive]),
  );
}
export function sequence(
  object: NObject,
  prefix: string,
  entries: Record<string, { value: Value; type?: number }>[],
) {
  const expression = new RegExp(
    "^" + prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ":\\d+(?::.*)?$",
  );
  for (const name of [...object.fields.keys()])
    if (expression.test(name)) {
      object.fields.delete(name);
      object.schema?.types.delete(name);
      object.schema?.extra.delete(name);
    }
  setMember(object, `${prefix}:Count`, entries.length, 8);
  entries.forEach((entry, i) => {
    for (const [part, f] of Object.entries(entry))
      setMember(object, `${prefix}:${i}${part}`, f.value, f.type);
  });
}
export function shallowClone(
  graph: Graph,
  object: NObject,
  allocate: ReturnType<typeof graphAllocator>,
): NObject {
  const id = allocate(object.id < 0),
    clone = {
      ...object,
      id,
      fields: new Map([...object.fields].map(([n, f]) => [n, { ...f }])),
      schema: object.schema
        ? {
            library: object.schema.library,
            types: new Map(object.schema.types),
            extra: new Map(object.schema.extra),
          }
        : undefined,
    };
  graph.objects.set(id, clone);
  return clone;
}
function childRefs(value: Value | undefined): number[] {
  if (!value || typeof value !== "object") return [];
  if ("ref" in value) return [value.ref];
  if (isObject(value))
    return [...value.fields.values()].flatMap((f) => childRefs(f.value));
  if (isArray(value) && Array.isArray(value.values))
    return value.values.flatMap(childRefs);
  return [];
}
export function deepClone(
  graph: Graph,
  root: NObject,
  allocate: ReturnType<typeof graphAllocator>,
) {
  const sub = new Set<number>([root.id]),
    stack = [root.id],
    parents = new Map<number, Set<number>>();
  for (const [id, value] of graph.objects)
    for (const child of childRefs(value)) {
      if (!parents.has(child)) parents.set(child, new Set());
      parents.get(child)!.add(id);
    }
  while (stack.length)
    for (const id of childRefs(graph.objects.get(stack.pop()!)))
      if (!sub.has(id)) {
        sub.add(id);
        stack.push(id);
      }
  const map = new Map<number, number>();
  for (const id of sub) {
    const o = graph.objects.get(id);
    if (
      id === root.id ||
      (typeof o !== "string" &&
        !(isObject(o) && o.name === "System.Version") &&
        (id < 0 || [...(parents.get(id) ?? [])].every((p) => sub.has(p))))
    )
      map.set(id, allocate(id < 0));
  }
  const remap = (v: Value): Value =>
    v && typeof v === "object" && "ref" in v
      ? { ref: map.get(v.ref) ?? v.ref }
      : v;
  for (const [old, id] of map) {
    const o = graph.objects.get(old);
    if (isObject(o))
      graph.objects.set(id, {
        ...o,
        id,
        fields: new Map(
          [...o.fields].map(([n, f]) => [n, { ...f, value: remap(f.value) }]),
        ),
        schema: o.schema
          ? {
              library: o.schema.library,
              types: new Map(o.schema.types),
              extra: new Map(o.schema.extra),
            }
          : undefined,
      });
    else if (isArray(o)) {
      const header = o.header?.slice();
      if (header) new DataView(header.buffer).setInt32(1, id, true);
      graph.objects.set(id, {
        ...o,
        id,
        header,
        values: Array.isArray(o.values)
          ? o.values.map(remap)
          : o.values.slice(),
      });
    } else throw new Error("复制的对象类型不受支持");
  }
  return graph.objects.get(map.get(root.id)!) as NObject;
}

export function serializeGraph(graph: Graph): Uint8Array {
  const output: Uint8Array[] = [graph.source.slice(0, 17)],
    emitted = new Set<number>(),
    queued: number[] = [];
  const allocate = graphAllocator(graph),
    negativeOwners = new Set<number>();
  for (const [id, name] of graph.libraries)
    output.push(concat(new Uint8Array([12]), int32(id), lps(name)));
  const append = (...parts: Uint8Array[]) => output.push(...parts);
  function objectRecord(id: number, value: Value) {
    if (emitted.has(id)) {
      append(reference(id));
      return;
    }
    emitted.add(id);
    if (typeof value === "string") {
      append(stringRecord(id, value));
      return;
    }
    if (isObject(value)) {
      const names = [...value.fields.keys()],
        schema = value.schema;
      if (!schema) throw new Error(`缺少类型信息：${value.name}`);
      append(
        new Uint8Array([schema.library === undefined ? 4 : 5]),
        int32(id),
        lps(value.name),
        int32(names.length),
        ...names.map(lps),
      );
      append(
        new Uint8Array(names.map((n) => schema.types.get(n) ?? 2)),
        ...names.map((n) => schema.extra.get(n) ?? new Uint8Array()),
      );
      if (schema.library !== undefined) append(int32(schema.library));
      for (const name of names) {
        const field = value.fields.get(name)!;
        if (schema.types.get(name) === 0)
          append(primitiveBytes(schema.extra.get(name)![0], field.value));
        else record(field.value);
      }
      return;
    }
    if (isArray(value)) {
      if (value.header) {
        const header = value.header.slice();
        new DataView(header.buffer).setInt32(1, id, true);
        append(header);
      } else
        append(new Uint8Array([16]), int32(id), int32(value.values.length));
      if (value.values instanceof Uint8Array) append(value.values);
      else
        for (const v of value.values)
          if (value.type !== undefined) append(primitiveBytes(value.type, v));
          else record(v);
      return;
    }
    throw new Error(`无法序列化对象 ${id}`);
  }
  function record(value: Value) {
    if (value === null) {
      append(new Uint8Array([10]));
      return;
    }
    if (typeof value === "string") {
      append(stringRecord(allocate(), value));
      return;
    }
    if (value && typeof value === "object" && "boxed" in value) {
      append(
        new Uint8Array([8, value.boxed.type!]),
        primitiveBytes(value.boxed.type!, value.boxed.value),
      );
      return;
    }
    if (value && typeof value === "object" && "ref" in value) {
      const o = graph.objects.get(value.ref);
      if (o === undefined) throw new Error(`引用对象不存在：${value.ref}`);
      if (value.ref < 0) {
        if (negativeOwners.has(value.ref))
          throw new Error("多个对象共享值类型，必须先复制");
        negativeOwners.add(value.ref);
        objectRecord(value.ref, o);
      } else {
        append(reference(value.ref));
        if (!emitted.has(value.ref)) queued.push(value.ref);
      }
      return;
    }
    if (isObject(value) || isArray(value)) {
      objectRecord(value.id, value);
      return;
    }
    throw new Error("未标注类型的基础值不能写入");
  }
  const root = graph.root;
  if (!(root && typeof root === "object" && "ref" in root))
    throw new Error("根对象引用无效");
  const rootObject = graph.objects.get(root.ref);
  if (!rootObject) throw new Error("根对象不存在");
  objectRecord(root.ref, rootObject);
  for (let i = 0; i < queued.length; i++)
    if (!emitted.has(queued[i]))
      objectRecord(queued[i], graph.objects.get(queued[i])!);
  append(new Uint8Array([11]), graph.source.subarray(graph.messageEnd + 1));
  return concat(...output);
}

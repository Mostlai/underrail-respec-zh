// MS-NRBF is read as data only; no .NET types are instantiated or executed.
export type Value =
  | null
  | boolean
  | number
  | bigint
  | string
  | { ref: number }
  | NObject
  | NArray
  | { boxed: Field };
export type Field = {
  value: Value;
  offset: number;
  end?: number;
  type?: number;
};
export type NObject = {
  id: number;
  name: string;
  fields: Map<string, Field>;
  metadataId?: number;
  schema?: {
    types: Map<string, number>;
    extra: Map<string, Uint8Array>;
    library?: number;
  };
};
export type NArray = {
  id: number;
  values: Value[] | Uint8Array;
  offset: number;
  type?: number;
  header?: Uint8Array;
};
type Metadata = {
  name: string;
  names: string[];
  types: number[];
  additional: (number | undefined)[];
  extra: Uint8Array[];
  library?: number;
};
export type Graph = {
  root: Value;
  objects: Map<number, Value>;
  strings: Map<number, { offset: number; length: number; prefixBytes: number }>;
  messageEnd: number;
  libraries: Map<number, string>;
  source: Uint8Array;
};
export const isObject = (v: Value | undefined): v is NObject =>
  !!v && typeof v === "object" && "fields" in v;
export const isArray = (v: Value | undefined): v is NArray =>
  !!v && typeof v === "object" && "values" in v;
export const resolve = (g: Graph, v: Value | undefined): Value | undefined => {
  const seen = new Set<number>();
  while (v && typeof v === "object" && "ref" in v) {
    if (seen.has(v.ref)) throw new Error("对象引用成环");
    seen.add(v.ref);
    v = g.objects.get(v.ref);
  }
  if (v && typeof v === "object" && "boxed" in v) return v.boxed.value;
  return v;
};
export const member = (g: Graph, v: Value | undefined, key: string) => {
  const o = resolve(g, v);
  return isObject(o) ? resolve(g, o.fields.get(key)?.value) : undefined;
};

export function parseGraph(data: Uint8Array): Graph {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const objects = new Map<number, Value>(),
    metadata = new Map<number, Metadata>();
  const strings: Graph["strings"] = new Map();
  const libraries = new Map<number, string>();
  let p = 0,
    work = 0,
    allocated = 0;
  const fail = (text: string): never => {
    throw new Error(`存档对象解析失败（${p}）：${text}`);
  };
  const need = (n: number) => {
    if (n < 0 || p + n > data.length) fail("数据被截断");
  };
  const u8 = () => {
    need(1);
    return data[p++];
  };
  const i32 = () => {
    need(4);
    const n = view.getInt32(p, true);
    p += 4;
    return n;
  };
  const count = (n: number, max = 200000) => {
    if (!Number.isInteger(n) || n < 0 || n > max) fail("记录数量超限");
    return n;
  };
  const string = () => {
    let size = 0,
      shift = 0,
      b: number;
    do {
      if (shift > 28) fail("字符串长度无效");
      b = u8();
      size += (b & 127) * 2 ** shift;
      shift += 7;
    } while (b & 128);
    need(size);
    const value = decoder.decode(data.subarray(p, p + size));
    p += size;
    return value;
  };
  const primitive = (type: number): Field => {
    const offset = p;
    let value: Value;
    const numeric: Record<number, [number, (at: number) => number | bigint]> = {
      6: [8, (at) => view.getFloat64(at, true)],
      7: [2, (at) => view.getInt16(at, true)],
      8: [4, (at) => view.getInt32(at, true)],
      9: [8, (at) => view.getBigInt64(at, true)],
      10: [1, (at) => view.getInt8(at)],
      11: [4, (at) => view.getFloat32(at, true)],
      12: [8, (at) => view.getBigInt64(at, true)],
      13: [8, (at) => view.getBigUint64(at, true)],
      14: [2, (at) => view.getUint16(at, true)],
      15: [4, (at) => view.getUint32(at, true)],
      16: [8, (at) => view.getBigUint64(at, true)],
    };
    if (numeric[type]) {
      const [size, read] = numeric[type];
      need(size);
      value = read(p);
      p += size;
    } else if (type === 1) {
      const b = u8();
      if (b > 1) fail("布尔值无效");
      value = !!b;
    } else if (type === 2) value = u8();
    else if (type === 5 || type === 18) value = string();
    else if (type === 3) {
      const start = p,
        first = u8(),
        size = first < 128 ? 1 : first < 224 ? 2 : first < 240 ? 3 : 4;
      need(size - 1);
      p += size - 1;
      value = decoder.decode(data.subarray(start, p));
    } else fail(`不支持的基础类型 ${type}`);
    return { value: value!, offset, end: p, type };
  };
  const put = (id: number, value: Value) => {
    if (objects.has(id)) fail("对象 ID 重复");
    objects.set(id, value);
    return { ref: id };
  };
  const additional = (type: number) => {
    if (type === 0 || type === 7) return u8();
    if (type === 3) string();
    else if (type === 4) {
      string();
      i32();
    } else if (type < 1 || type > 6) fail("未知成员类型");
    return undefined;
  };
  function classValues(
    id: number,
    meta: Metadata,
    depth: number,
    metadataId = id,
  ): Value {
    const fields = new Map<string, Field>();
    const ref = put(id, {
      id,
      name: meta.name,
      fields,
      metadataId,
      schema: {
        types: new Map(meta.names.map((n, i) => [n, meta.types[i]])),
        extra: new Map(meta.names.map((n, i) => [n, meta.extra[i]])),
        library: meta.library,
      },
    });
    meta.names.forEach((name, index) => {
      if (fields.has(name)) fail("成员名称重复");
      if (meta.types[index] === 0)
        fields.set(name, primitive(meta.additional[index]!));
      else {
        const offset = p;
        fields.set(name, { value: record(depth + 1), offset, end: p });
      }
    });
    return ref;
  }
  function elements(length: number, type: number | undefined, depth: number) {
    count(length, 1000000);
    allocated += length;
    if (allocated > 2000000) fail("数组总量超限");
    const offset = p;
    if (type === 2) {
      need(length);
      const values = data.subarray(p, p + length);
      p += length;
      return { values, offset };
    }
    const values: Value[] = [];
    while (values.length < length) {
      if (type !== undefined) values.push(primitive(type).value);
      else {
        need(1);
        if (data[p] === 13 || data[p] === 14) {
          const tag = u8(),
            n = count(tag === 13 ? u8() : i32(), length - values.length);
          if (!n) fail("空记录数量为零");
          for (let i = 0; i < n; i++) values.push(null);
        } else values.push(record(depth + 1));
      }
    }
    return { values, offset };
  }
  function record(depth: number): Value {
    if (depth > 180 || ++work > 1000000) fail("对象嵌套或数量超限");
    const start = p,
      tag = u8();
    if (tag === 12) {
      const id = i32();
      libraries.set(id, string());
      return record(depth);
    }
    if (tag === 9) return { ref: i32() };
    if (tag === 10) return null;
    if (tag === 8) return { boxed: primitive(u8()) };
    if (tag === 6) {
      const id = i32(),
        prefix = p,
        value = string();
      const length = new TextEncoder().encode(value).length;
      strings.set(id, {
        offset: p - length,
        length,
        prefixBytes: p - length - prefix,
      });
      put(id, value);
      return value;
    }
    if (tag === 1) {
      const id = i32(),
        metadataId = i32(),
        meta = metadata.get(metadataId);
      if (!meta) fail("缺少类型信息");
      return classValues(id, meta!, depth, metadataId);
    }
    if (tag === 2 || tag === 3 || tag === 4 || tag === 5) {
      const id = i32(),
        name = string(),
        n = count(i32());
      const names = Array.from({ length: n }, string),
        types =
          tag >= 4
            ? Array.from({ length: n }, u8)
            : new Array<number>(n).fill(2),
        extra: Uint8Array[] = [],
        info = types.map((t) => {
          const at = p;
          const value = additional(t);
          extra.push(data.slice(at, p));
          return value;
        });
      const library = tag === 3 || tag === 5 ? i32() : undefined;
      const meta = { name, names, types, additional: info, extra, library };
      metadata.set(id, meta);
      return classValues(id, meta, depth);
    }
    if ([7, 15, 16, 17].includes(tag)) {
      const id = i32();
      let length: number, type: number | undefined;
      if (tag === 7) {
        const shape = u8(),
          rank = count(i32(), 32);
        if (!rank || shape > 5) fail("数组维数无效");
        const lengths = Array.from({ length: rank }, () =>
          count(i32(), 1000000),
        );
        if (shape >= 3) for (let i = 0; i < rank; i++) i32();
        const bt = u8(),
          ai = additional(bt);
        type = bt === 0 ? ai : undefined;
        length = lengths.reduce((a, b) => a * b, 1);
      } else {
        length = i32();
        type = tag === 15 ? u8() : undefined;
      }
      const array: NArray = {
        id,
        values: [],
        offset: p,
        type,
        header: data.slice(start, p),
      };
      const ref = put(id, array);
      Object.assign(array, elements(length, type, depth));
      return ref;
    }
    return fail(`不支持的记录类型 ${tag}`);
  }
  if (u8() !== 0) fail("缺少 NRBF 文件头");
  const rootId = i32();
  i32();
  if (i32() !== 1 || i32() !== 0) fail("NRBF 版本不受支持");
  while (p < data.length && data[p] !== 11) record(0);
  const messageEnd = p;
  if (u8() !== 11) fail("缺少结束记录");
  if (!objects.has(rootId)) fail("缺少根对象");
  return {
    root: { ref: rootId },
    objects,
    strings,
    messageEnd,
    libraries,
    source: data,
  };
}

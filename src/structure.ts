import {
  gameItems,
  gameBlueprints,
  instanceClass,
  maximumDurability,
} from "./game-data";
import blueprintKeys from "./data/blueprint_keys.json" with { type: "json" };
import {
  parseGraph,
  isObject,
  isArray,
  member,
  resolve,
  type NObject,
  type NArray,
  type Value,
  type Graph,
} from "./nrbf";
import {
  graphAllocator,
  serializeGraph,
  deepClone,
  shallowClone,
  sequence,
  setMember,
} from "./graph-writer";
import catalog from "./data/feat_catalog.json" with { type: "json" };
import blueprints from "./data/blueprints.json" with { type: "json" };
import type { Save, Proposal } from "./save";
export type Structure = {
  removeItems: number[];
  duplicateItems: number[];
  addItems: { path: string; count: number; quality: number }[];
  addFeats: string[];
  removeFeats: number[];
  addBlueprints: string[];
  removeBlueprints: string[];
  addSpecs: Record<string, number>;
  removeSpecs: string[];
  name?: string;
  portrait?: string;
  level?: number;
  variables: Record<string, boolean | number>;
};
export const emptyStructure = (): Structure => ({
  removeItems: [],
  duplicateItems: [],
  addItems: [],
  addFeats: [],
  removeFeats: [],
  addBlueprints: [],
  removeBlueprints: [],
  addSpecs: {},
  removeSpecs: [],
  variables: {},
});
export const structureChanged = (s: Structure) =>
  Object.values(s).some((v) =>
    Array.isArray(v)
      ? v.length > 0
      : v && typeof v === "object"
        ? Object.keys(v).length > 0
        : v !== undefined,
  );
export const finalFeats = (save: Save, proposal: Proposal) =>
  proposal.feats
    .filter((_, i) => !proposal.structure.removeFeats.includes(i))
    .concat(proposal.structure.addFeats);
const requiredObject = (v: Value | undefined, what: string): NObject => {
  if (!isObject(v)) throw new Error(`未找到${what}`);
  return v;
};
const values = (g: Graph, object: NObject, prefix: string) => {
  const count = member(g, object, prefix + ":Count");
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 10000
  )
    throw new Error("列表数量无效");
  return Array.from(
    { length: count },
    (_, i) => object.fields.get(`${prefix}:${i}`)?.value ?? null,
  );
};
export const blueprintCatalog = blueprints;
export const canonicalBlueprint = (id: string) => id.toLowerCase();
function sortedList(
  g: Graph,
  sl: NObject,
  entries: [Value, Value][],
  allocate: ReturnType<typeof graphAllocator>,
) {
  for (const [memberName, col] of [
    ["keys", 0],
    ["values", 1],
  ] as const) {
    const id = allocate(),
      arr: NArray = { id, offset: -1, values: entries.map((e) => e[col]) };
    g.objects.set(id, arr);
    setMember(sl, memberName, { ref: id });
  }
  setMember(sl, "_size", entries.length, 8);
  setMember(sl, "version", Number(member(g, sl, "version") ?? 0) + 1, 8);
  for (const name of ["keyList", "valueList"])
    if (sl.fields.has(name)) setMember(sl, name, null);
}
const cultureCompare = (a: string, b: string) =>
  a.replace(/[-']/g, "").localeCompare(b.replace(/[-']/g, ""), "en");
export function structureErrors(
  save: Save,
  proposal: Proposal,
  ids: Record<string, string>,
  unlocked = false,
) {
  const s = proposal.structure,
    errors: string[] = [];
  for (const group of [
    s.removeItems,
    s.duplicateItems,
    s.removeFeats,
    s.addFeats,
    s.addBlueprints,
    s.removeBlueprints,
    s.removeSpecs,
  ])
    if (new Set<string | number>(group).size !== group.length)
      errors.push("同一项操作不能重复添加");
  for (const slot of [...s.removeItems, ...s.duplicateItems])
    if (
      !Number.isInteger(slot) ||
      !save.extended.items.some((i) => i.slot === slot)
    )
      errors.push(`无效的背包槽位：${slot}`);
  for (const slot of s.removeFeats)
    if (
      !Number.isInteger(slot) ||
      !save.feats[slot] ||
      ["Psi Empathy", "Advanced Psi Empathy"].includes(save.feats[slot].name)
    )
      errors.push(`不可删除的专长槽位：${slot}`);
  for (const name of s.addFeats)
    if (!ids[name] || ["Psi Empathy", "Advanced Psi Empathy"].includes(name))
      errors.push(`不可添加的专长：${name}`);
  if (
    s.name !== undefined &&
    (!s.name.trim() ||
      new TextEncoder().encode(s.name).length > 128 ||
      /[\x00-\x1f]/.test(s.name))
  )
    errors.push("角色名不能为空、含控制字符或超过 128 字节");
  if (s.portrait !== undefined && !/^[a-zA-Z0-9_-]{1,80}$/.test(s.portrait))
    errors.push("头像 ID 只能包含字母、数字、横线和下划线");
  if (
    s.level !== undefined &&
    (!Number.isInteger(s.level) || s.level < 1 || s.level > 30)
  )
    errors.push("修改等级必须为 1–30");
  for (const id of s.addBlueprints)
    if (
      !(blueprintKeys as Record<string, string>)[canonicalBlueprint(id)] &&
      !gameBlueprints.has(canonicalBlueprint(id))
    )
      errors.push(`未知蓝图：${id}`);
  for (const id of s.removeBlueprints)
    if (!save.extended.character.blueprints.includes(id))
      errors.push(`未学过的蓝图：${id}`);
  for (const [name, value] of Object.entries(s.addSpecs)) {
    const rule = (
      catalog.specs as Record<string, { feat: string; max: number | null }>
    )[name];
    if (
      !rule ||
      rule.max === null ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > rule.max
    )
      errors.push(`专精 ${name} 的点数无效`);
    if (rule && !finalFeats(save, proposal).some((n) => ids[n] === rule.feat))
      errors.push(`专精 ${name} 缺少对应专长`);
  }
  for (const name of s.removeSpecs)
    if (!save.extended.character.scalars.some((v) => v.id === `spec:${name}`))
      errors.push(`无效专精：${name}`);
  for (const [name, value] of Object.entries(s.variables))
    if (
      !/^[\w.:-]{1,180}$/.test(name) ||
      (typeof value !== "boolean" &&
        (!Number.isInteger(value) || value < -2147483648 || value > 2147483647))
    )
      errors.push(`变量 ${name} 的键名或值无效`);
  if (
    s.addItems.length + s.duplicateItems.length + save.extended.inventoryCount >
      10000 ||
    s.addFeats.length > 1000
  )
    errors.push("新增记录数量超限");
  for (const item of s.addItems)
    if (
      !/^[\w\\/-]+$/.test(item.path) ||
      !Number.isInteger(item.count) ||
      item.count < 1 ||
      item.count > 999999 ||
      !Number.isInteger(item.quality) ||
      item.quality < 0 ||
      item.quality > 999
    )
      errors.push("新增物品路径、数量或品质无效");
  return errors;
}

export function applyStructure(
  payload: Uint8Array,
  save: Save,
  proposal: Proposal,
  ids: Record<string, string>,
) {
  const op = proposal.structure;
  if (!structureChanged(op)) return payload;
  const graph = parseGraph(payload),
    allocate = graphAllocator(graph),
    pc = requiredObject(member(graph, graph.root, "TG:PC"), "玩家对象");
  if (op.name !== undefined) setMember(pc, "C1:N", op.name);
  if (op.portrait !== undefined)
    setMember(pc, "C1:P2", op.portrait.toLowerCase());
  if (op.level !== undefined) setMember(pc, "C1:L", op.level, 8);
  const inventory = requiredObject(member(graph, pc, "C1:B"), "背包");
  const originalItems = values(graph, inventory, "IC:I"),
    itemEntries = originalItems.filter((_, i) => !op.removeItems.includes(i));
  function freshGuid(item: NObject) {
    const guid = member(graph, item, "II:I");
    if (!isObject(guid)) throw new Error("物品缺少唯一标识");
    const copy = shallowClone(graph, guid, allocate);
    for (const [name, field] of copy.fields)
      if (field.type !== undefined) {
        const random = new Uint32Array(1);
        crypto.getRandomValues(random);
        setMember(
          copy,
          name,
          field.type === 8
            ? random[0] | 0
            : field.type === 7
              ? (random[0] << 16) >> 16
              : random[0] & 255,
          field.type,
        );
      }
    setMember(item, "II:I", { ref: copy.id });
  }
  for (const slot of op.duplicateItems) {
    const item = deepClone(
      graph,
      requiredObject(resolve(graph, originalItems[slot]), "物品对象"),
      allocate,
    );
    freshGuid(item);
    itemEntries.push({ ref: item.id });
  }
  for (const request of op.addItems) {
    const path = request.path.replaceAll("/", "\\"),
      allItems = [...graph.objects.values()]
        .filter(isObject)
        .filter((o) => o.fields.has("II:DP"));
    const same = allItems.find(
      (o) =>
        String(
          member(graph, member(graph, o, "II:DP"), "LIDP:P") ?? "",
        ).toLowerCase() === path.toLowerCase(),
    );
    const imported = gameItems.get(path.toLowerCase());
    if (!same && !imported)
      throw new Error(`存档中没有 ${path} 的模板；请先导入游戏物品文件`);
    if (imported && request.count > imported.maxStack)
      throw new Error(`物品数量超过游戏上限 ${imported.maxStack}`);
    const targetClass = imported ? instanceClass[imported.cls] : same!.name;
    const template =
      same ?? allItems.find((o) => o.name === targetClass) ?? allItems[0];
    if (!template) throw new Error("没有可复用的物品实例");
    const item = deepClone(graph, template, allocate);
    if (item.name !== targetClass) {
      for (const key of [...item.fields.keys()])
        if (!key.startsWith("II:")) {
          item.fields.delete(key);
          item.schema?.types.delete(key);
          item.schema?.extra.delete(key);
        }
      item.name = targetClass;
      if (targetClass === "CII") setMember(item, "CII:QL", 0, 8);
      if (targetClass === "WII") setMember(item, "WII:A:Count", 0, 8);
    }
    if (imported && !same) {
      const lidp = allItems
        .map((o) => member(graph, o, "II:DP"))
        .filter(isObject)
        .find((o) => o.fields.has("LIDP:P"));
      if (!lidp) throw new Error("没有可复用的物品路径类型");
      const dp = shallowClone(graph, lidp, allocate);
      dp.name = `LIDP#G1>${imported.cls}#-`;
      setMember(dp, "LIDP:P", imported.path);
      setMember(item, "II:DP", { ref: dp.id });
    }
    if (imported) {
      setMember(item, "II:B", imported.battery, 6);
      setMember(item, "II:D", maximumDurability(imported) ?? 0, 6);
      const cp = member(graph, item, "II:CP");
      if (isObject(cp) && cp.fields.has("PC:P:Count")) sequence(cp, "PC:P", []);
      if (item.fields.has("II:F:Count")) sequence(item, "II:F", []);
      if (item.fields.has("WII:A:Count")) sequence(item, "WII:A", []);
    }
    freshGuid(item);
    setMember(item, "II:S", request.count, 8);
    if (item.fields.has("CII:QL") && request.quality > 0)
      setMember(
        item,
        "CII:QL",
        imported?.quality === false ? 0 : request.quality,
        8,
      );
    itemEntries.push({ ref: item.id });
  }
  if (op.removeItems.length || op.duplicateItems.length || op.addItems.length)
    sequence(
      inventory,
      "IC:I",
      itemEntries.map((value) => ({ "": { value } })),
    );
  if (op.addFeats.length || op.removeFeats.length) {
    const owner = requiredObject(member(graph, pc, "C1:F"), "专长列表"),
      refs = values(graph, owner, "F:F"),
      keep = refs.filter((_, i) => !op.removeFeats.includes(i));
    const template = refs.map((v) => resolve(graph, v)).find(isObject);
    if (!template && op.addFeats.length)
      throw new Error("没有可复用的专长记录");
    for (const name of op.addFeats) {
      const feat = shallowClone(graph, template!, allocate);
      setMember(feat, "FR:FTN", ids[name]);
      keep.push({ ref: feat.id });
    }
    sequence(
      owner,
      "F:F",
      keep.map((value) => ({ "": { value } })),
    );
  }
  if (op.addBlueprints.length || op.removeBlueprints.length) {
    const sl = requiredObject(member(graph, pc, "PC1:B"), "蓝图列表"),
      k = member(graph, sl, "keys"),
      v = member(graph, sl, "values"),
      n = Number(member(graph, sl, "_size"));
    if (
      !isArray(k) ||
      !isArray(v) ||
      !Array.isArray(k.values) ||
      !Array.isArray(v.values) ||
      n > v.values.length
    )
      throw new Error("蓝图列表结构不完整");
    const entries: [Value, Value][] = Array.from({ length: n }, (_, i) => [
      k.values[i] as Value,
      v.values[i] as Value,
    ]);
    const id = (v: Value) => String(member(graph, v, "IBR:IBFTN") ?? "");
    const keep = entries.filter((e) => !op.removeBlueprints.includes(id(e[1]))),
      template = entries.map((e) => resolve(graph, e[1])).find(isObject);
    for (const add of op.addBlueprints)
      if (!keep.some((e) => id(e[1]) === canonicalBlueprint(add))) {
        if (!template) throw new Error("没有已学习的蓝图可作为结构模板");
        const obj = shallowClone(graph, template, allocate),
          key = canonicalBlueprint(add);
        setMember(obj, "IBR:IBFTN", key);
        keep.push([
          gameBlueprints.get(key) ??
            (blueprintKeys as Record<string, string>)[key],
          { ref: obj.id },
        ]);
      }
    keep.sort((a, b) =>
      cultureCompare(
        String(resolve(graph, a[0])),
        String(resolve(graph, b[0])),
      ),
    );
    sortedList(graph, sl, keep, allocate);
  }
  if (Object.keys(op.addSpecs).length || op.removeSpecs.length) {
    const n = Number(member(graph, pc, "C1:SPC:Count") ?? 0),
      entries = Array.from({ length: n }, (_, i) => ({
        ":Key": { value: pc.fields.get(`C1:SPC:${i}:Key`)!.value },
        ":Value": { value: pc.fields.get(`C1:SPC:${i}:Value`)!.value },
      })).filter(
        (e) =>
          !op.removeSpecs.includes(String(resolve(graph, e[":Key"].value))),
      );
    let template = [...graph.objects.values()]
      .filter(isObject)
      .find((o) => o.fields.has("SNF:V") && o.fields.has("SNF:M"));
    if (!template && Object.keys(op.addSpecs).length) {
      const base = [...graph.objects.values()]
        .filter(isObject)
        .find((o) => o.schema?.library !== undefined);
      if (!base) throw new Error("缺少游戏类型库");
      template = {
        id: allocate(),
        name: "SNF",
        fields: new Map(),
        schema: {
          library: base.schema!.library,
          types: new Map(),
          extra: new Map(),
        },
      };
      graph.objects.set(template.id, template);
      setMember(template, "SNF:V", 0, 8);
      setMember(template, "SNF:M", 0, 8);
    }
    for (const [name, value] of Object.entries(op.addSpecs)) {
      const existing = entries.find(
          (e) => resolve(graph, e[":Key"].value) === name,
        ),
        obj = existing
          ? requiredObject(resolve(graph, existing[":Value"].value), "专精")
          : shallowClone(graph, template!, allocate);
      setMember(obj, "SNF:V", value, 8);
      setMember(obj, "SNF:M", value, 8);
      if (!existing)
        entries.push({
          ":Key": { value: name },
          ":Value": { value: { ref: obj.id } },
        });
    }
    sequence(pc, "C1:SPC", entries);
  }
  if (Object.keys(op.variables).length) {
    const gp = requiredObject(member(graph, graph.root, "TG:GP"), "全局变量"),
      refs = values(graph, gp, "PC:P");
    const vars = refs.map((v) => requiredObject(resolve(graph, v), "变量"));
    for (const [key, value] of Object.entries(op.variables)) {
      let obj = vars.find((o) => member(graph, o, "P:N") === key);
      if (!obj) {
        const template = vars.find(
          (o) => typeof member(graph, o, "P:V") === typeof value,
        );
        if (!template) throw new Error("没有对应类型的变量模板");
        obj = shallowClone(graph, template, allocate);
        setMember(obj, "P:N", key);
        refs.push({ ref: obj.id });
        vars.push(obj);
      }
      const field = obj.fields.get("P:V"),
        raw = field?.value;
      const type =
        raw && typeof raw === "object" && "boxed" in raw
          ? raw.boxed.type
          : field?.type;
      if (type !== 1 && type !== 8)
        throw new Error(`变量 ${key} 不是布尔值或整数`);
      if ((type === 1) !== (typeof value === "boolean"))
        throw new Error(`变量 ${key} 的类型与原存档不一致`);
      if (raw && typeof raw === "object" && "boxed" in raw)
        setMember(obj, "P:V", { boxed: { value, offset: -1, type } });
      else setMember(obj, "P:V", value, type);
    }
    sequence(
      gp,
      "PC:P",
      refs.map((value) => ({ "": { value } })),
    );
  }
  return serializeGraph(graph);
}

export function verifyStructure(before: Save, proposal: Proposal, after: Save) {
  const s = proposal.structure;
  if (after.extended.errors.length)
    throw new Error("结构修改后部分数据无法解析");
  if (
    after.extended.inventoryCount !==
    before.extended.inventoryCount -
      s.removeItems.length +
      s.duplicateItems.length +
      s.addItems.length
  )
    throw new Error("背包数量校验失败");
  if (
    (s.name !== undefined && after.extended.character.name !== s.name) ||
    (s.level !== undefined && after.extended.character.level !== s.level) ||
    (s.portrait !== undefined &&
      after.extended.character.portrait !== s.portrait.toLowerCase())
  )
    throw new Error("角色修改回读失败");
  for (const scalar of before.extended.character.scalars) {
    if (scalar.group === "specs" && s.removeSpecs.includes(scalar.name))
      continue;
    const expected = proposal.extra.scalars[scalar.id] ?? scalar.field.value;
    if (scalar.group === "specs" && s.addSpecs[scalar.name] !== undefined)
      continue;
    if (
      after.extended.character.scalars.find((v) => v.id === scalar.id)?.field
        .value !== expected
    )
      throw new Error(`数值回读不匹配：${scalar.name}`);
  }
  for (const [id, value] of Object.entries(s.addSpecs))
    if (
      after.extended.character.scalars.find((v) => v.id === `spec:${id}`)?.field
        .value !== value
    )
      throw new Error("新增专精回读失败");
  const expectedBp = new Set(
    before.extended.character.blueprints
      .filter((id) => !s.removeBlueprints.includes(id))
      .concat(s.addBlueprints.map(canonicalBlueprint)),
  );
  if (
    after.extended.character.blueprints.length !== expectedBp.size ||
    after.extended.character.blueprints.some((id) => !expectedBp.has(id))
  )
    throw new Error("蓝图回读失败");
  for (const [key, value] of Object.entries(s.variables))
    if (
      after.extended.character.variables.find((v) => v.name === key)?.value !==
      String(value)
    )
      throw new Error(`变量回读失败：${key}`);
  for (const item of before.extended.items)
    if (!s.removeItems.includes(item.slot)) {
      const actual = after.extended.items.find(
        (i) => i.objectId === item.objectId,
      );
      if (
        !actual ||
        actual.path !== item.path ||
        actual.stack?.value !==
          (proposal.extra.stacks[item.slot] ?? item.stack?.value) ||
        actual.quality?.value !==
          (proposal.extra.qualities[item.slot] ?? item.quality?.value)
      )
        throw new Error("已有物品回读不匹配");
    }
}

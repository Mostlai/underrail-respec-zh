import {
  isObject,
  isArray,
  member,
  type Graph,
  type NObject,
  type Field,
} from "./nrbf";
import catalog from "./data/feat_catalog.json" with { type: "json" };
import type { Editable } from "./extended";
export type Scalar = {
  id: string;
  name: string;
  field: Editable;
  same: Editable[];
  group: "character" | "oddities" | "specs" | "attitudes";
};
export type Character = {
  name: string;
  level: number | null;
  portrait: string;
  scalars: Scalar[];
  blueprints: string[];
  variables: { name: string; value: string }[];
  errors: string[];
};
export function numericField(
  field: Field | undefined,
  min: number,
  max: number,
): Editable | null {
  if (
    !field ||
    ![6, 8, 11].includes(field.type ?? -1) ||
    typeof field.value !== "number" ||
    !Number.isFinite(field.value) ||
    field.value < 0
  )
    return null;
  return {
    value: field.value,
    offset: field.offset,
    type: field.type!,
    min,
    max,
  };
}
export function readCharacter(g: Graph): Character {
  const player = member(g, g.root, "TG:PC");
  const result: Character = {
    name: "",
    level: null,
    portrait: "",
    scalars: [],
    blueprints: [],
    variables: [],
    errors: [],
  };
  if (!isObject(player)) return result;
  result.name = String(member(g, player, "C1:N") ?? "");
  result.level =
    typeof member(g, player, "C1:L") === "number"
      ? Number(member(g, player, "C1:L"))
      : null;
  result.portrait = String(member(g, player, "C1:P2") ?? "");
  const add = (
    id: string,
    name: string,
    f: Field | undefined,
    max: number,
    group: Scalar["group"],
    same: Editable[] = [],
  ) => {
    const field = numericField(f, 0, max);
    if (field) result.scalars.push({ id, name, field, same, group });
  };
  for (const [key, name, max] of [
    ["PC1:E", "经验", 2147483647],
    ["PC1:BAPC", "未分配属性点", 1000],
    ["PC1:SPC", "未分配技能点", 100000],
    ["PC1:FC", "未分配专长点", 1000],
    ["PC1:SP", "未分配专精点", 1000],
  ] as const)
    add(key, name, player.fields.get(key), max, "character");
  const hp = member(g, member(g, player, "C1:D2"), "CD1:H"),
    maximum = member(g, hp, "BV:MX");
  if (isObject(hp) && typeof maximum === "number" && maximum > 0)
    add("health", "当前生命值", hp.fields.get("BV:V"), maximum, "character");
  const pc = player;
  function entries(prefix: string, group: Scalar["group"]) {
    const count = member(g, player, `${prefix}:Count`);
    if (count === undefined) return;
    if (
      typeof count !== "number" ||
      !Number.isInteger(count) ||
      count < 0 ||
      count > 10000
    ) {
      result.errors.push(`${prefix} 记录数量无效`);
      return;
    }
    const found: Scalar[] = [];
    for (let i = 0; i < count; i++) {
      const name = member(g, player, `${prefix}:${i}:Key`),
        f = pc.fields.get(`${prefix}:${i}:Value`);
      if (typeof name !== "string" || !f) {
        result.errors.push(`${prefix} 记录不完整`);
        return;
      }
      if (group === "specs") {
        const obj = member(g, player, `${prefix}:${i}:Value`),
          rule = (
            catalog.specs as Record<
              string,
              { max: number | null; name: string; feat: string }
            >
          )[name];
        if (!isObject(obj)) {
          result.errors.push("专精记录无效");
          return;
        }
        const value = numericField(obj.fields.get("SNF:V"), 0, rule?.max ?? 0),
          mirror = numericField(obj.fields.get("SNF:M"), 0, rule?.max ?? 0);
        if (value && mirror && rule && rule.max !== null)
          found.push({
            id: `spec:${name}`,
            name,
            field: value,
            same: [mirror],
            group,
          });
      } else if (group === "attitudes") {
        const obj = member(g, player, `${prefix}:${i}:Value`);
        if (isObject(obj)) {
          const value = numericField(obj.fields.get("value__"), 0, 4);
          if (value && value.value <= 4)
            found.push({
              id: `attitude:${name}`,
              name,
              field: value,
              same: [],
              group,
            });
        }
      } else {
        const value = numericField(f, 0, 100000);
        if (value)
          found.push({
            id: `oddity:${name}`,
            name,
            field: value,
            same: [],
            group,
          });
      }
    }
    result.scalars.push(...found);
  }
  entries("PC1:O", "oddities");
  entries("C1:SPC", "specs");
  entries("C1:PA1", "attitudes");
  const bp = member(g, player, "PC1:B"),
    values = member(g, bp, "values"),
    size = member(g, bp, "_size");
  if (
    isArray(values) &&
    Array.isArray(values.values) &&
    typeof size === "number" &&
    size >= 0 &&
    size <= values.values.length
  ) {
    result.blueprints = values.values
      .slice(0, size)
      .map((v) => member(g, v, "IBR:IBFTN"))
      .filter((v): v is string => typeof v === "string");
  }
  const vars = member(g, g.root, "TG:GP"),
    count = member(g, vars, "PC:P:Count");
  if (typeof count === "number" && count >= 0 && count <= 100000)
    for (let i = 0; i < count; i++) {
      const obj = member(g, vars, `PC:P:${i}`),
        name = member(g, obj, "P:N"),
        value = member(g, obj, "P:V");
      if (
        typeof name === "string" &&
        (value === null ||
          ["string", "number", "boolean", "bigint"].includes(typeof value))
      )
        result.variables.push({ name, value: String(value) });
    }
  return result;
}
export const emptyCharacter = (): Character => ({
  name: "",
  level: null,
  portrait: "",
  scalars: [],
  blueprints: [],
  variables: [],
  errors: [],
});
export const readNumber = (view: DataView, f: Editable) =>
  f.type === 6
    ? view.getFloat64(f.offset, true)
    : f.type === 11
      ? view.getFloat32(f.offset, true)
      : view.getInt32(f.offset, true);
export function writeNumber(view: DataView, f: Editable, value: number) {
  if (readNumber(view, f) !== f.value) throw new Error("字段与原存档不匹配");
  if (f.type === 6) view.setFloat64(f.offset, value, true);
  else if (f.type === 11) view.setFloat32(f.offset, value, true);
  else view.setInt32(f.offset, value, true);
}

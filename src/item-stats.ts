import { gameItems } from "./game-data";
import {
  isObject,
  member,
  resolve,
  type Graph,
  type NObject,
  type Value,
} from "./nrbf";
import type { Save } from "./save";
import buildCatalog from "./data/builds.json" with { type: "json" };
export type ItemStats = {
  name: string;
  path: string;
  family: string;
  values: Record<string, number>;
  text: Record<string, string>;
};
export const DAMAGE = [
  "机械",
  "热能",
  "寒冷",
  "电击",
  "酸蚀",
  "能量",
  "未知",
  "生物",
];
const GUNS: Record<number, string> = {
  0: "pistol",
  1: "smg",
  2: "assault rifle",
  3: "sniper rifle",
  4: "shotgun",
  5: "crossbow",
  7: "grenade launcher",
  9: "light machine gun",
  10: "minigun",
  11: "rocket launcher",
};
const LIGHT = new Set(["pistol", "energy pistol", "knife"]);
const names: Record<string, string> = {
  damage: "平均伤害",
  ap: "动作点",
  perAP: "每动作点伤害",
  yourPerAP: "按当前技能的伤害/AP",
  crit: "暴击率",
  critDamage: "暴击倍率",
  precision: "精度加成",
  strength: "力量要求",
  range: "最佳射程",
  maxRange: "最大射程",
  magazine: "弹匣容量",
  penalty: "护甲惩罚",
  level: "物品等级",
  weight: "重量",
};
export const statName = (key: string) =>
  names[key] ??
  key
    .replace(/^dr_(\d+)$/, (_, n) => `${DAMAGE[Number(n)] ?? n}抗性`)
    .replace(/^dt_(\d+)$/, (_, n) => `${DAMAGE[Number(n)] ?? n}门槛`);
export function statsFromDefinition(
  graph: Graph,
  root: NObject,
  name: string,
  path: string,
  skills: Record<string, number> = {},
): ItemStats {
  const values: Record<string, number> = {},
    text: Record<string, string> = {};
  const n = (key: string, o: Value = root) => {
    const v = member(graph, o, key);
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
  };
  const seq = (prefix: string) =>
    Array.from({ length: Math.min(1000, n(prefix + ":Count")) }, (_, i) =>
      member(graph, root, `${prefix}:${i}`),
    ).filter(isObject);
  let family = root.name;
  if (root.name === "WI") {
    const wt = n("WI:WT"),
      visual = String(member(graph, root, "WI:WVM") ?? "");
    family =
      wt === 6
        ? ((
            {
              "": "fist",
              k: "knife",
              s: "sledgehammer",
              c: "crowbar",
              xpbls: "spear",
              xpblm: "sword",
            } as Record<string, string>
          )[visual] ?? "melee")
        : wt === 0 && ["ep", "ap"].includes(visual)
          ? "energy pistol"
          : (GUNS[wt] ?? "weapon");
    const damage = seq("WI:D");
    values.damage =
      damage.reduce((sum, d) => sum + (n("L", d) + n("U", d)) / 2, 0) *
      Math.max(1, n("WI:EB"));
    text.damage = damage
      .map((d) => `${n("L", d)}–${n("U", d)} ${DAMAGE[n("T", d)] ?? "未知"}`)
      .join(" + ");
    values.ap = n("WI:AP");
    if (values.ap > 0) {
      values.perAP = values.damage / values.ap;
      const skill = [
        "light machine gun",
        "minigun",
        "grenade launcher",
        "rocket launcher",
      ].includes(family)
        ? "Heavy Guns"
        : [
              "knife",
              "fist",
              "sledgehammer",
              "sword",
              "spear",
              "crowbar",
              "melee",
            ].includes(family)
          ? "Melee"
          : family === "crossbow"
            ? "Crossbows"
            : "Guns";
      values.yourPerAP =
        values.perAP *
        (1 + ((LIGHT.has(family) ? 0.5 : 0.7) * (skills[skill] ?? 0)) / 100);
    }
    for (const [field, key] of [
      ["WI:CSC", "crit"],
      ["WI:CDB", "critDamage"],
      ["WI:PB", "precision"],
      ["WI:MS", "strength"],
      ["WI:OR", "range"],
      ["WI:MR", "maxRange"],
      ["WI:M", "magazine"],
    ] as const)
      values[key] = n(field);
  } else if (["ASI", "HI", "BI", "BI1"].includes(root.name)) {
    for (const p of seq("AI1:DR")) {
      values[`dr_${n("T", p)}`] = n("R", p);
      values[`dt_${n("T", p)}`] = n("V", p);
    }
    values.penalty = n("AI1:E");
    values.strength = n("AT1:S");
  }
  values.level = n("I:L");
  values.weight = n("I:W");
  return { name, path, family, values, text };
}
export function itemStats(
  graph: Graph,
  item: Value | undefined,
  skills: Record<string, number>,
): ItemStats | undefined {
  const object = resolve(graph, item);
  if (!isObject(object)) return;
  const dp = member(graph, object, "II:DP"),
    embedded = member(graph, dp, "IIDP:D"),
    path = member(graph, dp, "LIDP:P");
  if (isObject(embedded))
    return statsFromDefinition(
      graph,
      embedded,
      String(member(graph, embedded, "I:N") ?? embedded.name),
      `custom:${embedded.name}`,
      skills,
    );
  if (typeof path === "string") {
    const data = gameItems.get(path.toLowerCase());
    if (data)
      return statsFromDefinition(
        data.graph,
        data.root,
        data.name,
        path,
        skills,
      );
  }
}
export function equippedStats(save: Save, graph: Graph) {
  const player = member(graph, graph.root, "TG:PC"),
    gear = member(graph, player, "C1:G"),
    skills = Object.fromEntries(save.skills.map((s) => [s.name, s.effective])),
    rows: { slot: string; stats: ItemStats }[] = [];
  const fields: [string, string][] = [
    ["CGS:H", "头部"],
    ["CGS:A", "护甲"],
    ["CGS:B", "腰带"],
    ["CGS:B1", "靴子"],
    ["CGS:SE", "护盾"],
  ];
  for (let i = 0; i < Number(member(graph, gear, "CGS:W:Count") ?? 0); i++)
    fields.push([`CGS:W:${i}:Value`, `武器 ${i + 1}`]);
  for (const [key, slot] of fields) {
    const result = itemStats(
      graph,
      member(graph, member(graph, gear, key), "IS:I"),
      skills,
    );
    if (result) rows.push({ slot, stats: result });
  }
  return rows;
}
const buildNames: Record<string, string> = {
  assault: "突击步枪",
  sniper: "狙击枪",
  smg: "微冲",
  pistol: "手枪",
  shotgun: "霰弹枪",
  heavyguns: "重型枪械",
  crossbow: "弩",
  knife: "潜行匕首",
  unarmed: "徒手 / 灵能武僧",
  sledgehammer: "大锤",
  spear: "长矛",
  sword: "刀剑",
  throwing: "投掷",
  psi: "灵能",
};
export function detectBuilds(
  save: Save,
  equipped: { stats: ItemStats }[] = [],
) {
  const skills = Object.fromEntries(save.skills.map((s) => [s.name, s.base])),
    feats = new Set(save.feats.map((f) => f.id)),
    families = new Set(equipped.map((e) => e.stats.family));
  return buildCatalog
    .map((build) => {
      const points = build.skills.map((n) => skills[n] ?? 0),
        score =
          Math.max(...points, 0) +
          0.25 * points.slice(1).reduce((a, b) => a + b, 0) +
          25 * build.feats.filter((f) => feats.has(f)).length +
          (build.families.some((f) => families.has(f)) ? 60 : 0);
      return { ...build, name: buildNames[build.id] ?? build.name, score };
    })
    .sort((a, b) => b.score - a.score);
}

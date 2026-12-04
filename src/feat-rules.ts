import catalog from "./data/feat_catalog.json" with { type: "json" };
export type Requirement = {
  kind: string;
  min?: number;
  attribute?: string;
  modified?: boolean;
  skills?: string[];
  feats?: string[];
  abilities?: string[];
};
export const binaryRules = catalog.rules as Record<string, Requirement[]>;
const PSI = [
  "Thought Control",
  "Psychokinesis",
  "Metathermics",
  "Temporal Manipulation",
];
export function featProblems(
  name: string,
  attrs: Record<string, number>,
  skills: Record<string, number>,
  level: number,
  featIds: string[],
  psi: string[],
  display: (name: string) => string,
  idNames: Record<string, string>,
  modifiedAttrs = attrs,
  modifiedSkills = skills,
) {
  const problems: string[] = [];
  for (const r of binaryRules[name] ?? []) {
    const a = r.modified ? modifiedAttrs : attrs,
      s = r.modified ? modifiedSkills : skills;
    switch (r.kind) {
      case "attribute":
        if ((a[r.attribute!] ?? 0) < r.min!)
          problems.push(`${display(r.attribute!)} ≥ ${r.min}`);
        break;
      case "skill":
        if (!r.skills?.some((n) => (s[n] ?? 0) >= r.min!))
          problems.push(`${r.skills?.map(display).join(" / ")} ≥ ${r.min}`);
        break;
      case "any_psi":
        if (!PSI.some((n) => (s[n] ?? 0) >= r.min!))
          problems.push(`任一灵能技能 ≥ ${r.min}`);
        break;
      case "level":
        if (level < r.min!) problems.push(`等级 ≥ ${r.min}`);
        break;
      case "feat":
        if (!r.feats?.some((f) => featIds.includes(f)))
          problems.push(
            `需要专长：${r.feats?.map((f) => display(idNames[f] ?? f)).join(" / ")}`,
          );
        break;
      case "not_feat":
        if (r.feats?.some((f) => featIds.includes(f)))
          problems.push(
            `互斥专长：${r.feats.map((f) => display(idNames[f] ?? f)).join(" / ")}`,
          );
        break;
      case "psi":
        if (!r.abilities?.some((id) => psi.includes(id.toLowerCase())))
          problems.push(`需已学灵能：${r.abilities?.join(" / ")}`);
        break;
      case "only_one_increased_base_ability":
        if (
          featIds.filter(
            (f) => f.startsWith("increased") && f !== "increasedbaseability",
          ).length > 1
        )
          problems.push("属性提升专长只能选择一种");
        break;
      case "only_one_empowered_invocation":
        if (
          featIds.filter((f) => f.startsWith("empoweredinvocation")).length > 1
        )
          problems.push("强化灵能专长只能选择一种");
        break;
      default:
        problems.push(`未支持的前置规则：${r.kind}`);
    }
  }
  return problems;
}

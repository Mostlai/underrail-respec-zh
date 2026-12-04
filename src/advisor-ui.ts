import { parseGraph } from "./nrbf";
import { gameItems } from "./game-data";
import {
  itemStats,
  equippedStats,
  statsFromDefinition,
  detectBuilds,
  statName,
  type ItemStats,
} from "./item-stats";
import type { Save } from "./save";
export const advisorMarkup = `<section id="advisor-panel" role="tabpanel" aria-labelledby="tab-advisor" hidden><h2>装备对比</h2><p class="table-note">自制物品直接从存档读取；普通物品需先导入游戏数据。伤害估算不包含暴击、目标护甲、弹药、临时增益和全部专长效果。</p><div class="table-toolbar"><select id="compare-left" aria-label="对比物品一"></select><select id="compare-right" aria-label="对比物品二"></select></div><div class="table-scroll"><table><thead><tr><th>属性</th><th id="compare-name-left"></th><th id="compare-name-right"></th></tr></thead><tbody id="compare-stats"></tbody></table></div><h2>构筑识别</h2><p id="build-result" class="table-note"></p><h2>已导入武器排行</h2><label>武器类型<select id="weapon-family" aria-label="武器类型排行"></select></label><div class="table-scroll"><table><thead><tr><th>武器</th><th>伤害 / AP</th><th>按当前技能</th><th>力量要求</th></tr></thead><tbody id="weapon-ranking"></tbody></table></div></section>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const fmt = (n: number | undefined) =>
  n === undefined ? "—" : Number(n.toFixed(2)).toString();
const cell = (text: string) => {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
};
export function advisorUI(getSave: () => Save | undefined) {
  let items: ItemStats[] = [];
  function compare() {
    const a = items[Number(el<HTMLSelectElement>("compare-left").value)],
      b = items[Number(el<HTMLSelectElement>("compare-right").value)];
    el("compare-name-left").textContent = a?.name ?? "无可对比物品";
    el("compare-name-right").textContent = b?.name ?? "";
    const keys = new Set([
      ...Object.keys(a?.values ?? {}),
      ...Object.keys(b?.values ?? {}),
    ]);
    el("compare-stats").replaceChildren(
      ...[...keys].map((key) => {
        const row = document.createElement("tr");
        row.append(
          cell(statName(key)),
          cell(a?.text[key] ?? fmt(a?.values[key])),
          cell(b?.text[key] ?? fmt(b?.values[key])),
        );
        return row;
      }),
    );
  }
  function rank() {
    const family = el<HTMLSelectElement>("weapon-family").value;
    const rows = items
      .filter((i) => i.family === family && i.values.perAP !== undefined)
      .sort((a, b) => b.values.yourPerAP - a.values.yourPerAP)
      .slice(0, 40);
    el("weapon-ranking").replaceChildren(
      ...rows.map((item) => {
        const row = document.createElement("tr");
        row.append(
          cell(item.name),
          cell(fmt(item.values.perAP)),
          cell(fmt(item.values.yourPerAP)),
          cell(fmt(item.values.strength)),
        );
        return row;
      }),
    );
  }
  for (const id of ["compare-left", "compare-right"])
    el(id).addEventListener("change", compare);
  el("weapon-family").addEventListener("change", rank);
  return {
    render() {
      const save = getSave();
      if (!save) return;
      const graph = parseGraph(save.payload),
        equipped = equippedStats(save, graph),
        skills = Object.fromEntries(
          save.skills.map((s) => [s.name, s.effective]),
        );
      items = [
        ...equipped.map((e) => ({
          ...e.stats,
          name: `${e.slot} · ${e.stats.name}`,
        })),
        ...save.extended.items
          .map((i) => itemStats(graph, graph.objects.get(i.objectId), skills))
          .filter((i): i is ItemStats => !!i),
        ...[...gameItems.values()]
          .filter((i) => ["WI", "ASI", "HI", "BI", "BI1"].includes(i.cls))
          .map((i) =>
            statsFromDefinition(i.graph, i.root, i.name, i.path, skills),
          ),
      ];
      for (const id of ["compare-left", "compare-right"]) {
        const select = el<HTMLSelectElement>(id);
        select.replaceChildren(
          ...items.map((item, index) => {
            const option = document.createElement("option");
            option.value = String(index);
            option.textContent = item.name;
            return option;
          }),
        );
      }
      if (items.length > 1)
        el<HTMLSelectElement>("compare-right").selectedIndex = 1;
      el("build-result").textContent = detectBuilds(save, equipped)
        .slice(0, 3)
        .map(
          (b) =>
            `${b.name}（匹配 ${Number(b.score.toFixed(1))}，主属性 ${b.attributes.join(" / ")}）`,
        )
        .join("；");
      const families = [
        ...new Set(
          items
            .filter((i) => i.values.perAP !== undefined)
            .map((i) => i.family),
        ),
      ];
      el<HTMLSelectElement>("weapon-family").replaceChildren(
        ...families.map((f) => {
          const option = document.createElement("option");
          option.value = f;
          option.textContent = f;
          return option;
        }),
      );
      compare();
      rank();
    },
  };
}

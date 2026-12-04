import { world, project } from "./world-data";
import { parseGraph, member } from "./nrbf";
import type { Save } from "./save";
export const worldMarkup = `<section id="world-panel" role="tabpanel" aria-labelledby="tab-world" hidden><h2>世界地图与查找</h2><p class="table-note">在“游戏数据”导入 data/maps/world/globalmap.uz 和静态地图 .uzl 后显示。使用区域连接示意图，不包含原游戏贴图。地图中的物品是可能出现的模板，不能保证当前存档仍有该物品。</p><div class="table-toolbar"><select id="world-area" aria-label="地图区域"></select><input id="world-search" type="search" aria-label="搜索地图和物品" placeholder="区域、NPC 或物品路径"></div><p id="world-current" class="table-note"></p><svg id="world-map" role="img" aria-label="区域连接示意图" viewBox="0 0 1000 600"></svg><div class="table-scroll"><table><thead><tr><th>区域</th><th>名称 / 物品</th></tr></thead><tbody id="world-results"></tbody></table></div></section>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function worldUI(getSave: () => Save | undefined) {
  function renderMap() {
    const area = el<HTMLSelectElement>("world-area").value,
      query = el<HTMLInputElement>("world-search").value.toLowerCase(),
      zones = world.zones.filter((z) => z.area === area);
    const svg = document.getElementById(
      "world-map",
    ) as unknown as SVGSVGElement;
    svg.replaceChildren();
    const points = zones.map(project),
      minX = Math.min(...points.map((p) => p.x), 0),
      maxX = Math.max(...points.map((p) => p.x), 1),
      minY = Math.min(...points.map((p) => p.y), 0),
      maxY = Math.max(...points.map((p) => p.y), 1);
    const scale = Math.min(920 / (maxX - minX || 1), 520 / (maxY - minY || 1)),
      positions = new Map(
        zones.flatMap((z, i) =>
          z.ids.map((id) => [
            id,
            {
              x: 40 + (points[i].x - minX) * scale,
              y: 40 + (points[i].y - minY) * scale,
            },
          ]),
        ),
      );
    const ns = "http://www.w3.org/2000/svg";
    for (const [from, to] of world.links) {
      const a = positions.get(from),
        b = positions.get(to);
      if (a && b) {
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", String(a.x));
        line.setAttribute("y1", String(a.y));
        line.setAttribute("x2", String(b.x));
        line.setAttribute("y2", String(b.y));
        line.setAttribute("stroke", "#424b56");
        svg.append(line);
      }
    }
    for (const zone of zones) {
      const at = positions.get(zone.ids[0])!,
        group = document.createElementNS(ns, "g"),
        dot = document.createElementNS(ns, "circle"),
        title = document.createElementNS(ns, "title");
      dot.setAttribute("cx", String(at.x));
      dot.setAttribute("cy", String(at.y));
      dot.setAttribute("r", "5");
      dot.setAttribute(
        "fill",
        !query ||
          `${zone.name} ${zone.ids.join(" ")}`.toLowerCase().includes(query)
          ? "#c1d0e7"
          : "#4b5360",
      );
      title.textContent = `${zone.name} (${zone.ids.join(", ")})`;
      group.append(dot, title);
      svg.append(group);
    }
    const rows = [
      ...zones
        .filter(
          (z) =>
            !query ||
            `${z.name} ${z.ids.join(" ")}`.toLowerCase().includes(query),
        )
        .map((z) => ({ zone: z.ids.join(", "), name: z.name })),
      ...world.locations
        .filter(
          (l) =>
            query &&
            `${l.zone} ${l.name} ${l.path}`.toLowerCase().includes(query),
        )
        .map((l) => ({ zone: l.zone, name: l.name })),
    ].slice(0, 300);
    el("world-results").replaceChildren(
      ...rows.map((item) => {
        const row = document.createElement("tr");
        for (const text of [item.zone, item.name]) {
          const td = document.createElement("td");
          td.textContent = text;
          row.append(td);
        }
        return row;
      }),
    );
  }
  el("world-area").addEventListener("change", renderMap);
  el("world-search").addEventListener("input", renderMap);
  return {
    render() {
      const areas = [...new Set(world.zones.map((z) => z.area))];
      el<HTMLSelectElement>("world-area").replaceChildren(
        ...areas.map((a) => {
          const o = document.createElement("option");
          o.value = a;
          o.textContent = a;
          return o;
        }),
      );
      const save = getSave();
      let current = "未知";
      if (save) {
        const g = parseGraph(save.payload);
        current = String(
          member(g, member(g, g.root, "TG:CL"), "LR:LI") ?? current,
        );
      }
      el("world-current").textContent =
        `当前区域：${current} · 已导入 ${world.zones.length} 个地图标记、${world.locations.length} 项位置线索`;
      renderMap();
    },
  };
}

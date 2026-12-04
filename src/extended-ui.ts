import { factionToolsMarkup } from "./faction-tools-ui";
import { structureControls } from "./structure-ui";
import {
  extraFields,
  factionName,
  relationLabel,
  type Editable,
  type ExtraProposal,
} from "./extended";
import type { Save, Proposal } from "./save";

export const extendedMarkup = `
  <section class="stat-panel extended-panel" id="inventory-panel" role="tabpanel" aria-labelledby="tab-inventory" hidden><h2>背包</h2>
    <div class="table-toolbar"><input id="item-search" type="search" placeholder="搜索物品名称或路径" aria-label="搜索背包"><label><input type="checkbox" id="edit-items"> 允许修改背包（实验功能）</label></div>
    <details class="batch-actions"><summary>批量操作</summary><div class="table-toolbar"><button id="repair-all">修复已知上限的装备</button><button id="charge-all">充满已知容量的电池</button></div></details>
    <div id="inventory-status" class="table-note"></div>
    <div class="table-scroll"><table><thead><tr><th>槽位</th><th>物品</th><th>数量</th><th>品质</th><th>耐久</th><th>电量</th><th>操作</th></tr></thead><tbody id="items"></tbody></table></div>
    <details class="add-section"><summary>添加物品</summary>${structureControls.inventory}</details>
    <details class="help"><summary>修改范围</summary><p>修改已有堆叠的数量和已识别组件的品质（1–999）。支持复制、删除及新增已有模板的物品，不修改装备属性。品质为 0 的组件保持原值；数量不代表游戏允许的单堆上限，改动后需在游戏中核对。耐久和电量可独立修改；已知电量上限会限制输入，自制装备按其等级计算耐久上限。</p><p>自制物品优先显示存档中的名称。未能识别的槽位原样保留。</p></details>
  </section>
  <section class="stat-panel extended-panel" id="faction-panel" role="tabpanel" aria-labelledby="tab-faction" hidden><h2>阵营关系</h2>
    <div class="table-toolbar"><input id="faction-search" type="search" placeholder="搜索阵营名称或 ID" aria-label="搜索阵营"><label><input type="checkbox" id="edit-factions"> 允许修改关系（实验功能）</label></div>
    <div id="faction-status" class="table-note"></div>
    <div class="table-scroll"><table><thead><tr><th>阵营</th><th>对玩家的关系</th></tr></thead><tbody id="factions"></tbody></table></div>
    <details class="help"><summary>关系修改限制</summary><p>仅修改阵营对玩家的显式关系：敌对、警惕、中立、友好或同盟。带附加状态的记录只读。不会反向修改玩家关系、复活 NPC 或重置任务；剧情和地图中的 NPC 状态可能再次覆盖关系。</p></details>
    ${factionToolsMarkup}<details class="secondary-section"><summary>玩家的个人关系覆盖</summary><label class="experimental"><input id="edit-attitudes" type="checkbox"> 允许修改已有个人关系</label><p class="table-note">个人关系优先于阵营关系；仅修改已存在的覆盖记录。</p><div class="table-scroll"><table><thead><tr><th>阵营 ID</th><th>玩家态度</th></tr></thead><tbody id="personal-attitudes"></tbody></table></div></details>
  </section>`;

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const textCell = (text: string) => {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
};
const fmt = (n: number | null) =>
  n === null ? "—" : Number(n.toFixed(2)).toString();

export function extendedUI(
  getState: () => { save?: Save; proposal?: Proposal },
  onChange: () => void,
) {
  function edit(
    kind: keyof ExtraProposal,
    key: string,
    value: number,
    original: number,
  ) {
    const { proposal } = getState();
    if (!proposal) return;
    if (value === original) delete proposal.extra[kind][key];
    else proposal.extra[kind][key] = value;
    onChange();
  }
  function numberCell(
    f: Editable | null,
    kind: "stacks" | "qualities" | "durability" | "batteries",
    slot: number,
    enabled: boolean,
    name: string,
  ) {
    const td = document.createElement("td");
    if (!f) {
      td.textContent = "—";
      return td;
    }
    const { proposal } = getState();
    const input = document.createElement("input");
    input.type = "number";
    input.min = String(f.min);
    input.max = String(f.max);
    input.step = f.type === 8 ? "1" : "any";
    const value = proposal?.extra[kind][slot] ?? f.value;
    input.value = String(
      !enabled && f.type !== 8 && Number.isFinite(value)
        ? Number(value.toFixed(2))
        : value,
    );
    input.title = String(value);
    input.disabled =
      !enabled ||
      (kind === "stacks" && f.max === f.value && f.value === 1) ||
      (kind === "qualities" && f.value === 0);
    input.setAttribute(
      "aria-label",
      `${name}${{ stacks: "数量", qualities: "品质", durability: "耐久", batteries: "电量" }[kind]}（槽位 ${slot}）`,
    );
    input.addEventListener("input", () =>
      edit(
        kind,
        String(slot),
        input.value === "" ? NaN : Number(input.value),
        f.value,
      ),
    );
    td.append(input);
    return td;
  }
  function renderItems() {
    const { save } = getState();
    if (!save) return;
    const query = el<HTMLInputElement>("item-search")
        .value.trim()
        .toLowerCase(),
      enabled = el<HTMLInputElement>("edit-items").checked;
    el<HTMLButtonElement>("repair-all").disabled = !enabled;
    el<HTMLButtonElement>("charge-all").disabled = !enabled;
    const items = save.extended.items.filter((i) =>
      `${i.name} ${i.path} ${i.slot}`.toLowerCase().includes(query),
    );
    el("inventory-status").textContent =
      `显示 ${items.length} 项 / 已识别 ${save.extended.items.length} 项 / 背包 ${save.extended.inventoryCount} 槽位`;
    el("items").replaceChildren(
      ...items.map((item) => {
        const row = document.createElement("tr"),
          name = textCell(
            item.name === item.path
              ? item.path.split(/[\\/]/).at(-1)!.replaceAll("_", " ")
              : item.name,
          ),
          path = document.createElement("small");
        path.textContent = item.path;
        name.append(path);
        row.append(
          textCell(String(item.slot)),
          name,
          numberCell(item.stack, "stacks", item.slot, enabled, item.name),
          numberCell(item.quality, "qualities", item.slot, enabled, item.name),
          item.durabilityField
            ? numberCell(
                item.durabilityField,
                "durability",
                item.slot,
                enabled,
                item.name,
              )
            : textCell(fmt(item.durability)),
          item.batteryField
            ? numberCell(
                item.batteryField,
                "batteries",
                item.slot,
                enabled,
                item.name,
              )
            : textCell(fmt(item.battery)),
        );
        const actions = document.createElement("td");
        const { proposal } = getState();
        if (proposal)
          for (const [kind, label] of [
            ["duplicateItems", "复制"],
            ["removeItems", "删除"],
          ] as const) {
            const b = document.createElement("button");
            b.type = "button";
            b.disabled = !enabled;
            b.textContent = proposal.structure[kind].includes(item.slot)
              ? `撤销${label}`
              : label;
            b.setAttribute("aria-label", `${label}物品槽位 ${item.slot}`);
            b.addEventListener("click", () => {
              proposal.structure[kind] = proposal.structure[kind].includes(
                item.slot,
              )
                ? proposal.structure[kind].filter((n) => n !== item.slot)
                : [...proposal.structure[kind], item.slot];
              renderItems();
              onChange();
            });
            actions.append(b);
          }
        row.append(actions);
        return row;
      }),
    );
  }
  function renderFactions() {
    const { save, proposal } = getState();
    if (!save || !proposal) return;
    const query = el<HTMLInputElement>("faction-search")
        .value.trim()
        .toLowerCase(),
      enabled = el<HTMLInputElement>("edit-factions").checked;
    const factions = save.extended.factions.filter((f) =>
        `${f.id} ${f.name} ${factionName(f)}`.toLowerCase().includes(query),
      ),
      writable = extraFields(save.extended).relations;
    el("faction-status").textContent =
      `显示 ${factions.length} 项 / ${save.extended.factionCount} 个阵营中 ${save.extended.factions.length} 项含对玩家的显式关系`;
    el("factions").replaceChildren(
      ...factions.map((f) => {
        const row = document.createElement("tr"),
          name = textCell(factionName(f)),
          id = document.createElement("small");
        id.textContent = f.id;
        name.append(id);
        const td = document.createElement("td"),
          select = document.createElement("select");
        select.setAttribute("aria-label", `${f.id} 对玩家的关系`);
        for (const value of new Set([f.relation.value, 0, 1, 2, 3, 4])) {
          const option = document.createElement("option");
          option.value = String(value);
          option.textContent = relationLabel(value);
          select.append(option);
        }
        select.value = String(
          proposal.extra.relations[f.id] ?? f.relation.value,
        );
        select.disabled = !enabled || !writable.has(f.id);
        select.addEventListener("change", () =>
          edit("relations", f.id, Number(select.value), f.relation.value),
        );
        td.append(select);
        row.append(name, td);
        return row;
      }),
    );
  }
  for (const [id, kind, property] of [
    ["repair-all", "durability", "durabilityField"],
    ["charge-all", "batteries", "batteryField"],
  ] as const)
    el(id).addEventListener("click", () => {
      const { save, proposal } = getState();
      if (!save || !proposal || !el<HTMLInputElement>("edit-items").checked)
        return;
      for (const item of save.extended.items) {
        const field = item[property];
        if (!field || (kind === "durability" && !item.durabilityKnown))
          continue;
        if (field.value !== field.max)
          proposal.extra[kind][item.slot] = field.max;
      }
      renderItems();
      onChange();
    });
  for (const id of ["item-search", "edit-items"])
    el(id).addEventListener(
      id === "item-search" ? "input" : "change",
      renderItems,
    );
  for (const id of ["faction-search", "edit-factions"])
    el(id).addEventListener(
      id === "faction-search" ? "input" : "change",
      renderFactions,
    );
  return {
    render(reset = false) {
      const { save } = getState();
      if (!save) return;
      if (reset)
        for (const id of ["item-search", "faction-search"])
          el<HTMLInputElement>(id).value = "";
      if (reset)
        for (const id of ["edit-items", "edit-factions"])
          el<HTMLInputElement>(id).checked = false;
      renderItems();
      renderFactions();
      for (const message of save.extended.errors) {
        const p = document.createElement("p");
        p.className = "error";
        p.textContent = message;
        el(
          message.startsWith("阵营") ? "faction-status" : "inventory-status",
        ).append(p);
      }
    },
  };
}

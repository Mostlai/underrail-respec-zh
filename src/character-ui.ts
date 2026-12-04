import { portraitMarkup } from "./portrait-ui";
import { structureControls } from "./structure-ui";
import { relationLabel } from "./extended";
import type { Save, Proposal } from "./save";
import type { Scalar } from "./character";
import catalog from "./data/feat_catalog.json" with { type: "json" };
import { zh } from "./save";

export const characterMarkup = `
<section id="character-panel" role="tabpanel" aria-labelledby="tab-character" hidden><div class="section-title"><h2>角色</h2><label class="experimental"><input id="edit-character" type="checkbox"> 允许修改角色数值</label></div><p id="character-info" class="table-note"></p><div id="character-fields" class="character-grid"></div>${structureControls.character}${portraitMarkup}<p class="table-note">经验与点数独立修改，不会自动升级或重算等级。生命值不能超过存档中的上限。</p></section>
<section id="collections-panel" role="tabpanel" aria-labelledby="tab-collections" hidden><h2>奇物记录</h2><div class="table-toolbar"><input id="collection-search" type="search" aria-label="搜索奇物与蓝图" placeholder="搜索记录"><label><input id="edit-collections" type="checkbox"> 允许修改已有奇物计数</label></div><div class="table-scroll"><table><thead><tr><th>奇物 ID</th><th>计数</th></tr></thead><tbody id="oddities"></tbody></table></div><p class="table-note">仅修改已存在的收集计数，不发放物品或经验，不新增记录。</p><h2>蓝图</h2>${structureControls.collections}<div class="table-scroll"><ul id="blueprints" class="plain-list"></ul></div></section>
<section id="variables-panel" role="tabpanel" aria-labelledby="tab-variables" hidden><h2>世界记录</h2><input id="variable-search" type="search" aria-label="搜索世界记录" placeholder="搜索任务、剧情或计数键名"><p class="table-note">显示存档中的已有记录；可在下方修改布尔值或整数。未出现的记录不代表任务未完成。</p>${structureControls.variables}<div class="table-scroll"><table><thead><tr><th>键名</th><th>值</th></tr></thead><tbody id="variables"></tbody></table></div></section>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function characterUI(
  state: () => { save?: Save; proposal?: Proposal },
  update: () => void,
) {
  function input(s: Scalar, enabled: boolean) {
    const { proposal } = state();
    const f = s.field,
      control = document.createElement("input");
    control.type = "number";
    control.min = String(f.min);
    control.max = String(f.max);
    control.step = f.type === 8 ? "1" : "any";
    control.value = String(proposal?.extra.scalars[s.id] ?? f.value);
    control.disabled = !enabled;
    control.setAttribute("aria-label", s.name);
    control.addEventListener("input", () => {
      if (!proposal) return;
      const value = control.value === "" ? NaN : Number(control.value);
      if (value === f.value) delete proposal.extra.scalars[s.id];
      else proposal.extra.scalars[s.id] = value;
      update();
    });
    return control;
  }
  function buttonForBlueprint(id: string, p: Proposal) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = p.structure.removeBlueprints.includes(id)
      ? "撤销遗忘"
      : "遗忘";
    button.setAttribute("aria-label", `遗忘蓝图 ${id}`);
    button.addEventListener("click", () => {
      p.structure.removeBlueprints = p.structure.removeBlueprints.includes(id)
        ? p.structure.removeBlueprints.filter((n) => n !== id)
        : [...p.structure.removeBlueprints, id];
      renderCollections();
      update();
    });
    return button;
  }
  function renderCharacter() {
    const { save } = state();
    if (!save) return;
    el("character-info").textContent =
      `${save.extended.character.name} · 存档等级 ${save.extended.character.level ?? "未知"} · 头像 ${save.extended.character.portrait}`;
    el("character-fields").replaceChildren(
      ...save.extended.character.scalars
        .filter((s) => s.group === "character")
        .map((s) => {
          const label = document.createElement("label");
          label.textContent = s.name;
          label.append(
            input(s, el<HTMLInputElement>("edit-character").checked),
          );
          return label;
        }),
    );
  }
  function renderSpecs() {
    const { save } = state();
    if (!save) return;
    const specs = save.extended.character.scalars.filter(
      (s) => s.group === "specs",
    );
    el("specs").replaceChildren(
      ...specs.map((s) => {
        const label = document.createElement("label");
        const rule = (catalog.specs as Record<string, { name: string }>)[
          s.name
        ];
        label.textContent = `${zh(rule?.name ?? s.name)} · ${s.name}`;
        label.append(input(s, el<HTMLInputElement>("edit-specs").checked));
        const proposal = state().proposal;
        if (proposal) {
          const remove = document.createElement("button");
          remove.type = "button";
          remove.disabled = !el<HTMLInputElement>("edit-specs").checked;
          remove.textContent = proposal.structure.removeSpecs.includes(s.name)
            ? "撤销删除"
            : "删除专精";
          remove.addEventListener("click", () => {
            proposal.structure.removeSpecs =
              proposal.structure.removeSpecs.includes(s.name)
                ? proposal.structure.removeSpecs.filter((n) => n !== s.name)
                : [...proposal.structure.removeSpecs, s.name];
            renderSpecs();
            update();
          });
          label.append(remove);
        }
        return label;
      }),
    );
    if (!specs.length) el("specs").textContent = "此存档没有已投入的专精记录。";
  }
  function renderCollections() {
    const { save } = state();
    if (!save) return;
    const query = el<HTMLInputElement>("collection-search").value.toLowerCase();
    el("oddities").replaceChildren(
      ...save.extended.character.scalars
        .filter(
          (s) => s.group === "oddities" && s.name.toLowerCase().includes(query),
        )
        .map((s) => {
          const row = document.createElement("tr"),
            name = document.createElement("td"),
            value = document.createElement("td");
          name.textContent = s.name;
          value.append(
            input(s, el<HTMLInputElement>("edit-collections").checked),
          );
          row.append(name, value);
          return row;
        }),
    );
    el("blueprints").replaceChildren(
      ...save.extended.character.blueprints
        .filter((s) => s.toLowerCase().includes(query))
        .map((name) => {
          const li = document.createElement("li");
          li.textContent = name;
          const p = state().proposal;
          if (p) li.append(buttonForBlueprint(name, p));
          return li;
        }),
    );
    if (!save.extended.character.blueprints.length)
      el("blueprints").textContent = "没有已识别的蓝图记录。";
  }
  function renderVariables() {
    const { save } = state();
    if (!save) return;
    const query = el<HTMLInputElement>("variable-search").value.toLowerCase();
    el("variables").replaceChildren(
      ...save.extended.character.variables
        .filter((s) => `${s.name} ${s.value}`.toLowerCase().includes(query))
        .map((s) => {
          const row = document.createElement("tr"),
            name = document.createElement("td"),
            value = document.createElement("td");
          name.textContent = s.name;
          value.textContent = s.value;
          row.append(name, value);
          return row;
        }),
    );
  }
  function renderAttitudes() {
    const { save, proposal } = state();
    if (!save || !proposal) return;
    el("personal-attitudes").replaceChildren(
      ...save.extended.character.scalars
        .filter((s) => s.group === "attitudes")
        .map((s) => {
          const row = document.createElement("tr"),
            name = document.createElement("td"),
            value = document.createElement("td"),
            select = document.createElement("select");
          name.textContent = s.name;
          select.setAttribute("aria-label", `玩家对 ${s.name} 的个人关系`);
          select.disabled = !el<HTMLInputElement>("edit-attitudes").checked;
          for (let n = 0; n <= 4; n++) {
            const option = document.createElement("option");
            option.value = String(n);
            option.textContent = relationLabel(n);
            select.append(option);
          }
          select.value = String(proposal.extra.scalars[s.id] ?? s.field.value);
          select.addEventListener("change", () => {
            const v = Number(select.value);
            if (v === s.field.value) delete proposal.extra.scalars[s.id];
            else proposal.extra.scalars[s.id] = v;
            update();
          });
          value.append(select);
          row.append(name, value);
          return row;
        }),
    );
  }
  for (const [id, fn, event] of [
    ["edit-character", renderCharacter, "change"],
    ["edit-specs", renderSpecs, "change"],
    ["collection-search", renderCollections, "input"],
    ["edit-collections", renderCollections, "change"],
    ["variable-search", renderVariables, "input"],
    ["edit-attitudes", renderAttitudes, "change"],
  ] as const)
    el(id).addEventListener(event, fn);
  return {
    render(reset = false) {
      if (reset) {
        for (const id of [
          "edit-character",
          "edit-specs",
          "edit-collections",
          "edit-attitudes",
        ])
          el<HTMLInputElement>(id).checked = false;
        for (const id of ["collection-search", "variable-search"])
          el<HTMLInputElement>(id).value = "";
      }
      renderCharacter();
      renderSpecs();
      renderCollections();
      renderVariables();
      renderAttitudes();
    },
  };
}

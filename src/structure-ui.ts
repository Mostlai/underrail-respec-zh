import { gameItems, gameBlueprints } from "./game-data";
import { FEAT_IDS, canReplace, zh, type Save, type Proposal } from "./save";
import catalog from "./data/feat_catalog.json" with { type: "json" };
import blueprintKeys from "./data/blueprint_keys.json" with { type: "json" };
import blueprintNames from "./data/blueprints.json" with { type: "json" };
import { finalFeats } from "./structure";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const button = (text: string, run: () => void) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.addEventListener("click", run);
  return b;
};
const selectOptions = (select: HTMLSelectElement, rows: [string, string][]) => {
  const previous = select.value;
  select.replaceChildren(
    ...rows.map(([value, name]) => {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = name;
      return o;
    }),
  );
  if (rows.some(([v]) => v === previous)) select.value = previous;
};
export const structureControls = {
  character: `<details class="help"><summary>角色名称、等级和头像 ID</summary><div class="character-grid"><label>新角色名<input id="new-name" type="text" maxlength="128"></label><label>修改存档等级<input id="new-level" type="number" min="1" max="30"></label><label>头像 ID<input id="new-portrait" type="text" maxlength="80"></label></div><p>仅改变 global.dat；存档列表的名称、等级摘要可能要再次进游戏保存后才会更新。头像需要游戏中已有对应 ID。</p></details>`,
  feats: `<div class="table-toolbar add-form"><select id="add-feat-select" aria-label="新增专长"></select><button id="add-feat">添加专长</button></div><div id="pending-feats" class="pending-list"></div>`,
  inventory: `<div class="table-toolbar add-form"><select id="add-item-select" aria-label="选择物品模板"></select><label>数量 <input id="add-item-count" type="number" min="1" max="999999" value="1"></label><button id="add-item">新增物品</button></div><div id="pending-items" class="pending-list"></div>`,
  collections: `<div class="table-toolbar add-form"><select id="add-blueprint-select" aria-label="学习蓝图"></select><button id="add-blueprint">学习蓝图</button><button id="all-blueprints">学习全部已收录蓝图</button></div><div id="pending-blueprints" class="pending-list"></div>`,
  specs: `<div class="table-toolbar add-form"><select id="add-spec-select" aria-label="新增专精"></select><label>点数 <input id="add-spec-count" type="number" min="0" max="20" value="1"></label><button id="add-spec">添加专精</button></div><div id="pending-specs" class="pending-list"></div>`,
  variables: `<details class="help"><summary>修改或新增变量（实验功能）</summary><p>只支持布尔值和整数。修改任务/剧情变量可能造成状态不一致，请保留完整存档备份。</p><div class="table-toolbar"><input id="var-key" type="text" placeholder="变量键名" aria-label="变量键名"><select id="var-type" aria-label="变量类型"><option value="number">整数</option><option value="boolean">布尔值（0 / 1）</option></select><input id="var-value" type="number" value="0" aria-label="变量值"><button id="set-variable">保存变量改动</button></div></details><div id="pending-variables" class="pending-list"></div>`,
};
export function structuralUI(
  state: () => { save?: Save; proposal?: Proposal },
  update: () => void,
) {
  const ready = (run: (s: Save, p: Proposal) => void) => {
    const { save, proposal } = state();
    if (save && proposal) {
      run(save, proposal);
      render();
      update();
    }
  };
  el("add-feat").addEventListener("click", () =>
    ready((save, p) => {
      const name = el<HTMLSelectElement>("add-feat-select").value;
      if (name && !finalFeats(save, p).includes(name))
        p.structure.addFeats.push(name);
    }),
  );
  el("add-item").addEventListener("click", () =>
    ready((_, p) => {
      const path = el<HTMLSelectElement>("add-item-select").value,
        count = Number(el<HTMLInputElement>("add-item-count").value);
      if (path) p.structure.addItems.push({ path, count, quality: 0 });
    }),
  );
  el("add-blueprint").addEventListener("click", () =>
    ready((_, p) => {
      const id = el<HTMLSelectElement>("add-blueprint-select").value;
      if (id && !p.structure.addBlueprints.includes(id))
        p.structure.addBlueprints.push(id);
    }),
  );
  el("all-blueprints").addEventListener("click", () =>
    ready((s, p) => {
      p.structure.addBlueprints = [
        ...new Set([...Object.keys(blueprintKeys), ...gameBlueprints.keys()]),
      ].filter(
        (id) =>
          !s.extended.character.blueprints.includes(id) ||
          p.structure.removeBlueprints.includes(id),
      );
    }),
  );
  el("add-spec").addEventListener("click", () =>
    ready((_, p) => {
      const id = el<HTMLSelectElement>("add-spec-select").value;
      if (id)
        p.structure.addSpecs[id] = Number(
          el<HTMLInputElement>("add-spec-count").value,
        );
    }),
  );
  el("set-variable").addEventListener("click", () =>
    ready((_, p) => {
      const name = el<HTMLInputElement>("var-key").value.trim(),
        n = Number(el<HTMLInputElement>("var-value").value);
      if (name)
        p.structure.variables[name] =
          el<HTMLSelectElement>("var-type").value === "boolean" ? n !== 0 : n;
    }),
  );
  for (const [id, key] of [
    ["new-name", "name"],
    ["new-portrait", "portrait"],
    ["new-level", "level"],
  ] as const)
    el(id).addEventListener("input", () => {
      const { proposal } = state();
      if (!proposal) return;
      const raw = el<HTMLInputElement>(id).value;
      if (!raw) delete proposal.structure[key];
      else if (key === "level") proposal.structure.level = Number(raw);
      else proposal.structure[key] = raw;
      update();
    });
  function pending(id: string, rows: [string, () => void][]) {
    el(id).replaceChildren(
      ...rows.map(([text, remove]) => {
        const row = document.createElement("div"),
          label = document.createElement("span");
        label.textContent = text;
        row.append(
          label,
          button("撤销", () => {
            remove();
            render();
            update();
          }),
        );
        return row;
      }),
    );
  }
  function render(reset = false) {
    const { save, proposal: p } = state();
    if (!save || !p) return;
    if (reset)
      for (const id of ["new-name", "new-level", "new-portrait", "var-key"])
        el<HTMLInputElement>(id).value = "";
    const existing = finalFeats(save, p),
      featChoices = Object.keys(FEAT_IDS)
        .filter(canReplace)
        .filter((n) => !existing.includes(n))
        .sort((a, b) => zh(a).localeCompare(zh(b), "zh-CN"));
    selectOptions(
      el("add-feat-select"),
      featChoices.map((n) => [n, zh(n)]),
    );
    const paths = new Map(
      save.extended.items
        .filter((i) => !i.path.startsWith("custom:"))
        .map((i) => [i.path.toLowerCase(), i.name]),
    );
    for (const [path, item] of gameItems) paths.set(path, item.name);
    selectOptions(
      el("add-item-select"),
      [...paths].map(([path, name]) => [path, name]),
    );
    const bp = [
      ...new Map([...Object.entries(blueprintKeys), ...gameBlueprints]),
    ].filter(
      ([id]) =>
        (!save.extended.character.blueprints.includes(id) ||
          p.structure.removeBlueprints.includes(id)) &&
        !p.structure.addBlueprints.includes(id),
    );
    selectOptions(
      el("add-blueprint-select"),
      bp.map(([id, name]) => [
        id,
        (blueprintNames as Record<string, string>)[id] ?? name,
      ]),
    );
    const specs = Object.entries(catalog.specs).filter(
      ([key, spec]) =>
        spec.max !== null &&
        existing.some((n) => FEAT_IDS[n] === spec.feat) &&
        !save.extended.character.scalars.some((s) => s.id === `spec:${key}`) &&
        p.structure.addSpecs[key] === undefined,
    );
    selectOptions(
      el("add-spec-select"),
      specs.map(([key, spec]) => [
        key,
        `${zh(spec.name)} · ${key}（上限 ${spec.max}）`,
      ]),
    );
    pending(
      "pending-feats",
      p.structure.addFeats.map((name) => [
        `新增：${zh(name)}`,
        () => {
          p.structure.addFeats = p.structure.addFeats.filter((n) => n !== name);
        },
      ]),
    );
    pending(
      "pending-items",
      p.structure.addItems.map((item, i) => [
        `新增：${paths.get(item.path.toLowerCase()) ?? item.path} × ${item.count}`,
        () => {
          p.structure.addItems.splice(i, 1);
        },
      ]),
    );
    pending(
      "pending-blueprints",
      p.structure.addBlueprints.map((id) => [
        `学习：${(blueprintNames as Record<string, string>)[id] ?? id}`,
        () => {
          p.structure.addBlueprints = p.structure.addBlueprints.filter(
            (n) => n !== id,
          );
        },
      ]),
    );
    pending(
      "pending-specs",
      Object.entries(p.structure.addSpecs).map(([id, n]) => [
        `新增专精：${id} × ${n}`,
        () => {
          delete p.structure.addSpecs[id];
        },
      ]),
    );
    pending(
      "pending-variables",
      Object.entries(p.structure.variables).map(([id, n]) => [
        `${id} = ${n}`,
        () => {
          delete p.structure.variables[id];
        },
      ]),
    );
    for (const [id, choices] of [
      ["add-feat", featChoices],
      ["add-item", [...paths]],
      ["add-blueprint", bp],
      ["add-spec", specs],
    ] as const)
      el<HTMLButtonElement>(id).disabled = !choices.length;
  }
  return { render };
}

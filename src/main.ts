import { portraitUI } from "./portrait-ui";
import { advisorMarkup, advisorUI } from "./advisor-ui";
import { worldMarkup, worldUI } from "./world-ui";
import { factionToolsUI } from "./faction-tools-ui";
import { gameDataMarkup, gameDataUI } from "./game-data-ui";
import { puzzleMarkup, puzzleUI } from "./puzzle-ui";
import { structureControls, structuralUI } from "./structure-ui";
import { version } from "../package.json";
import { tabsMarkup, initTabs } from "./tabs";
import { characterMarkup, characterUI } from "./character-ui";
import { extendedMarkup, extendedUI } from "./extended-ui";
import { relationLabel } from "./extended";
import "./style.css";
import {
  ATTRS,
  SKILLS,
  MAX_FILE,
  canReplace,
  initialProposal,
  readSave,
  parsePayload,
  replacementNames,
  requirements,
  validate,
  writeSave,
  zh,
  type Save,
  type Proposal,
} from "./save";

const root = document.querySelector<HTMLDivElement>("#app")!;
root.innerHTML = `
  <main>
    <header><h1>Underrail 存档编辑器<span class="version-badge" title="当前版本">v${version}</span></h1><a href="https://github.com/Mostlai/underrail-respec-zh" target="_blank" rel="noopener noreferrer">GitHub</a></header>
    <section class="upload-panel">
      <label class="dropzone" id="dropzone">选择 global.dat<input id="file" type="file" accept=".dat" aria-label="选择 global.dat 存档文件"></label>
      <div id="file-status" role="status" aria-live="polite"></div>
      <details class="help"><summary>使用说明</summary><p>存档位置：<code>文档 / My Games / Underrail / Saves / 存档名 / global.dat</code>。</p><p>退出游戏并备份整个存档文件夹。下载后将文件重命名为 <code>global.dat</code>，替换存档副本中的同名文件。</p><p>文件在浏览器本地处理，不上传。最大 32 MiB。已验证格式为 1.3.1.2，其他格式可能不兼容。</p><p>只重分配已投入点数，原有未分配点数不变。此处等级从存档自动读取，仅用于校验。实际效果请在游戏内核对。</p></details>
    </section>
    <section id="editor" hidden>
      <div class="editor-layout">
      ${tabsMarkup}
      <div class="editor-content">
      <div class="editor-actions"><span id="edit-summary">未修改</span><button id="reset">还原修改</button></div>
      <section id="stats-panel" role="tabpanel" aria-labelledby="tab-stats">      <div class="budget-bar"><label class="level-label">角色等级 <input id="level" type="number" min="1" max="30" step="1" placeholder="1–30" inputmode="numeric"></label><div><span>属性待分配</span><strong id="attr-left">0</strong></div><div><span>技能待分配</span><strong id="skill-left">0</strong></div><div><span>技能上限</span><strong id="skill-cap">—</strong></div><label class="unlock-skills"><input id="unlock-skills" type="checkbox"> 解禁技能点校验</label></div>
<section class="stat-panel"><h2>基础属性</h2><div id="attributes" class="attributes-grid"></div></section>
      <section class="stat-panel"><h2>技能</h2><div id="skills" class="skills-grid"></div></section>
      </section>
      ${characterMarkup}
      <section id="feats-panel" role="tabpanel" aria-labelledby="tab-feats" hidden><section class="stat-panel"><div class="section-title"><h2>专长</h2><div class="inline-controls"><label class="experimental"><input id="experimental" type="checkbox"> 允许替换（实验功能）</label><label class="experimental"><input id="unlock-feats" type="checkbox"> 解禁专长校验</label></div></div><div id="feats" class="feats-grid"></div>${structureControls.feats}<details class="help"><summary>专长替换限制</summary><p>替换保留现有槽位；也可以单独添加或删除普通专长。特殊专长和灵能解锁受保护；已有专精可在下方修改。按实际 ID 替换并同步主动能力，仍未完成所有专长的游戏内实测。</p><p>前置条件可能不覆盖全部剧情、装备及专精限制。未识别内容原样保留。</p></details></section>
      <details class="help"><summary>修复旧存档的专长能力</summary><label class="experimental"><input id="repair-abilities" type="checkbox"> 补齐已有专长缺失的主动能力</label><p>用于修复旧版编辑器只替换 ID、未添加主动能力的存档。</p></details><div class="section-title specs-heading"><h2>专精</h2><label class="experimental"><input id="edit-specs" type="checkbox"> 允许修改已有专精</label></div><div id="specs" class="character-grid"></div>${structureControls.specs}</section>
      ${extendedMarkup}
      ${puzzleMarkup}
      ${gameDataMarkup}
      ${advisorMarkup}
      ${worldMarkup}
      <section class="export-panel"><div class="export-status"><div id="validation" role="status" aria-live="polite"></div><details id="changes"><summary>修改记录</summary><ul id="change-list"></ul></details></div><div class="export-actions"><button id="backup">下载原文件</button><button id="export" class="primary" disabled>下载修改后的存档</button></div></section>
      </div></div>
    </section>
    <footer><a href="https://github.com/MotionCorrect/underrail-respec-editor" target="_blank" rel="noopener noreferrer">上游编辑器</a><a href="https://github.com/1899-000/Underrail_Chinese_translation_C" target="_blank" rel="noopener noreferrer">C 版汉化</a></footer>
  </main>`;

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const status = el("file-status");
let save: Save | undefined;
let proposal: Proposal | undefined;
let enabledFeats = false;
let unlockSkillChecks = false;
let unlockFeatChecks = false;
let repairAbilities = false;
let loading = false;
let exporting = false;
const selectTab = initTabs();
const charUI = characterUI(() => ({ save, proposal }), update);
const structureUI = structuralUI(() => ({ save, proposal }), update);
gameDataUI(() => {
  if (save) save = parsePayload(save.header, save.payload, save.original);
  renderStats();
  update();
});
const puzzles = puzzleUI(() => save);
const factionTools = factionToolsUI(() => ({ save, proposal }), update);
const advisor = advisorUI(() => save);
const worldTools = worldUI(() => save);
portraitUI();
const extraUI = extendedUI(() => ({ save, proposal }), update);
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

function download(data: Uint8Array, name: string) {
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(data)], { type: "application/octet-stream" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const groupNames = ["战斗", "防御", "潜行与技术", "制造", "灵能", "社交"];
const groups = [
  [0, 1, 2, 3, 4],
  [5, 6],
  [7, 8, 9, 10, 11],
  [12, 13, 14, 15, 16],
  [17, 18, 19, 20],
  [21, 22, 23],
];

function statRow(
  name: string,
  value: number,
  index: number,
  kind: "attributes" | "skills",
) {
  const row = document.createElement("div");
  row.className = `stat-row ${kind === "attributes" ? "ability" : ""}`;
  const text = document.createElement("label");
  text.htmlFor = `${kind}-${index}`;
  const title = document.createElement("strong");
  title.textContent = zh(name);
  text.title = name;
  text.append(title);
  const controls = document.createElement("div");
  controls.className = "stepper";
  const minus = document.createElement("button");
  minus.type = "button";
  minus.textContent = "−";
  minus.setAttribute("aria-label", `减少${zh(name)}`);
  const input = document.createElement("input");
  input.type = "number";
  input.id = text.htmlFor;
  input.value = String(value);
  input.step = "1";
  input.min = kind === "attributes" ? "3" : "0";
  input.max = kind === "attributes" ? "20" : "400";
  input.inputMode = "numeric";
  const plus = document.createElement("button");
  plus.type = "button";
  plus.textContent = "+";
  plus.setAttribute("aria-label", `增加${zh(name)}`);
  input.addEventListener("input", () => {
    if (proposal) {
      proposal[kind][index] = input.value === "" ? NaN : Number(input.value);
      update();
    }
  });
  const increment = (delta: number) => {
    if (!proposal) return;
    const old = proposal[kind][index],
      next = (Number.isFinite(old) ? old : value) + delta;
    if (next < Number(input.min) || next > Number(input.max)) return;
    proposal[kind][index] = next;
    input.value = String(next);
    update();
  };
  minus.addEventListener("click", () => increment(-1));
  plus.addEventListener("click", () => increment(1));
  controls.append(minus, input, plus);
  row.append(text, controls);
  return row;
}

function renderStats() {
  if (!save || !proposal) return;
  el("attributes").replaceChildren(
    ...ATTRS.map((n, i) =>
      statRow(n, proposal!.attributes[i], i, "attributes"),
    ),
  );
  el("skills").replaceChildren(
    ...groups.map((indices, g) => {
      const group = document.createElement("div");
      group.className = "skill-group";
      const h = document.createElement("h4");
      h.textContent = groupNames[g];
      group.append(
        h,
        ...indices.map((i) =>
          statRow(SKILLS[i], proposal!.skills[i], i, "skills"),
        ),
      );
      return group;
    }),
  );
  renderFeats();
  extraUI.render();
  charUI.render();
  structureUI.render();
  factionTools.render();
  advisor.render();
  worldTools.render();
}

function renderFeats() {
  if (!save || !proposal) return;
  el("feats").replaceChildren(
    ...save.feats.map((feat, i) => {
      const row = document.createElement("div");
      row.className = "feat-card";
      const label = document.createElement("label");
      label.htmlFor = `feat-${i}`;
      label.textContent = zh(feat.name);
      label.title = `${feat.name}\n${requirements(feat.name).join("；")}`;
      const select = document.createElement("select");
      select.id = label.htmlFor;
      select.disabled = !enabledFeats || !canReplace(feat.name);
      select.hidden = !enabledFeats;
      for (const name of [
        feat.name,
        ...replacementNames.filter((n) => n !== feat.name),
      ]) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = zh(name);
        select.append(option);
      }
      select.value = proposal!.feats[i];
      const help = document.createElement("p");
      help.className = "feat-requirements";
      help.textContent = requirements(proposal!.feats[i]).join(" · ");
      select.addEventListener("change", () => {
        if (proposal) {
          proposal.feats[i] = select.value;
          help.textContent = requirements(select.value).join(" · ");
          update();
        }
      });
      help.hidden = !enabledFeats;
      row.append(label, select, help);
      if (canReplace(feat.name)) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = proposal!.structure.removeFeats.includes(i)
          ? "撤销删除"
          : "删除";
        remove.disabled = !enabledFeats;
        remove.setAttribute("aria-label", `删除专长 ${zh(feat.name)}`);
        remove.addEventListener("click", () => {
          if (!proposal) return;
          proposal.structure.removeFeats =
            proposal.structure.removeFeats.includes(i)
              ? proposal.structure.removeFeats.filter((n) => n !== i)
              : [...proposal.structure.removeFeats, i];
          renderFeats();
          structureUI.render();
          update();
        });
        row.append(remove);
      }
      if (!canReplace(feat.name)) {
        const locked = document.createElement("small");
        locked.textContent = "不可替换";
        locked.hidden = !enabledFeats;
        row.append(locked);
      }
      return row;
    }),
  );
  if (!save.feats.length) el("feats").textContent = "未识别到专长";
}

function update() {
  if (!save || !proposal) return;
  for (const [kind, id, records] of [
    ["attributes", "attr-left", save.attributes],
    ["skills", "skill-left", save.skills],
  ] as const) {
    const remaining = total(records.map((s) => s.base)) - total(proposal[kind]);
    el(id).textContent = Number.isFinite(remaining) ? String(remaining) : "—";
    el(id).classList.toggle("unbalanced", remaining !== 0);
  }
  el("skill-cap").textContent = unlockSkillChecks
    ? "已解禁"
    : Number.isInteger(proposal.level) &&
        proposal.level >= 1 &&
        proposal.level <= 30
      ? String(proposal.level * 5 + 10)
      : "—";
  const errors = validate(save, proposal, {
    unlockSkills: unlockSkillChecks,
    unlockFeats: unlockFeatChecks,
    repairAbilities,
  });
  const validation = el("validation");
  validation.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = errors.length
    ? `校验未通过（${errors.length} 项）`
    : "校验通过";
  validation.className = errors.length
    ? "validation warning"
    : "validation success";
  validation.append(heading);
  if (errors.length) {
    const ul = document.createElement("ul");
    for (const text of errors) {
      const li = document.createElement("li");
      li.textContent = text;
      ul.append(li);
    }
    validation.append(ul);
  }
  el<HTMLButtonElement>("export").disabled =
    errors.length > 0 || exporting || loading;
  const changes: string[] = [];
  for (const [records, values] of [
    [save.attributes, proposal.attributes],
    [save.skills, proposal.skills],
  ] as const)
    records.forEach((s, i) => {
      if (s.base !== values[i])
        changes.push(
          `${zh(s.name)}：${s.base} → ${Number.isFinite(values[i]) ? values[i] : "未填写"}`,
        );
    });
  save.feats.forEach((f, i) => {
    if (f.name !== proposal!.feats[i])
      changes.push(`专长：${zh(f.name)} → ${zh(proposal!.feats[i])}`);
  });
  for (const item of save.extended.items) {
    const stack = proposal.extra.stacks[item.slot],
      quality = proposal.extra.qualities[item.slot];
    if (stack !== undefined && stack !== item.stack?.value)
      changes.push(
        `${item.name}（槽位 ${item.slot}）数量：${item.stack?.value} → ${stack}`,
      );
    if (quality !== undefined && quality !== item.quality?.value)
      changes.push(
        `${item.name}（槽位 ${item.slot}）品质：${item.quality?.value} → ${quality}`,
      );
  }
  for (const faction of save.extended.factions) {
    const value = proposal.extra.relations[faction.id];
    if (value !== undefined && value !== faction.relation.value)
      changes.push(
        `${faction.name} → 玩家：${relationLabel(faction.relation.value)} → ${relationLabel(value)}`,
      );
  }
  for (const scalar of save.extended.character.scalars) {
    const value = proposal.extra.scalars[scalar.id];
    if (value !== undefined && value !== scalar.field.value)
      changes.push(`${scalar.name}：${scalar.field.value} → ${value}`);
  }
  for (const item of save.extended.items)
    for (const [kind, label, value] of [
      ["durability", "耐久", item.durability],
      ["batteries", "电量", item.battery],
    ] as const) {
      const next = proposal.extra[kind][item.slot];
      if (next !== undefined && next !== value)
        changes.push(
          `${item.name}（槽位 ${item.slot}）${label}：${value} → ${next}`,
        );
    }
  const op = proposal.structure;
  for (const name of op.addFeats) changes.push(`新增专长：${zh(name)}`);
  for (const i of op.removeFeats)
    changes.push(`删除专长：${zh(save.feats[i]?.name ?? String(i))}`);
  for (const i of op.removeItems) changes.push(`删除背包槽位：${i}`);
  for (const i of op.duplicateItems) changes.push(`复制背包槽位：${i}`);
  for (const item of op.addItems)
    changes.push(`新增物品：${item.path} × ${item.count}`);
  for (const id of op.addBlueprints) changes.push(`学习蓝图：${id}`);
  for (const id of op.removeBlueprints) changes.push(`遗忘蓝图：${id}`);
  for (const [id, n] of Object.entries(op.addSpecs))
    changes.push(`新增专精：${id} × ${n}`);
  for (const [id, n] of Object.entries(op.variables))
    changes.push(`变量：${id} = ${n}`);
  if (op.name !== undefined) changes.push(`角色名 → ${op.name}`);
  if (op.level !== undefined) changes.push(`存档等级 → ${op.level}`);
  if (op.portrait !== undefined) changes.push(`头像 ID → ${op.portrait}`);
  if (repairAbilities) changes.push("补齐已有专长缺失的主动能力");
  el("edit-summary").textContent = changes.length
    ? `${changes.length} 项修改未导出`
    : "未修改";
  el("changes").querySelector("summary")!.textContent = changes.length
    ? `修改记录（${changes.length}）`
    : "修改记录";
  el("change-list").replaceChildren(
    ...(changes.length ? changes : ["尚未修改任何数值"]).map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }),
  );
}

async function load(file?: File) {
  if (!file || loading || exporting) return;
  loading = true;
  save = undefined;
  proposal = undefined;
  el("editor").hidden = true;
  status.className = "";
  status.textContent = `正在读取 ${file.name}…`;
  el<HTMLInputElement>("file").disabled = true;
  try {
    if (file.size > MAX_FILE)
      throw new Error("文件超过 32 MiB，请选择存档文件夹内的 global.dat。");
    const next = await readSave(new Uint8Array(await file.arrayBuffer()));
    save = next;
    proposal = initialProposal(next);
    enabledFeats = false;
    unlockSkillChecks = false;
    unlockFeatChecks = false;
    repairAbilities = false;
    for (const id of ["unlock-skills", "unlock-feats", "repair-abilities"])
      el<HTMLInputElement>(id).checked = false;
    puzzles.reset();
    selectTab("stats");
    el<HTMLInputElement>("experimental").checked = false;
    el<HTMLInputElement>("level").value = proposal.level
      ? String(proposal.level)
      : "";
    status.textContent = `已载入 ${file.name} · ${(file.size / 1024).toFixed(1)} KiB · ${next.feats.length} 项已识别专长`;
    status.className = "loaded";
    el("dropzone").classList.add("compact");
    el("dropzone").firstChild!.textContent = "更换存档";
    document.querySelector(".upload-panel")!.classList.add("has-file");
    el("editor").hidden = false;
    renderStats();
    extraUI.render(true);
    charUI.render(true);
    structureUI.render(true);
  } catch (error) {
    status.className = "error";
    status.textContent =
      error instanceof Error ? error.message : "读取失败，请检查存档文件。";
  } finally {
    loading = false;
    el<HTMLInputElement>("file").disabled = false;
    el<HTMLInputElement>("file").value = "";
    update();
  }
}

el<HTMLInputElement>("file").addEventListener("change", (event) => {
  void load((event.target as HTMLInputElement).files?.[0]);
});
const zone = el("dropzone");
zone.addEventListener("dragover", (event) => {
  event.preventDefault();
  zone.classList.add("dragging");
});
zone.addEventListener("dragleave", () => zone.classList.remove("dragging"));
zone.addEventListener("drop", (event) => {
  event.preventDefault();
  zone.classList.remove("dragging");
  if (event.dataTransfer?.files.length !== 1) {
    status.textContent = "请一次选择一个 global.dat 文件。";
    return;
  }
  void load(event.dataTransfer.files[0]);
});
el<HTMLInputElement>("level").addEventListener("input", (event) => {
  if (proposal) {
    proposal.level = Number((event.target as HTMLInputElement).value);
    update();
  }
});
el<HTMLInputElement>("experimental").addEventListener("change", (event) => {
  enabledFeats = (event.target as HTMLInputElement).checked;
  if (!enabledFeats && save && proposal)
    proposal.feats = save.feats.map((f) => f.name);
  renderFeats();
  update();
});
el<HTMLInputElement>("unlock-skills").addEventListener("change", (event) => {
  unlockSkillChecks = (event.target as HTMLInputElement).checked;
  update();
});
el<HTMLInputElement>("unlock-feats").addEventListener("change", (event) => {
  unlockFeatChecks = (event.target as HTMLInputElement).checked;
  update();
});
el<HTMLInputElement>("repair-abilities").addEventListener("change", (event) => {
  repairAbilities = (event.target as HTMLInputElement).checked;
  update();
});
el("reset").addEventListener("click", () => {
  if (!save || !proposal) return;
  const level = proposal.level;
  proposal = initialProposal(save);
  proposal.level = level;
  renderStats();
  extraUI.render(true);
  charUI.render(true);
  structureUI.render(true);
  unlockSkillChecks = false;
  unlockFeatChecks = false;
  repairAbilities = false;
  for (const id of ["unlock-skills", "unlock-feats", "repair-abilities"])
    el<HTMLInputElement>(id).checked = false;
  update();
});
el("backup").addEventListener("click", () => {
  if (save) download(save.original, "global-original.dat");
});
el("export").addEventListener("click", async () => {
  if (!save || !proposal || exporting || loading) return;
  exporting = true;
  update();
  try {
    const data = await writeSave(save, structuredClone(proposal), {
      unlockSkills: unlockSkillChecks,
      unlockFeats: unlockFeatChecks,
      repairAbilities,
    });
    download(data, "global-respec.dat");
    el("edit-summary").textContent = "当前修改已导出";
    const message = document.createElement("p");
    message.textContent =
      "已生成下载文件。请放入完整存档副本，并在游戏中核对角色面板。";
    el("validation").append(message);
  } catch (error) {
    el("validation").textContent =
      error instanceof Error ? error.message : "导出失败。";
  } finally {
    exporting = false;
    el<HTMLButtonElement>("export").disabled =
      !save ||
      !proposal ||
      validate(save, proposal, {
        unlockSkills: unlockSkillChecks,
        unlockFeats: unlockFeatChecks,
        repairAbilities,
      }).length > 0;
  }
});

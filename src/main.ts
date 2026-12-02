import "./style.css";
import {
  ATTRS,
  SKILLS,
  MAX_FILE,
  canReplace,
  initialProposal,
  readSave,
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
  <header class="topbar"><a class="brand" href="./" aria-label="首页"><span class="brand-mark">U</span><span>UNDERRAIL <b>存档工坊</b></span></a><span class="local-badge"><i></i> 浏览器本地处理</span></header>
  <main>
    <section class="intro"><div class="eyebrow">CHARACTER RESPEC / 中文版</div><h1>重塑你的<span>地下旅程。</span></h1><p>重新分配属性与技能，调整角色构筑。<br>选择存档，完成洗点，把新的可能带回地铁。</p><div class="chips"><span>7 项基础属性</span><span>24 项技能</span><span>C 版汉化术语</span></div></section>
    <section class="upload-panel" aria-labelledby="upload-title"><div class="panel-heading"><span class="step">01</span><h2 id="upload-title">载入存档</h2><span class="small-label">GLOBAL.DAT</span></div>
      <label class="dropzone" id="dropzone"><span class="upload-icon" aria-hidden="true">↑</span><strong>选择或拖入 global.dat</strong><span>支持单个文件 · 最大 32 MiB · 存档不会上传至服务器</span><input id="file" type="file" accept=".dat" aria-label="选择 global.dat 存档文件"></label>
      <div id="file-status" role="status" aria-live="polite">尚未载入存档</div>
      <details class="help"><summary>在哪里找到存档？如何替换？</summary><ol><li>退出游戏，复制整个存档文件夹作为备份。</li><li>打开 <code>文档 / My Games / Underrail / Saves / 你的存档</code>，选择里面的 <code>global.dat</code>。</li><li>填写真实角色等级并重新分配点数，下载修改后的文件。</li><li>将下载的文件重命名为 <code>global.dat</code>，替换<strong>备份副本</strong>内的同名文件。其余文件保留原样，再进游戏核对。</li></ol><p>已验证格式：Underrail 1.3.1.2。文件结构不匹配会拒绝编辑。支持现代 Chrome、Edge、Firefox、Safari。</p></details>
    </section>
    <section id="editor" hidden>
      <div class="panel-heading editor-heading"><span class="step">02</span><h2>重新分配</h2><button id="reset" class="quiet">还原全部修改</button></div>
      <div class="budget-bar"><label class="level-label">角色真实等级 <input id="level" type="number" min="1" max="30" step="1" placeholder="1–30" inputmode="numeric"></label><div><span>属性待分配</span><strong id="attr-left">0</strong></div><div><span>技能待分配</span><strong id="skill-left">0</strong></div><div><span>每项技能上限</span><strong id="skill-cap">—</strong></div></div>
      <p class="muted">只重新分配已经投入的点数；原有未分配点数保持不变。此处填写等级仅用于校验，不会修改角色等级。</p>
      <section class="stat-panel"><div class="section-title"><h3>基础属性</h3><span>BASE ABILITIES</span></div><p class="muted">基础值范围 3–20。请将收回的点数全部分配完毕。</p><div id="attributes" class="attributes-grid"></div></section>
      <section class="stat-panel"><div class="section-title"><h3>技能</h3><span>SKILLS</span></div><p class="muted">编辑投入点数。实际技能效果受属性、装备与协同影响，请以游戏内重新计算的数值为准。</p><div id="skills" class="skills-grid"></div></section>
      <section class="stat-panel"><div class="section-title"><h3>专长</h3><span>FEATS / 实验性替换</span></div><p class="muted">显示已识别专长并检查前置条件。替换仅改变现有槽位，不增减数量。灵能解锁及特殊专长受保护；专精点不支持修改。</p><label class="experimental"><input id="experimental" type="checkbox"> 启用实验性专长替换（部分内部 ID 来自上游推断，未完成全专长游戏实测）</label><div id="feats" class="feats-grid"></div><p class="muted">未映射的专长和其他存档内容原样保留。前置条件来自上游 Wiki 规则，可能不覆盖所有剧情、装备和专精限制。</p></section>
      <section class="export-panel"><div class="panel-heading"><span class="step">03</span><h2>校验与导出</h2></div><div id="validation" role="status" aria-live="polite"></div><details id="changes"><summary>查看本次修改</summary><ul id="change-list"></ul></details><div class="export-actions"><button id="backup" class="secondary">下载原始文件备份</button><button id="export" class="primary" disabled>下载洗点后的存档 <span aria-hidden="true">↓</span></button></div><p class="muted">导出名称：global-respec.dat。导出后，请将文件重命名为 global.dat 放回存档副本。</p></section>
    </section>
    <section class="principles"><div><span>01 / PRIVATE</span><h3>存档留在你手中</h3><p>读取、编辑与导出都在当前浏览器完成。无需注册，无需安装。</p></div><div><span>02 / CONSISTENT</span><h3>每一点都有去处</h3><p>保持已投入点数总额，检查技能上限与已识别专长的前置条件。</p></div><div><span>03 / REVERSIBLE</span><h3>从副本重新开始</h3><p>生成独立下载文件。保留原存档，随时返回原来的旅程。</p></div></section>
  </main><footer><span>UNDERRAIL · 社区工具 / 非官方</span><nav aria-label="项目来源"><a href="https://github.com/Mostlai/underrail-respec-zh" target="_blank" rel="noopener noreferrer">项目源码</a><a href="https://github.com/MotionCorrect/underrail-respec-editor" target="_blank" rel="noopener noreferrer">上游编辑器 · MIT</a><a href="https://github.com/1899-000/Underrail_Chinese_translation_C" target="_blank" rel="noopener noreferrer">C 版汉化</a></nav></footer>`;

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const status = el("file-status");
let save: Save | undefined;
let proposal: Proposal | undefined;
let enabledFeats = false;
let loading = false;
let exporting = false;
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
  const english = document.createElement("span");
  english.textContent = name;
  text.append(title, english);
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
}

function renderFeats() {
  if (!save || !proposal) return;
  el("feats").replaceChildren(
    ...save.feats.map((feat, i) => {
      const row = document.createElement("div");
      row.className = "feat-card";
      const label = document.createElement("label");
      label.htmlFor = `feat-${i}`;
      label.textContent = `${zh(feat.name)} · ${feat.name}`;
      const select = document.createElement("select");
      select.id = label.htmlFor;
      select.disabled = !enabledFeats || !canReplace(feat.name);
      for (const name of [
        feat.name,
        ...replacementNames.filter((n) => n !== feat.name),
      ]) {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = `${zh(name)} / ${name}`;
        select.append(option);
      }
      select.value = proposal!.feats[i];
      const help = document.createElement("p");
      help.className = "feat-requirements";
      help.textContent =
        requirements(proposal!.feats[i]).join(" · ") || "无已映射前置条件";
      select.addEventListener("change", () => {
        if (proposal) {
          proposal.feats[i] = select.value;
          help.textContent =
            requirements(select.value).join(" · ") || "无已映射前置条件";
          update();
        }
      });
      row.append(label, select, help);
      if (!canReplace(feat.name)) {
        const locked = document.createElement("small");
        locked.textContent = "特殊专长 · 保留原值";
        row.append(locked);
      }
      return row;
    }),
  );
  if (!save.feats.length)
    el("feats").textContent =
      "没有识别到已映射的专长。所有未识别内容原样保留。";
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
  el("skill-cap").textContent =
    Number.isInteger(proposal.level) &&
    proposal.level >= 1 &&
    proposal.level <= 30
      ? String(proposal.level * 5 + 10)
      : "—";
  const errors = validate(save, proposal);
  const validation = el("validation");
  validation.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = errors.length
    ? `还有 ${errors.length} 项需要调整`
    : "校验通过，可以导出";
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
    el<HTMLInputElement>("experimental").checked = false;
    el<HTMLInputElement>("level").value = "";
    status.textContent = `已载入 ${file.name} · ${(file.size / 1024).toFixed(1)} KiB · ${next.feats.length} 项已识别专长`;
    status.className = "loaded";
    el("editor").hidden = false;
    renderStats();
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
el("reset").addEventListener("click", () => {
  if (!save || !proposal) return;
  const level = proposal.level;
  proposal = initialProposal(save);
  proposal.level = level;
  renderStats();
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
    const data = await writeSave(save, structuredClone(proposal));
    download(data, "global-respec.dat");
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
      !save || !proposal || validate(save, proposal).length > 0;
  }
});

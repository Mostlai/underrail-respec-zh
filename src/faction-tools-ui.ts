import {
  FACELESS_FLAGS,
  KILL_COUNTERS,
  facelessVerdict,
  checkpointChanges,
  skipMindreadingChanges,
} from "./faction-tools";
import type { Save, Proposal } from "./save";
import { parseGraph, member } from "./nrbf";
export const factionToolsMarkup = `<details class="puzzle"><summary>无面者判定与击杀计数</summary><p class="table-note">按参考实现的游戏规则预览；剧情和个人关系可能影响实际结果。下列操作写入世界变量，默认不改动。</p><div id="faceless-flags" class="character-grid"></div><pre id="faceless-verdict" role="status"></pre><div class="table-toolbar"><select id="checkpoint-mode" aria-label="无面者检查站"><option value="open">重新判定</option><option value="allowed">允许通行</option><option value="forbidden">禁止通行</option></select><button id="set-checkpoint">设置检查站状态</button><button id="skip-mindreading">跳过卡住的读心流程</button></div><div id="kill-counters" class="character-grid"></div></details>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function factionToolsUI(
  state: () => { save?: Save; proposal?: Proposal },
  update: () => void,
) {
  function readers() {
    const { save, proposal } = state();
    if (!save || !proposal) return;
    const stored = new Map(
      save.extended.character.variables.map((v) => [v.name, v.value]),
    );
    const variable = (key: string) => {
      if (key in proposal.structure.variables)
        return proposal.structure.variables[key];
      const v = stored.get(key);
      return v === "true"
        ? true
        : v === "false"
          ? false
          : v !== undefined && /^-?\d+$/.test(v)
            ? Number(v)
            : undefined;
    };
    const graph = parseGraph(save.payload),
      d = member(graph, graph.root, "TG:D"),
      difficulty =
        typeof d === "number" ? d : Number(member(graph, d, "value__") ?? 1);
    const relation = (from: string, to: string) =>
      from === "player" &&
      proposal.extra.scalars[`attitude:${to}`] !== undefined
        ? proposal.extra.scalars[`attitude:${to}`]
        : to === "player" && proposal.extra.relations[from] !== undefined
          ? proposal.extra.relations[from]
          : save.extended.relations[from]?.[to];
    return { variable, relation, difficulty };
  }
  function result() {
    const r = readers();
    if (!r) return;
    const score = facelessVerdict(r.variable, r.relation, r.difficulty);
    el("faceless-verdict").textContent =
      `判定：${score.outcome} · 分数 ${score.score} · 击杀 ${score.kills}${score.spy ? " · 可能被视为间谍" : ""}\n${score.steps.join("\n")}`;
  }
  function set(key: string, value: boolean | number) {
    const { proposal } = state();
    if (!proposal) return;
    proposal.structure.variables[key] = value;
    result();
    update();
  }
  el("set-checkpoint").addEventListener("click", () => {
    const { proposal } = state();
    if (!proposal) return;
    Object.assign(
      proposal.structure.variables,
      checkpointChanges(
        el<HTMLSelectElement>("checkpoint-mode").value as
          | "open"
          | "allowed"
          | "forbidden",
      ),
    );
    result();
    update();
  });
  el("skip-mindreading").addEventListener("click", () => {
    const { proposal } = state(),
      r = readers();
    if (!proposal || !r) return;
    Object.assign(
      proposal.structure.variables,
      skipMindreadingChanges(r.variable, r.relation, r.difficulty),
    );
    result();
    update();
  });
  return {
    render() {
      const r = readers();
      if (!r) return;
      el("faceless-flags").replaceChildren(
        ...FACELESS_FLAGS.map(([key, text]) => {
          const label = document.createElement("label"),
            input = document.createElement("input");
          input.type = "checkbox";
          input.checked = !!r.variable(key);
          label.append(input, document.createTextNode(text));
          input.addEventListener("change", () => set(key, input.checked));
          return label;
        }),
      );
      el("kill-counters").replaceChildren(
        ...KILL_COUNTERS.map(([key, text]) => {
          const label = document.createElement("label"),
            input = document.createElement("input");
          label.textContent = text;
          input.type = "number";
          input.min = "0";
          input.max = "100000";
          input.value = String(r.variable(key) ?? 0);
          input.addEventListener("input", () => {
            const n = Number(input.value);
            set(key, n);
            if (key === "faction_xphw_exoBase_exosoldiers_killed")
              set("faction_xphw_exoBase_exosoldiers_tooManyKilled", n >= 12);
          });
          label.append(input);
          return label;
        }),
      );
      result();
    },
  };
}

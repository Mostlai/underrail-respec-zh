import {
  parseIntervals,
  decipher,
  codeParts,
  parseAtoms,
  parseReagents,
  phoneButtons,
  PHONE_BUTTONS,
  CONSOLE_SEQUENCES,
} from "./puzzles";
import type { Save } from "./save";
import { parseGraph, isObject, member } from "./nrbf";
export const puzzleMarkup = `<section id="puzzles-panel" role="tabpanel" aria-labelledby="tab-puzzles" hidden><h2>谜题工具</h2><button id="fill-puzzles">从存档填入线索</button><details class="puzzle" open><summary>音符密码</summary><label>三个音程（数字或英文名称）<input id="cipher-intervals" placeholder="0, 3, 7"></label><label>音符原文（每行一段）<textarea id="cipher-lines" rows="4"></textarea></label><label>八度密钥（与原文行数对应）<textarea id="cipher-keys" rows="3"></textarea></label><button id="solve-cipher">解密</button><pre id="cipher-result" role="status"></pre></details><details class="puzzle"><summary>诱变剂</summary><label>目标序列<textarea id="mutagen-target" rows="2" placeholder="GP S2 DW"></textarea></label><label>试剂（每行 名称: 序列）<textarea id="mutagen-reagents" rows="7" placeholder="Io-1: GP S2 -DW"></textarea></label><button id="solve-mutagen">计算最短顺序</button><button id="cancel-mutagen" disabled>取消</button><pre id="mutagen-result" role="status"></pre></details><details class="puzzle"><summary>紧急电话</summary><div class="character-grid">${PHONE_BUTTONS.map(([id, name]) => `<label>${name}<input id="phone-${id}" type="number" min="1" max="6" aria-label="${name}声音编号"></label>`).join("")}</div><label>声音序列<input id="phone-sequence" placeholder="3 1 4"></label><button id="solve-phone">转换按钮</button><pre id="phone-result" role="status"></pre></details><details class="puzzle"><summary>L/S 控制台</summary><label>存档中的序列<input id="console-sequence" readonly></label><p class="table-note">未生成时，三种可能顺序如下。L 为长声，S 为短声。</p><pre>${CONSOLE_SEQUENCES.join("\n")}</pre></details><p id="puzzle-status" class="table-note"></p></section>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function puzzleUI(getSave: () => Save | undefined) {
  let worker: Worker | undefined;
  function safe(id: string, run: () => string) {
    try {
      el(id).textContent = run();
    } catch (e) {
      el(id).textContent = e instanceof Error ? e.message : String(e);
    }
  }
  el("solve-cipher").addEventListener("click", () =>
    safe("cipher-result", () => {
      const lines = el<HTMLTextAreaElement>("cipher-lines")
          .value.trim()
          .split("\n"),
        keys = el<HTMLTextAreaElement>("cipher-keys").value.trim().split("\n"),
        intervals = parseIntervals(
          el<HTMLInputElement>("cipher-intervals").value,
        );
      if (lines.length !== keys.length) throw new Error("原文与密钥行数不一致");
      const plaintext = lines.map((line, i) =>
        decipher(line, keys[i].trim(), intervals),
      );
      return (
        plaintext.join("\n") +
        "\n数字线索：" +
        codeParts(plaintext.join(" ")).join("")
      );
    }),
  );
  el("solve-phone").addEventListener("click", () =>
    safe("phone-result", () =>
      phoneButtons(
        el<HTMLInputElement>("phone-sequence").value,
        PHONE_BUTTONS.map(([id]) =>
          Number(el<HTMLInputElement>(`phone-${id}`).value),
        ),
      ).join(" → "),
    ),
  );
  function stop() {
    worker?.terminate();
    worker = undefined;
    el<HTMLButtonElement>("solve-mutagen").disabled = false;
    el<HTMLButtonElement>("cancel-mutagen").disabled = true;
  }
  el("cancel-mutagen").addEventListener("click", () => {
    stop();
    el("mutagen-result").textContent = "已取消";
  });
  el("solve-mutagen").addEventListener("click", () => {
    stop();
    const target = parseAtoms(el<HTMLTextAreaElement>("mutagen-target").value),
      reagents = parseReagents(
        el<HTMLTextAreaElement>("mutagen-reagents").value,
      );
    worker = new Worker(new URL("./puzzle-worker.ts", import.meta.url), {
      type: "module",
    });
    el("mutagen-result").textContent = "计算中…";
    el<HTMLButtonElement>("solve-mutagen").disabled = true;
    el<HTMLButtonElement>("cancel-mutagen").disabled = false;
    worker.onmessage = (event) => {
      const { error, result } = event.data;
      el("mutagen-result").textContent =
        error ??
        (result
          ? result
              .map(
                (r: { name: string; state: string[] }, i: number) =>
                  `${i + 1}. ${r.name} → ${r.state.join(" ")}`,
              )
              .join("\n")
          : "指定步数内没有找到解");
      stop();
    };
    worker.onerror = () => {
      el("mutagen-result").textContent = "计算失败，请检查输入";
      stop();
    };
    worker.postMessage({ target, reagents });
  });
  function fill() {
    const save = getSave();
    if (!save) return;
    const vars = new Map(
      save.extended.character.variables.map((v) => [v.name, v.value]),
    );
    el<HTMLInputElement>("cipher-intervals").value =
      vars.get("global_xpbl_encryptedText_intervalKey") ?? "";
    const lines: string[] = [],
      keys: string[] = [];
    for (let i = 0; vars.has(`global_xpbl_encryptedString${i}`); i++) {
      lines.push(vars.get(`global_xpbl_encryptedString${i}`)!);
      keys.push(vars.get(`global_xpbl_encryptedString${i}_key`) ?? "");
    }
    if (vars.has("global_xpbl_encryptedKeypadCode")) {
      lines.push(vars.get("global_xpbl_encryptedKeypadCode")!);
      keys.push(vars.get("global_xpbl_encryptedKeypadCode_key") ?? "");
    }
    el<HTMLTextAreaElement>("cipher-lines").value = lines.join("\n");
    el<HTMLTextAreaElement>("cipher-keys").value = keys.join("\n");
    for (const [id] of PHONE_BUTTONS)
      el<HTMLInputElement>(`phone-${id}`).value =
        vars.get(`loc_up_emergencyPhoneNumber_${id}`) ?? "";
    el<HTMLInputElement>("phone-sequence").value =
      vars.get("loc_up_emergencyPhoneHideoutOneCurrentSequenceString") ??
      vars.get("loc_up_emergencyPhoneHideoutTwoCurrentSequenceString") ??
      "";
    el<HTMLInputElement>("console-sequence").value =
      vars.get("loc_dun_ccResOffice_actualSequence") ?? "";
    const graph = parseGraph(save.payload),
      mcx = [...graph.objects.values()].find(
        (v) => isObject(v) && v.name === "MCX",
      );
    if (isObject(mcx)) {
      const entries = (o: typeof mcx, prefix: string) =>
        Array.from(
          { length: Number(member(graph, o, prefix + ":Count") ?? 0) },
          (_, i) => member(graph, o, `${prefix}:${i}`),
        );
      const atoms = entries(mcx, "MCX:A").map(String);
      const sequence = (o: unknown) =>
        isObject(o as never)
          ? entries(o as typeof mcx, "MCY:C").map(
              (n) => (Number(n) < 0 ? "-" : "") + atoms[Math.abs(Number(n))],
            )
          : [];
      el<HTMLTextAreaElement>("mutagen-target").value = sequence(
        member(graph, mcx, "MCX:T"),
      ).join(" ");
      const count = Number(member(graph, mcx, "MCX:R:Count") ?? 0);
      el<HTMLTextAreaElement>("mutagen-reagents").value = Array.from(
        { length: count },
        (_, i) =>
          `#${i}: ${sequence(member(graph, mcx, `MCX:R:${i}`)).join(" ")}`,
      ).join("\n");
    }
    el("puzzle-status").textContent =
      "已填入存档中存在的线索。空白表示尚未生成；诱变剂 #编号为内部试剂索引，可手动改成游戏中的名字。";
  }
  el("fill-puzzles").addEventListener("click", fill);
  return {
    reset() {
      stop();
      for (const id of [
        "cipher-result",
        "mutagen-result",
        "phone-result",
        "puzzle-status",
      ])
        el(id).textContent = "";
      for (const id of [
        "cipher-intervals",
        "cipher-lines",
        "cipher-keys",
        "mutagen-target",
        "mutagen-reagents",
        "phone-sequence",
        "console-sequence",
        ...PHONE_BUTTONS.map(([id]) => `phone-${id}`),
      ])
        el<HTMLInputElement>(id).value = "";
    },
  };
}

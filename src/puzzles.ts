// GPL-3.0-or-later; algorithms adapted from Chromdioxyde/puzzles.py.
export const INTERVALS = [
  "perfect unison",
  "minor second",
  "major second",
  "minor third",
  "major third",
  "perfect fourth",
  "diminished fifth",
  "perfect fifth",
  "minor sixth",
  "major sixth",
  "minor seventh",
  "major seventh",
  "perfect octave",
];
const NOTES: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export const parseIntervals = (text: string) => {
  const matches = text
    .toLowerCase()
    .match(
      new RegExp(
        [...INTERVALS].sort((a, b) => b.length - a.length).join("|"),
        "g",
      ),
    );
  return matches
    ? matches.map((n) => INTERVALS.indexOf(n))
    : (text.match(/\d+/g) ?? []).map(Number);
};
export function decipher(line: string, key: string, intervals: number[]) {
  if (
    !/^\d{3}/.test(key) ||
    intervals.length !== 3 ||
    intervals.some((n) => !Number.isInteger(n) || n < 0 || n > 12)
  )
    throw new Error("需要三个音程（0–12）和以三位数字开头的八度密钥");
  const table = new Map<number, string>(),
    [a, b, c] = intervals;
  [a, a + b, a + c].forEach((shift, group) => {
    for (let k = 0; k < 12; k++)
      table.set(Number(key[group]) * 12 + shift + k, ALPHABET[group * 12 + k]);
  });
  let at = 3;
  return (line.match(/[A-G][#b]?|[^\n]/g) ?? [])
    .map((t) => {
      if (NOTES[t] === undefined) return t;
      const d = key[at++];
      return d === "?" || d === "*"
        ? "*"
        : d === undefined
          ? "¿"
          : (table.get(Number(d) * 12 + NOTES[t]) ?? "¿");
    })
    .join("");
}
export function codeParts(text: string) {
  const digits = text.match(/\d/g);
  if (digits?.length) return digits;
  const words = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
  ];
  return (text.toLowerCase().match(/[a-z]+/g) ?? [])
    .filter((w) => words.includes(w))
    .map((w) => String(words.indexOf(w)));
}
export const parseAtoms = (text: string) =>
  (text.match(/(?:^|\s)(-?[A-Za-z0-9]{2})(?=\s|$)/g) ?? []).map((s) =>
    s.trim(),
  );
export function parseReagents(text: string): [string, string[]][] {
  const out: [string, string[]][] = [];
  let pending = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim(),
      name = line.match(/^(?:reagent name|试剂名|试剂名称)[:：]\s*(.+)/i),
      sequence = line.match(/^(?:sequence|序列)[:：]\s*(.*)/i),
      pair = line.match(/^([^:：]+)[:：]\s*(.+)/);
    if (name) {
      pending = name[1];
      continue;
    }
    if (sequence && pending) {
      out.push([pending, parseAtoms(sequence[1])]);
      pending = "";
    } else if (pair && parseAtoms(pair[2]).length)
      out.push([pair[1], parseAtoms(pair[2])]);
  }
  return out;
}
export function addReagent(compound: string[], atoms: string[]) {
  const out = [...compound];
  for (const atom of atoms) {
    if (atom.startsWith("-")) {
      const at = out.indexOf(atom.slice(1));
      if (at >= 0) out.splice(at, 1);
    } else if (!out.includes(atom)) out.push(atom);
  }
  return out;
}
export function solveMutagen(
  target: string[],
  reagents: [string, string[]][],
  maxSteps = 12,
  maxNodes = 2000000,
) {
  if (
    !target.length ||
    new Set(target).size !== target.length ||
    target.length > 30 ||
    reagents.length > 30 ||
    maxSteps < 0 ||
    maxSteps > 15
  )
    throw new Error("目标序列或试剂数量无效");
  const usable = reagents.filter(
    ([name]) => !name.toLowerCase().startsWith("exitus"),
  );
  const blocks = new Array(target.length + 1).fill(Infinity);
  blocks[target.length] = 0;
  for (let i = target.length - 1; i >= 0; i--)
    for (const [, atoms] of usable) {
      let k = i;
      for (const atom of atoms) if (atom === target[k]) k++;
      if (k > i) blocks[i] = Math.min(blocks[i], 1 + blocks[k]);
    }
  if (!Number.isFinite(blocks[0])) return null;
  const bound = (state: string[]) => {
    let k = 0;
    for (const a of state) if (a === target[k]) k++;
    return Math.max(blocks[k], state.join(" ") === target.join(" ") ? 0 : 1);
  };
  const path: { name: string; state: string[] }[] = [];
  let nodes = 0;
  function search(
    state: string[],
    depth: number,
    limit: number,
    seen: Map<string, number>,
  ): boolean {
    if (++nodes > maxNodes)
      throw new Error("搜索达到上限，请缩小步数或检查试剂输入");
    if (state.join(" ") === target.join(" ")) return true;
    if (depth + bound(state) > limit) return false;
    for (const [name, atoms] of usable) {
      const next = addReagent(state, atoms),
        key = next.join(" ");
      if ((seen.get(key) ?? Infinity) <= depth + 1) continue;
      seen.set(key, depth + 1);
      path.push({ name, state: next });
      if (search(next, depth + 1, limit, seen)) return true;
      path.pop();
    }
    return false;
  }
  for (let limit = blocks[0]; limit <= maxSteps; limit++)
    if (search([], 0, limit, new Map([["", 0]]))) return [...path];
  return null;
}
export const PHONE_BUTTONS = [
  ["redCross", "红色十字"],
  ["rat", "红色鼠犬"],
  ["security", "绿色盾牌"],
  ["wrench", "黄色扳手"],
  ["hazard", "红色感叹号"],
  ["info", "蓝色感叹号"],
] as const;
export function phoneButtons(sequence: string, numbers: number[]) {
  if (
    numbers.length !== 6 ||
    new Set(numbers).size !== 6 ||
    numbers.some((n) => !Number.isInteger(n) || n < 1 || n > 6)
  )
    throw new Error("六个按钮的声音编号必须是 1–6 的不重复排列");
  const digits = sequence.match(/\d/g) ?? [];
  if (!digits.length || digits.some((n) => !numbers.includes(Number(n))))
    throw new Error("输入序列必须只包含 1–6");
  return digits.map((n) => PHONE_BUTTONS[numbers.indexOf(Number(n))][1]);
}
export const CONSOLE_SEQUENCES = [
  "LLSLLSSSLSLSLSL",
  "SSSLSLSLSLLLSLL",
  "LSLSLLLSLLSSSLS",
];

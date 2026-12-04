import type { Field } from "./nrbf";
export type Patch = { offset: number; end: number; bytes: Uint8Array };
export const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
export const int32 = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, n, true);
  return b;
};
export const reference = (id: number) => concat(new Uint8Array([9]), int32(id));
export const stringRecord = (id: number, text: string) => {
  const bytes = new TextEncoder().encode(text),
    length: number[] = [];
  let n = bytes.length;
  do {
    length.push((n & 127) | (n > 127 ? 128 : 0));
    n >>>= 7;
  } while (n);
  return concat(new Uint8Array([6]), int32(id), new Uint8Array(length), bytes);
};
export function fieldPatch(field: Field, bytes: Uint8Array): Patch {
  if (field.end === undefined) throw new Error("缺少字段边界");
  return { offset: field.offset, end: field.end, bytes };
}
export function patchPayload(payload: Uint8Array, patches: Patch[]) {
  const sorted = [...patches].sort((a, b) => a.offset - b.offset);
  let end = 0;
  for (const p of sorted) {
    if (p.offset < end || p.end < p.offset || p.end > payload.length)
      throw new Error("字段修改重叠或越界");
    end = p.end;
  }
  return concat(
    ...sorted.flatMap((p, i) => [
      payload.subarray(i ? sorted[i - 1].end : 0, p.offset),
      p.bytes,
    ]),
    payload.subarray(sorted.at(-1)?.end ?? 0),
  );
}

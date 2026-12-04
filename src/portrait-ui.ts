export const portraitMarkup = `<details class="puzzle"><summary>制作自定义头像</summary><label>选择图片<input id="portrait-image" type="file" accept="image/png,image/jpeg,image/webp,image/bmp"></label><label>头像文件名<input id="portrait-name" value="custom_portrait" pattern="[A-Za-z0-9_-]+" maxlength="60"></label><canvas id="portrait-canvas" width="200" height="200" hidden></canvas><button id="download-portrait" disabled>下载三个尺寸</button><p class="table-note">居中裁成正方形，输出 200 / 100 / 50 像素。将三个 PNG 放入游戏的 CustomPortraits 文件夹后重启游戏，头像 ID 使用此文件名。</p><p id="portrait-status" role="status"></p></details>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const portraitCrop = (width: number, height: number) => {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw new Error("图片尺寸无效");
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
};
export function portraitUI() {
  let bitmap: ImageBitmap | undefined;
  el("portrait-image").addEventListener("change", async (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("图片不能超过 20 MiB");
      const next = await createImageBitmap(file);
      if (next.width * next.height > 40000000) {
        next.close();
        throw new Error("图片像素过大");
      }
      bitmap?.close();
      bitmap = next;
      const canvas = el<HTMLCanvasElement>("portrait-canvas"),
        ctx = canvas.getContext("2d")!,
        crop = portraitCrop(next.width, next.height);
      ctx.clearRect(0, 0, 200, 200);
      ctx.drawImage(next, crop.x, crop.y, crop.size, crop.size, 0, 0, 200, 200);
      canvas.hidden = false;
      el<HTMLButtonElement>("download-portrait").disabled = false;
      el("portrait-status").textContent =
        `已载入 ${next.width} × ${next.height}`;
    } catch (e) {
      el("portrait-status").textContent =
        e instanceof Error ? e.message : String(e);
    }
  });
  el("download-portrait").addEventListener("click", async () => {
    if (!bitmap) return;
    const name = el<HTMLInputElement>("portrait-name").value;
    if (!/^[a-zA-Z0-9_-]{1,60}$/.test(name)) {
      el("portrait-status").textContent =
        "文件名只能包含字母、数字、横线和下划线";
      return;
    }
    const crop = portraitCrop(bitmap.width, bitmap.height);
    for (const [size, suffix] of [
      [200, "h"],
      [100, "l"],
      [50, "s"],
    ] as const) {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas
        .getContext("2d")!
        .drawImage(
          bitmap,
          crop.x,
          crop.y,
          crop.size,
          crop.size,
          0,
          0,
          size,
          size,
        );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) continue;
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = `${name.toLowerCase()}_${suffix}.png`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    el("portrait-status").textContent =
      "已下载三个 PNG；浏览器如拦截连续下载，请允许本网站下载多个文件。";
  });
}

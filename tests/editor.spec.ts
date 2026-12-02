import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { readSave } from "../src/save";

const path = fileURLToPath(
  new URL("./fixtures/jetski_global.dat", import.meta.url),
);

test("local upload, balanced edit and download work without sending any save data", async ({
  page,
}, info) => {
  const errors: string[] = [],
    requests: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.method() !== "GET" || !r.url().startsWith("http://127.0.0.1:4173/"))
      requests.push(`${r.method()} ${r.url()}`);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "重塑你的",
  );
  await page.screenshot({
    path: info.outputPath("landing.png"),
    fullPage: true,
  });
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await expect(page.locator("#file-status")).toContainText("已载入");
  await expect(
    page.getByRole("button", { name: "下载洗点后的存档" }),
  ).toBeDisabled();
  await page.getByLabel("角色真实等级").fill("12");
  await expect(
    page.getByRole("button", { name: "下载洗点后的存档" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "减少力量", exact: true }).click();
  await expect(page.locator("#attr-left")).toHaveText("1");
  await expect(
    page.getByRole("button", { name: "下载洗点后的存档" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "增加灵巧", exact: true }).click();
  await page.getByRole("button", { name: "减少弩", exact: true }).click();
  await page.getByRole("button", { name: "增加黑客", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "下载洗点后的存档" }),
  ).toBeEnabled();
  await page.screenshot({
    path: info.outputPath("editor.png"),
    fullPage: true,
  });
  const waitDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载洗点后的存档" }).click();
  const download = await waitDownload;
  expect(download.suggestedFilename()).toBe("global-respec.dat");
  const checked = await readSave(
    new Uint8Array(await readFile((await download.path())!)),
  );
  expect(checked.attributes[0].base).toBe(6);
  expect(checked.attributes[1].base).toBe(6);
  expect(checked.skills[3].base).toBe(64);
  expect(checked.skills[8].base).toBe(41);
  await page.getByRole("button", { name: "还原全部修改" }).click();
  await expect(page.locator("#attributes-0")).toHaveValue("7");
  await expect(page.locator("#skills-3")).toHaveValue("65");
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("invalid replacement file clears old state and cannot export stale save", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await expect(page.locator("#editor")).toBeVisible();
  await page
    .getByLabel("选择 global.dat 存档文件")
    .setInputFiles({
      name: "bad.dat",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("invalid"),
    });
  await expect(page.locator("#file-status")).toContainText("文件不是受支持");
  await expect(page.locator("#editor")).toBeHidden();
});

test("experimental feat replacement requires opt-in and can be reset", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  const feat = page.getByLabel("高速代谢 · Fast Metabolism", { exact: true });
  await expect(feat).toBeDisabled();
  await page.getByLabel("启用实验性专长替换", { exact: false }).check();
  await expect(feat).toBeEnabled();
  await feat.selectOption("Conditioning");
  await page.getByLabel("角色真实等级").fill("12");
  await expect(
    page.getByRole("button", { name: "下载洗点后的存档" }),
  ).toBeEnabled();
  await expect(
    page.getByLabel("灵能亲和 · Psi Empathy", { exact: true }),
  ).toBeDisabled();
  await page.getByLabel("启用实验性专长替换", { exact: false }).uncheck();
  await expect(feat).toHaveValue("Fast Metabolism");
});

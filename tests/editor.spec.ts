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
    "Underrail 存档编辑器",
  );
  await page.screenshot({
    path: info.outputPath("landing.png"),
    fullPage: true,
  });
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await expect(page.locator("#file-status")).toContainText("已载入");
  await expect(page.getByLabel("角色等级", { exact: true })).toHaveValue("11");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await page.getByLabel("角色等级").fill("12");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "减少力量", exact: true }).click();
  await expect(page.locator("#attr-left")).toHaveText("1");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "增加灵巧", exact: true }).click();
  await page.getByRole("button", { name: "减少弩", exact: true }).click();
  await page.getByRole("button", { name: "增加黑客", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await page.screenshot({
    path: info.outputPath("editor.png"),
    fullPage: true,
  });
  const waitDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载修改后的存档" }).click();
  const download = await waitDownload;
  expect(download.suggestedFilename()).toBe("global-respec.dat");
  const checked = await readSave(
    new Uint8Array(await readFile((await download.path())!)),
  );
  expect(checked.attributes[0].base).toBe(6);
  expect(checked.attributes[1].base).toBe(6);
  expect(checked.skills[3].base).toBe(64);
  expect(checked.skills[8].base).toBe(41);
  await page.getByRole("button", { name: "还原修改" }).click();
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
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles({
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
  await page.getByRole("tab", { name: "专长与专精", exact: true }).click();
  const feat = page.getByLabel("高速代谢", { exact: true });
  await expect(feat).toBeHidden();
  await page.getByLabel("允许替换", { exact: false }).check();
  await expect(feat).toBeEnabled();
  await feat.selectOption("Conditioning");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await expect(page.getByLabel("灵能亲和", { exact: true })).toBeDisabled();
  await page.getByLabel("允许替换", { exact: false }).uncheck();
  await expect(feat).toHaveValue("Fast Metabolism");
  await expect(feat).toBeHidden();
});

test("inventory and faction edits export together without requiring a character level", async ({
  page,
}, info) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") writes.push(r.url());
  });
  await page.goto("/");
  await page
    .getByLabel("选择 global.dat 存档文件")
    .setInputFiles(
      fileURLToPath(new URL("./fixtures/assault_global.dat", import.meta.url)),
    );
  await page.getByRole("tab", { name: "背包", exact: true }).click();
  await expect(page.locator("#inventory-status")).toContainText(
    "已识别 121 项",
  );
  const stack = page.getByLabel("南门站信用点数量（槽位 0）", { exact: true });
  await expect(stack).toBeDisabled();
  await page.getByLabel("允许修改背包（实验功能）", { exact: true }).check();
  await stack.fill("5000");
  await page.getByLabel("搜索背包").fill("rathoundleather");
  const quality = page.locator('#items input[aria-label$="品质（槽位 40）"]');
  await quality.fill("150");
  await page.getByRole("tab", { name: "阵营", exact: true }).click();
  await page.getByLabel("搜索阵营").fill("campHathor");
  const relation = page.getByLabel("campHathor 对玩家的关系", { exact: true });
  await expect(relation).toBeDisabled();
  await page.getByLabel("允许修改关系（实验功能）", { exact: true }).check();
  await relation.selectOption("0");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await page.screenshot({
    path: info.outputPath("inventory-factions.png"),
    fullPage: true,
  });
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载修改后的存档" }).click();
  const downloaded = await pending;
  const result = await readSave(
    new Uint8Array(await readFile((await downloaded.path())!)),
  );
  expect(result.extended.items[0].stack!.value).toBe(5000);
  expect(result.extended.items.find((i) => i.slot === 40)!.quality!.value).toBe(
    150,
  );
  expect(
    result.extended.factions.find((f) => f.id === "campHathor")!.relation.value,
  ).toBe(0);
  expect(writes).toEqual([]);
  await page.getByRole("button", { name: "还原修改" }).click();
  await expect(stack).toHaveValue("346");
  await expect(stack).toBeDisabled();
  await expect(relation).toHaveValue("2");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("tabs isolate content, preserve cross-tab edits, and support keyboard navigation", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await expect(
    page.getByRole("tabpanel", { name: "属性与技能", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#character-panel")).toBeHidden();
  await page.getByLabel("角色等级", { exact: true }).fill("12");
  await page.getByRole("button", { name: "减少力量", exact: true }).click();
  await page.getByRole("button", { name: "增加灵巧", exact: true }).click();
  await page.getByRole("tab", { name: "角色", exact: true }).click();
  await expect(page.locator("#stats-panel")).toBeHidden();
  await page.getByLabel("允许修改角色数值", { exact: true }).check();
  await page.getByLabel("经验", { exact: true }).fill("30000");
  await page.getByLabel("未分配专长点", { exact: true }).fill("2");
  await page.getByRole("tab", { name: "专长与专精", exact: true }).click();
  await page.getByLabel("允许替换（实验功能）", { exact: true }).check();
  await page.getByLabel("高速代谢", { exact: true }).selectOption("Blitz");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeDisabled();
  await page.getByLabel("解禁专长校验", { exact: true }).check();
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await page.screenshot({
    path: info.outputPath("tabs-feats.png"),
    fullPage: true,
  });
  await page.getByRole("tab", { name: "属性与技能", exact: true }).click();
  await expect(page.locator("#attributes-0")).toHaveValue("6");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载修改后的存档" }).click();
  const downloaded = await pending,
    checked = await readSave(
      new Uint8Array(await readFile((await downloaded.path())!)),
    );
  expect(checked.attributes[0].base).toBe(6);
  expect(
    checked.extended.character.scalars.find((s) => s.id === "PC1:E")!.field
      .value,
  ).toBe(30000);
  expect(
    checked.extended.character.scalars.find((s) => s.id === "PC1:FC")!.field
      .value,
  ).toBe(2);
  expect(checked.feats.some((f) => f.name === "Blitz")).toBe(true);
  const { readCapabilities } = await import("../src/capabilities");
  expect(readCapabilities(checked.payload).Abilities).toContain("blitz");
  await page.getByRole("tab", { name: "属性与技能", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "角色", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(
    page.getByRole("tab", { name: "游戏数据", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "世界记录", exact: true }).click();
  await page.getByLabel("搜索世界记录").fill("SelectedBlueprint");
  await expect(page.locator("#variables")).toContainText("SelectedBlueprint");
  expect(await page.locator('[role="tabpanel"]:visible').count()).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("skill unlock survives tab changes and all unlock toggles reset for a new file", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await page.getByLabel("角色等级", { exact: true }).fill("12");
  await page.getByLabel("解禁技能点校验", { exact: true }).check();
  await page.locator("#skills-0").fill("300");
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  await page.getByRole("tab", { name: "专长与专精", exact: true }).click();
  await page.getByLabel("解禁专长校验", { exact: true }).check();
  await page.getByRole("tab", { name: "属性与技能", exact: true }).click();
  await expect(page.locator("#skills-0")).toHaveValue("300");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await expect(
    page.getByLabel("解禁技能点校验", { exact: true }),
  ).not.toBeChecked();
  await expect(page.locator("#skills-0")).toHaveValue("0");
  await page.getByRole("tab", { name: "专长与专精", exact: true }).click();
  await expect(
    page.getByLabel("解禁专长校验", { exact: true }),
  ).not.toBeChecked();
});

test("add active feat, duplicate item and learn blueprint across tabs", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("选择 global.dat 存档文件")
    .setInputFiles(
      fileURLToPath(new URL("./fixtures/assault_global.dat", import.meta.url)),
    );
  await page.getByLabel("角色等级", { exact: true }).fill("6");
  await page.getByRole("tab", { name: "专长与专精", exact: true }).click();
  await page.getByLabel("新增专长", { exact: true }).selectOption("Blitz");
  await page.getByRole("button", { name: "添加专长", exact: true }).click();
  await page.getByLabel("解禁专长校验", { exact: true }).check();
  await page.getByRole("tab", { name: "背包", exact: true }).click();
  await page.getByLabel("允许修改背包（实验功能）", { exact: true }).check();
  await page
    .getByRole("button", { name: "复制物品槽位 0", exact: true })
    .click();
  await page.getByRole("tab", { name: "奇物与蓝图", exact: true }).click();
  await page.getByRole("button", { name: "学习蓝图", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeEnabled();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载修改后的存档" }).click();
  const download = await pending,
    checked = await readSave(
      new Uint8Array(await readFile((await download.path())!)),
    );
  expect(checked.extended.inventoryCount).toBe(122);
  expect(checked.feats.some((f) => f.name === "Blitz")).toBe(true);
  const { readCapabilities } = await import("../src/capabilities");
  expect(readCapabilities(checked.payload).Abilities).toContain("blitz");
  const original = await readSave(
    new Uint8Array(
      await readFile(
        fileURLToPath(
          new URL("./fixtures/assault_global.dat", import.meta.url),
        ),
      ),
    ),
  );
  expect(checked.extended.character.blueprints.length).toBe(
    original.extended.character.blueprints.length + 1,
  );
});

test("puzzle tools run locally and the mutagen worker returns a usable sequence", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await page.getByRole("tab", { name: "谜题", exact: true }).click();
  await page.locator("#cipher-intervals").fill("0, 0, 0");
  await page.locator("#cipher-lines").fill("C D E");
  await page.locator("#cipher-keys").fill("135111");
  await page.getByRole("button", { name: "解密", exact: true }).click();
  await expect(page.locator("#cipher-result")).toContainText("a c e");
  await page.getByText("诱变剂", { exact: true }).click();
  await page.locator("#mutagen-target").fill("GP S2");
  await page.locator("#mutagen-reagents").fill("Io-1: GP DW\nIo-2: -DW S2");
  await page.getByRole("button", { name: "计算最短顺序", exact: true }).click();
  await expect(page.locator("#mutagen-result")).toContainText("Io-2");
  await page
    .getByRole("button", { name: "从存档填入线索", exact: true })
    .click();
  await expect(page.locator("#puzzle-status")).toContainText("已填入");
});

test("equipment and world tabs stay compact and custom portrait generation works", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await page.getByRole("tab", { name: "装备与构筑", exact: true }).click();
  await expect(page.locator("#build-result")).not.toBeEmpty();
  await expect(page.locator("#compare-stats tr").first()).toBeVisible();
  await page.getByRole("tab", { name: "地图与查找", exact: true }).click();
  await expect(page.locator("#world-current")).toContainText("当前区域");
  await page.getByRole("tab", { name: "角色", exact: true }).click();
  await page.getByText("制作自定义头像", { exact: true }).click();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP4z8DwH4QZYAwAR8oH+WdZbrcAAAAASUVORK5CYII=",
    "base64",
  );
  await page.locator("#portrait-image").setInputFiles({
    name: "portrait.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(page.locator("#download-portrait")).toBeEnabled();
  const pending = page.waitForEvent("download");
  await page.locator("#download-portrait").click();
  const downloaded = await pending;
  expect(downloaded.suggestedFilename()).toMatch(/custom_portrait_[hls]\.png/);
});

test("navigation fits its viewport and leaves export actions accessible on each panel", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("选择 global.dat 存档文件").setInputFiles(path);
  await expect(page.locator(".upload-panel")).toHaveClass(/has-file/);
  const nav = await page.getByRole("tablist").boundingBox(),
    mainPanel = await page.locator("#stats-panel").boundingBox();
  expect(nav).not.toBeNull();
  expect(mainPanel).not.toBeNull();
  if (info.project.name === "mobile") {
    await expect(page.getByRole("tablist")).toHaveAttribute(
      "aria-orientation",
      "horizontal",
    );
    expect(nav!.y + nav!.height).toBeLessThan(mainPanel!.y);
  } else {
    await expect(page.getByRole("tablist")).toHaveAttribute(
      "aria-orientation",
      "vertical",
    );
    expect(nav!.x + nav!.width).toBeLessThan(mainPanel!.x);
  }
  await page.getByRole("tab", { name: "角色", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "下载修改后的存档" }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("ui-character.png"),
    fullPage: true,
  });
  await page.getByRole("tab", { name: "专长与专精", exact: true }).click();
  await expect(page.locator("#unlock-feats")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("ui-feats.png"),
    fullPage: true,
  });
  await page.getByRole("tab", { name: "背包", exact: true }).click();
  await expect(page.getByLabel("搜索背包")).toBeVisible();
  await expect(page.locator("#add-item-select")).toBeHidden();
  await page.getByText("添加物品", { exact: true }).click();
  await expect(page.locator("#add-item-select")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("ui-inventory.png"),
    fullPage: true,
  });
  expect(await page.locator('[role="tabpanel"]:visible').count()).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

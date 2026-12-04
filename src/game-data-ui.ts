import { importWorld, importLocations, world } from "./world-data";
import {
  gameItems,
  gameBlueprints,
  importItem,
  importKnowledge,
  unpackGameFile,
} from "./game-data";
import { parseGraph } from "./nrbf";
export const gameDataMarkup = `<section id="resources-panel" role="tabpanel" aria-labelledby="tab-resources" hidden><h2>本地游戏数据</h2><p class="table-note">可选。选择游戏的 data 文件夹，在浏览器本地建立完整物品库和蓝图库。只读取 .item、知识库 .k、地图 .uz/.uzl，不上传，不打包进仓库。</p><label>选择 data 文件夹<input id="game-folder" type="file" webkitdirectory multiple></label><p id="game-data-status" role="status">尚未导入</p><input id="game-data-search" type="search" placeholder="搜索导入的物品" aria-label="搜索游戏物品"><div class="table-scroll"><table><thead><tr><th>物品</th><th>路径</th><th>堆叠上限</th><th>等级</th></tr></thead><tbody id="library-items"></tbody></table></div></section>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function gameDataUI(onChange: () => void) {
  function render() {
    const query = el<HTMLInputElement>("game-data-search").value.toLowerCase();
    const items = [...gameItems.values()]
      .filter((i) => `${i.name} ${i.path}`.toLowerCase().includes(query))
      .slice(0, 250);
    el("library-items").replaceChildren(
      ...items.map((item) => {
        const row = document.createElement("tr");
        for (const text of [item.name, item.path, item.maxStack, item.level]) {
          const td = document.createElement("td");
          td.textContent = String(text);
          row.append(td);
        }
        return row;
      }),
    );
  }
  el("game-data-search").addEventListener("input", render);
  el("game-folder").addEventListener("change", async (event) => {
    const input = event.target as HTMLInputElement,
      files = [...(input.files ?? [])].filter(
        (f) =>
          /\.(?:item|uz|uzl)$/i.test(f.name) ||
          /(?:^|[/\\])knowledge[/\\][^/\\]+\.k$/i.test(f.webkitRelativePath),
      );
    if (files.length > 5000) {
      el("game-data-status").textContent =
        "文件过多，请选择 data/rules/items 或 data/knowledge 文件夹";
      return;
    }
    input.disabled = true;
    let done = 0,
      failures = 0,
      bytes = 0;
    try {
      for (const file of files) {
        bytes += file.size;
        if (bytes > 768 * 1024 * 1024)
          throw new Error("导入数据总量超过 768 MiB，请缩小文件夹范围");
        try {
          const graph = parseGraph(
            await unpackGameFile(new Uint8Array(await file.arrayBuffer())),
          );
          if (/\.item$/i.test(file.name))
            importItem(file.webkitRelativePath || file.name, graph);
          else if (/globalmap\.uz$/i.test(file.name)) importWorld(graph);
          else if (/\.uzl$/i.test(file.name))
            importLocations(graph, file.webkitRelativePath || file.name);
          else if (/\.k$/i.test(file.name))
            importKnowledge(file.name.replace(/\.k$/i, ""), graph);
        } catch {
          failures++;
        }
        done++;
        if (done % 20 === 0) {
          el("game-data-status").textContent = `已处理 ${done}/${files.length}`;
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      el("game-data-status").textContent =
        `已导入 ${gameItems.size} 个物品模板、${gameBlueprints.size} 个蓝图排序键、${world.zones.length} 个地图标记；${failures} 个文件不支持。列表最多显示 250 项，可搜索。`;
      render();
      onChange();
    } catch (e) {
      el("game-data-status").textContent =
        e instanceof Error ? e.message : String(e);
    } finally {
      input.disabled = false;
      input.value = "";
    }
  });
}

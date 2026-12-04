# Underrail 中文存档编辑器

[![构建与部署](https://github.com/Mostlai/underrail-respec-zh/actions/workflows/pages.yml/badge.svg)](https://github.com/Mostlai/underrail-respec-zh/actions/workflows/pages.yml)
[![版本](https://img.shields.io/github/package-json/v/Mostlai/underrail-respec-zh?label=version)](package.json)
[![许可证](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

**[打开编辑器](https://mostlai.github.io/underrail-respec-zh/)**

修改 Underrail 的 `global.dat` 存档。中文界面，等级自动识别，不需要安装软件。文件在浏览器内读取和修改，不上传到服务器。

## 使用

1. 退出游戏，**备份整个存档文件夹**。
2. 打开网页，选择存档里的 `global.dat`。
3. 在对应页面修改数值，查看校验结果和修改记录。
4. 下载 `global-respec.dat`，重命名为 `global.dat`，替换存档副本中的同名文件。
5. 进游戏载入副本，核对结果后再继续玩。

Windows 默认存档位置：

```text
文档\My Games\Underrail\Saves\存档名\global.dat
```

下载的文件要放回原存档的副本，其他文件保持原样。网页中的“下载原文件”只备份 `global.dat`，不能代替完整存档备份。

## 功能

| 页面       | 支持的操作                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------ |
| 属性与技能 | 重分配 7 项属性、24 项技能；可解禁技能总点数与等级上限校验                                       |
| 角色       | 修改名称、等级、经验、未分配点数、生命值和头像 ID；制作自定义头像                                |
| 专长与专精 | 添加、删除、替换专长，同步关联主动能力；修复旧存档缺失的能力；修改或增删专精；可解禁专长前置条件 |
| 背包       | 修改数量、组件品质、耐久和电量；复制、删除、新增物品；批量修复与充电                             |
| 阵营       | 修改已有阵营关系和玩家个人关系；查看无面者判定，调整检查站状态及击杀计数                         |
| 奇物与蓝图 | 修改已有奇物收集计数；学习、遗忘蓝图                                                             |
| 世界记录   | 搜索剧情和任务变量；修改或新增布尔值、整数变量                                                   |
| 谜题       | 音符密码、诱变剂、紧急电话、L/S 控制台；从存档读取已生成的线索                                   |
| 装备与构筑 | 对比装备数值，识别常见构筑，查看武器伤害/AP 排行                                                 |
| 地图与查找 | 查看区域连接示意图，搜索导入地图中的物品和 NPC                                                   |

<details>
<summary>界面预览</summary>

![角色页](docs/images/editor.png)

</details>

## 导入游戏数据（可选）

基础编辑只需要存档。要添加更多物品、学习完整蓝图库或使用地图查找，在“游戏数据”页选择本机游戏的 `data` 文件夹。

- `.item`：物品模板、堆叠上限、品质、耐久和电池容量。
- `knowledge/*.k`：游戏名称及蓝图排序键。
- `maps/world/globalmap.uz`、静态地图 `.uzl`：地图标记、连接和物品位置。

没有导入时，新增物品使用存档中已有的模板，蓝图库使用项目收录的记录。导入的数据留在浏览器内存中，刷新后需要重新选择。

## 已知限制

- 解析依据 Underrail **1.3.1.2** 的参考存档，其他版本可能不兼容。已测试解析、导出和回读，**尚未完成游戏内验证**。
- 解禁专长校验会跳过前置要求，但仍禁止重复、未知 ID 和灵能解锁类特殊专长。同步主动能力不代表已处理全部专长副作用。
- 修改经验不会自动升级。修改名称或等级后，存档列表摘要可能要再次进游戏保存才会更新。
- 奇物计数不会发放物品或经验；阵营和任务变量可能被后续剧情覆盖。
- 地图是连接示意图，不含原版贴图。暂不支持商店随机库存模拟、完整护甲组合搜索和地点文件损坏修复。
- `global.dat` 上限 32 MiB；需要支持 Compression Streams API 的现代浏览器。

## 本地运行

需要 Node.js 22 或更新版本。

```sh
npm ci
npm run dev
```

检查与构建：

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

`dist/` 是静态网站，可独立托管。推送到 `main` 后，GitHub Actions 会运行测试、构建并部署到 Pages；PR 只检查，不部署。自行部署时，将仓库 Pages 的 Source 设为 **GitHub Actions**。

## 来源与许可证

- [MotionCorrect/underrail-respec-editor](https://github.com/MotionCorrect/underrail-respec-editor)：存档解析、洗点规则与公开测试存档，MIT。
- [Chromdioxyde/underrail-save-editor](https://github.com/Chromdioxyde/underrail-save-editor)：专长映射、能力同步、对象读写、阵营规则和谜题解法，GPL-3.0-or-later。
- [Underrail C 版汉化](https://github.com/1899-000/Underrail_Chinese_translation_C)：中文术语参考。

本项目采用 [GPL-3.0-or-later](LICENSE)。各来源的版本、版权与许可说明见 [NOTICE.md](NOTICE.md)，原始许可文件保留在 [licenses/](licenses/)。

非官方社区工具，与 Stygian Software 无关联。Underrail 及其游戏资源归原权利人所有。

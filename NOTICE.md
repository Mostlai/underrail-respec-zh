# 来源说明

## 上游洗点工具

- 项目：<https://github.com/MotionCorrect/underrail-respec-editor>
- 参考提交：`8077cb3910ba6e0370d5ccb742eadcd12db336c2`
- 许可证：MIT，版权声明保存在 `licenses/upstream-editor-MIT.txt`。
- 改编：`save_tool.py` 的属性/技能定位、头部保留与数值加值策略；`web_app.py` 的专长记录定位及变长 ID 替换策略。
- 数据：`feat_ids.json`、`feat_rules.json` 与两份公开参考存档。上游规则来源为 Underrail Wiki；部分专长 ID 为推断值，继承其限制。
- `tests/fixtures/expected.json` 使用上游 Python `Save` 实现独立读取生成，用于验证 TypeScript 移植结果。
- 本项目重新实现为浏览器端 TypeScript，不包含上游运行时游戏补丁、物品编辑或本地 HTTP 服务。

## 中文短名称参考

- 项目：<https://github.com/1899-000/Underrail_Chinese_translation_C>
- 仓库参考提交：`3498189be2d76e87e808de07b333c58db93e1a36`
- Release：`v0.6.1测试版` / `Version-C-Chinese-Patch-0.6.1-Beta.zip`
- 术语核对：`data/localization/Chinese_XC/knowledge/enums.txt`（7 项属性、24 项技能）与 `featnames.txt`（216 项专长短名称）。只保留供界面对照的短名称，不包含汉化的段落描述、对话、程序、字体或完整补丁。
- 原仓库未附独立许可证；不将原汉化补丁宣称为 MIT，不转载完整补丁。汉化内容权利归原作者，补丁下载请访问原仓库。
- 补丁未提供对应项的 4 个名称由本项目暂译，并在界面标出“暂译”：Increased Base Ability、Rearm、Shadow Tricks、Shroomhead。
- 可用 `scripts/extract_terms.py /path/to/Chinese_XC/knowledge` 复现短名称映射。

## 背包与阵营扩展

- `src/nrbf.ts` 按 MS-NRBF 记录结构实现，参考 [python-nrbf](https://github.com/crognlie/python-nrbf) 0.1.2（MIT，Copyright (c) 2025 Colin）的解析流程。许可保留于 `licenses/python-nrbf-MIT.txt`。仅解析数据，不执行 .NET 类型。
- 背包字段参考上游 `inventory_tool.py`，本项目沿根玩家引用定位容器，并记录基础类型字段的真实偏移。
- 阵营结构在两个参考存档上逐项校验：记录数量、重复 ID、名称、19 字节元数据、目标关系、布尔结尾。写入不使用上游的启发式跨记录扫描。
- `tests/fixtures/*-extended.json` 使用独立 Python `nrbf` 对象图生成，`*-factions.json` 使用 Python `struct` 遍历完整阵营块生成。复现脚本为 `scripts/extra_expectations.py`。
- 物品短名称来自上游 `item_weights.json` 的路径映射及 C 版汉化 `itemnames.txt`；不包含描述、图标或游戏定义。部分未匹配名称保留英文。
- 常见阵营名称对照汉化的地图、实体短名称；其余保留原存档名称和 ID。

## 专长槽位识别修正

玩家专长优先沿 `TG:PC → C1:F → F:F:<slot> → FR:FTN` 读取，包含未映射 ID。机会主义者的实际短 ID 为 `o`，同时兼容旧映射 `opportunist`。公开测试使用上游参考存档的合成修改记录，不包含用户提供的存档。

## 游戏

Underrail 为 Stygian Software 的游戏。此工具不包含游戏资产，不是官方产品。

## Chromdioxyde 参考实现（v1.1.0）

- 项目：<https://github.com/Chromdioxyde/underrail-save-editor>
- 参考提交：`b7f0ca94613d3f19e702440e4dd19861c872f8f9`
- Copyright (C) Chromdioxyde，GPL-3.0-or-later。整合后的本项目自 v1.1.0 按 GPL-3.0-or-later 发布，完整许可证见根目录 LICENSE。之前的 MIT 文件保留原版权声明。
- `src/data/feat_catalog.json` 改编自参考项目的 `data/feat_requirements.json` 与 `data/feat_abilities.json`，包含实际专长 ID、能力授予与排序、专精上限和前置条件。未打包游戏描述、图标、字体或可执行文件。
- `src/capabilities.ts`、`src/feat-rules.ts`、角色字段及阵营可选浮点读取按其文档和实现重新表达为浏览器端函数。
- 能力修改采用按字段补丁：更新专长字符串、重定向能力 SortedList 的 keys/values，追加新 CR/数组并更新 \_size/version。不会修改被其他记录共享的字符串。
- 这不是完整游戏模拟；专长可能涉及主动能力之外的其他效果，所有改动仍应在完整存档副本中实测。

`src/graph-writer.ts`、`src/structure.ts` 的值类型写入、对象复制、扁平序列和 SortedList 更新策略参考 Chromdioxyde 的 `nrbf.py` 与 `underrail_save.py`，按 GPL-3.0-or-later 移植。蓝图英文排序键来自公开参考存档，汉化名称来自 C 版汉化短名称文件。

第三阶段的谜题解法、无面者规则与击杀计数阈值移植自参考仓库 `puzzles.py` 和 `factions.py`（GPL-3.0-or-later），已保留源文件说明。导入的本机游戏资源不会写入仓库或网站部署产物。

第四阶段 `item-stats.ts`、`data/builds.json`、`world-data.ts` 的装备数值、流派评分与区域投影参考 `itemstats.py`、`builds.py`、`worldmap.py` / `hints.py`（GPL-3.0-or-later）。地图使用本地导入数据绘制连接示意图，不复制游戏贴图。头像制作使用浏览器 Canvas。

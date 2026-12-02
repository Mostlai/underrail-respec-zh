# Underrail 中文洗点编辑器

**在线使用：<https://mostlai.github.io/underrail-respec-zh/>**

选择存档文件夹内的 `global.dat`，重新分配基础属性、技能点，再下载修改后的文件。所有存档处理都在浏览器内完成，没有存档上传接口、第三方脚本或统计服务。

## 使用方式

1. **退出游戏，备份整个存档文件夹**。默认位置：`文档/My Games/Underrail/Saves/存档名/`。
2. 在网站选择或拖入 `global.dat`，填写角色的真实等级（用于校验，不修改角色等级）。
3. 将属性与技能点重新分配完毕。两类总点数分别保持原值，原有未分配点数不变。
4. 校验通过后下载 `global-respec.dat`。将文件重命名为 `global.dat`，替换**完整存档副本**中的同名文件；保留该存档的其他文件。
5. 在游戏中载入副本，核对属性、技能、专长和剩余点数，再继续游玩。

请勿把一个存档的 `global.dat` 放入另一个存档。网站也可以下载原始文件备份，但单个文件备份不能代替完整存档备份。

## 功能与边界

- 7 项基础属性、24 项技能。中文短名称参照 C 版汉化 v0.6.1，保留英文对照。
- 保持 24 字节文件头和未编辑的解压数据不变。保留属性/技能已加载的加值差额，实际效果以游戏重算为准。
- 检查整数、基础属性范围、真实等级对应的技能上限、已投入点数总额、已识别专长的已映射前置条件。
- 实验性现有专长槽位替换，默认关闭。保护特殊专长和灵能解锁；不增删槽位；不支持修改专精点。
- **专长内部 ID、前置规则继承上游，部分是推断结果。未完成全专长游戏内验证。** 此功能不等同于游戏内完整重建角色，不保证处理专长可能写入其他位置的副作用。建议优先只调整属性、技能。
- 格式依据上游 Underrail **1.3.1.2** 两份公开参考存档。其他版本只在结构完全通过校验时允许编辑；不兼容时拒绝猜测。未在真实游戏客户端验证本项目导出的存档。
- 只接受 `global.dat`，最大 32 MiB，解压最大 96 MiB；不读取整目录、不上传 ZIP、不修改游戏程序。
- 不推断真实等级、不修改等级、不增加总点数，不消耗或新增未分配点数。
- 不复制任何游戏程序、字体、图像或汉化补丁包。

## 开发

Node.js 22+：

```sh
npm ci
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run dev
```

`npm test` 检查上游 Python 对照值、无修改回写、字节保留、合法洗点、专长可变长度替换、校验失败、CRC、解压限制等。浏览器测试覆盖 Chromium、WebKit 和手机尺寸，验证选取文件、编辑、阻止非法导出、下载文件回读及无存档网络传输。

测试存档来自上游公开 fixtures，**不会打包进网站**。`dist/` 为可独立托管的静态产物，不需要 Python/Node 后端；浏览器需要支持 Compression Streams API（现代 Chrome/Edge/Firefox/Safari）。

## GitHub Actions / Pages

`.github/workflows/pages.yml` 在推送 `main`、PR 及手动触发时运行依赖检查、单元测试、TypeScript 检查、生产构建和浏览器测试。只有 `main` 的成功构建会部署 Pages。

仓库 Settings → Pages → Build and deployment 的 Source 必须为 **GitHub Actions**。部署使用临时 `GITHUB_TOKEN` 与 OIDC，只在部署 job 授予 `pages: write` / `id-token: write`，无需存放个人令牌。相对资源路径兼容项目站点子目录。

## 来源与许可

存档解析、写入策略、专长映射/规则及公开测试存档改编自 [MotionCorrect/underrail-respec-editor](https://github.com/MotionCorrect/underrail-respec-editor)，保留 [MIT LICENSE](LICENSE)。详细版本和术语来源见 [NOTICE.md](NOTICE.md)。

本项目是非官方社区工具，与 Stygian Software 和汉化作者没有隶属或背书关系。Underrail 游戏内容归其权利人所有。

# herdr-app-presto

Herdr app 的 `presto` 布局，加上它自有（非 Herdr 官方、非第三方下载）的两个 mod，
放在这里独立维护。仓库只保存"我写的/我 fork 的"东西；第三方 mod 只记录版本依赖，
不 vendored、不改名。

```
layouts/presto.json          窗口结构、面板、pane 外观、选项（pane_gaps 等）
mods/sheet-tabs-panels/      fork 自官方 sheet-tabs：多了 PRs 面板按钮和面板开关
mods/my-toast/              置顶居中的通知列表（布局里登记为 toast，并浮在顶部）
keys.fragment.json           这个布局需要的键位片段（合并进 ~/.config/herdr-app/keys.json）
install.sh                   repo <-> app 双向同步
```

测试基线：herdr-app 0.1.20、macOS。

## 安装

```sh
./install.sh          # repo -> ~/.config/herdr-app（Herdr 会自动热加载 mod）
./install.sh pull     # 在 app 里动过布局后再取回来
herdr-app check ~/.config/herdr-app/mods/sheet-tabs-panels
herdr-app check ~/.config/herdr-app/mods/my-toast
```

`HERDR_APP_HOME` 可指向另一个 Herdr 数据目录。`keys.fragment.json` 不自动合并：
键位很可能和现有 bindings 冲突，请手动并进 `keys.json` 并确认覆盖是否可接受。

`gpui-kit.d.ts` / `jsconfig.json` 由 Herdr 自己写，已 gitignore。

## 依赖

`presto.json` 直接引用（缺一个就缺一块面板）：

| mod | 类型 | 版本 | 说明 |
|---|---|---|---|
| `workspace-chrome` | Herdr 官方 | 随 app | 侧栏顶部品牌行 |
| `better-sidebar` | 第三方 | 3.10.0 | 侧栏 spaces/agents 列表 + 页脚 |
| `better-files` | 第三方 | 1.7.0 | 右栏 Files |
| `better-changes` | 第三方 | 2.7.0 | 右栏 Changes |
| `branch-pr` | 第三方 | 2.6.0 | 右栏 PRs（同时也是 `sheet-tabs-panels` 图标来源，已复制进本仓库） |
| `sheet-pane` | Herdr 官方 | 随 app | pane 头部 |
| `sheet-tabs-panels` | **本仓库** | fork of `sheet-tabs` 0.1.20 | 标签栏 + 面板按钮 |
| `my-toast` | **本仓库** | — | 通知 |

间接依赖：`better-config` 0.4.0（better-* 的设置弹窗）、`better-search` 0.1.0
（搜索弹窗）、`menu` / `new-menu` / `machine-add` / `picker`（官方，被
better-sidebar 和键位调用）。

装了但本布局不依赖：`redline`、`file-editor`、`editor-links`、`branch-issue`。
`keys.fragment.json` 里的 `cmd-shift-f` / `mod:file-editor` 段落对应前两个。

## 会不会被覆盖 / 要不要改名

结论：**第三方 mod 不要改名；自有两个 mod 现在也不用改。**

Herdr 只覆盖一种文件：官方随 app 发布的同名文件。它会把被动过的官方 mod 改名成
`<name>-edited` 后退回官方版本，布局会因此指向官方那份。个人 mod 和第三方 mod
从来不被 Herdr 自动更新或覆盖。

- `sheet-tabs-panels`、`my-toast` 与官方 24 个 mod（`pane`、`menu`、`toast`、
  `sheet-tabs`、`machine-add`、`new-menu` …）都不同名，没有覆盖风险。
  哪天官方真出了同名 mod，Herdr 会把它变成 `sheet-tabs-panels-edited` 并换回官方版，
  那时再改名为 `presto-tabs` 之类即可。为这个假设性冲突提前改名只有成本：
  要改 `presto.json` 里的引用、mod 内部 `mods/<name>/...` 资源路径，
  已经存在 `shared.json` 里的 `sidebar.width`/`workspace.panels` 也要迁移。
- 第三方 mod 改名代价更大：它们的 `data/<name>/` 本地存储、`shared.json` 里的
  `<name>.*` 键、以及互相引用的 `openOverlay({mod: "better-changes"})` 都绑在名字上，
  改名等于 fork——失去上游更新，还丢掉已存的设置和状态。
- 想让第三方 mod 有自己的改动：用 `herdr-app do mod.clone '{"name":"better-files","as":"my-files"}'`，
  clone 出来就是新名字，也不会再被"重新拷一份新版本"覆盖。直接改原文件夹是被覆盖的唯一真实路径。

## 维护须知

- `sheet-tabs-panels` 是官方 `sheet-tabs` 的冻结 fork（基线 0.1.20）。官方升级不会流进来；
  看差异：`diff -u ~/.config/herdr-app/mods/sheet-tabs/main.js mods/sheet-tabs-panels/main.js`
  （目前只差：PRs 面板按钮、面板开关按钮、宽度计算、图标路径）。
- 面板宽度、当前显示哪个面板、侧栏宽度这些"点击状态"存在
  `~/.config/herdr-app/layouts/.state/presto.json`，不在本仓库，也不该手改；
  换机器会回到布局文件里的默认值。
- `settings.json` 里 `layouts.presto.pane_gaps` 是布局选项的选中值，属于个人设置，也不在仓库。
- 想公开发布（herdr.dev/layouts）：再加 `RECIPE.md` 和 `preview.png`，仓库打 topic `herdr-layout`。

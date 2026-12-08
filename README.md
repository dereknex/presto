# herdr-app-presto

Herdr app 的 `presto` 布局，加上这个布局里"我们自己的"三个 mod，独立维护。
第三方 mod 只记录版本依赖，不改名；唯一例外是 `presto-changes`——它已经被改得面目全非，
所以作为 fork 搬进仓库并改名，避免下次升级上游时被整份覆盖。

```
layouts/presto.json          窗口结构、面板、pane 外观、选项（pane_gaps 等）
mods/presto-changes/         fork of Better Changes 2.7.0（Changes 面板 + diff 页）
mods/sheet-tabs-panels/      fork of 官方 sheet-tabs 0.1.20：多了 PRs 按钮和面板开关
mods/my-toast/               置顶居中的通知列表（布局里登记为 toast，并浮在顶部）
patches/                     对第三方 mod 的最小改动，由 install.sh 自动打
keys.fragment.json           这个布局需要的键位片段（手动并进 keys.json）
install.sh                   push / pull / verify
```

测试基线：herdr-app 0.1.20、macOS。

## 安装

```sh
./install.sh              # repo -> ~/.config/herdr-app（布局、自有 mod、打 patches）
./install.sh pull         # 在 app 里改过布局后取回（默认只取布局）
./install.sh pull presto-changes   # 取回某个自有 mod
./install.sh verify       # herdr-app check 三个自有 mod + 检查 patches 是否还在
```

`HERDR_APP_HOME` 可指向另一个 Herdr 数据目录。`keys.fragment.json` 不自动合并：
键位很容易和现有 bindings 冲突，请手动并进 `keys.json` 并确认覆盖可以接受。

`gpui-kit.d.ts` / `jsconfig.json` 由 Herdr 自己写，已 gitignore。

## 依赖

`presto.json` 直接引用（缺一个就缺一块面板）：

| mod | 类型 | 版本 | 说明 |
|---|---|---|---|
| `workspace-chrome` | Herdr 官方 | 随 app | 侧栏顶部品牌行 |
| `sheet-pane` | Herdr 官方 | 随 app | pane 头部 |
| `better-sidebar` | 第三方 | 3.10.0 | 侧栏 spaces/agents 列表 + 页脚 |
| `better-files` | 第三方 | 1.7.0 | 右栏 Files（被 patches 改过） |
| `branch-pr` | 第三方 | 2.6.0 | 右栏 PRs（被 patches 改过） |
| `presto-changes` | **本仓库** fork | Better Changes 2.7.0 | 右栏 Changes + diff 页 |
| `sheet-tabs-panels` | **本仓库** fork | sheet-tabs 0.1.20 | 标签栏 + 面板按钮 |
| `my-toast` | **本仓库** | — | 通知 |

间接依赖：`better-config` 0.4.0（better-* 的设置弹窗）、`better-search` 0.1.0（搜索弹窗）、
`menu` / `new-menu` / `machine-add` / `picker`（官方，被 better-sidebar 和键位调用）。

装了但本布局不依赖：`redline`、`file-editor`、`editor-links`、`branch-issue`。
`keys.fragment.json` 里的 `cmd-shift-f` / `mod:file-editor` 段落对应前两个。

## patches/ 是什么

`better-files` 和 `branch-pr` 用「mod 名字」和 `shared("better-changes.*")` 直接找 Changes：

- `better-files/actions/outside.js` 与 `branch-pr/main.js` 读
  `${appHome()}/mods/better-changes/mod.json` 判断 Changes 是否装着；
- 两处 `p.mod === "better-changes"` 找已打开的 diff 页，另两处 `mod: "better-changes"` 用
  `tab.new` 新开一页。

`presto-changes` 改名后这些就不再成立。`patches/0001-*.patch` 把它们改成"先找
`presto-changes`、再退回 `better-changes`"，并把找到的名字放进原有的 shared 值里
（`better-files.has-changes` 由布尔变成 mod 名，`branch-pr` 的 `this.changesMod` 同理）。
`install.sh` push 时自动打，`install.sh verify` 会告诉你补丁还在不在。

补丁没有退出计划以外的东西：上游 `better-files` / `branch-pr` 一升级就会丢，丢了只是少两个
"在 Changes 里打开"的入口（代码里本来就有 absence 降级），不会报错。重打：`./install.sh`。

`shared("better-changes.*")` 的 key 名**故意保留**旧名：换名会让这些 key 对不上，
也会让上面两个补丁失效；key 只是字符串，不影响所有权。

## 覆盖与命名：为什么只改了一个

Herdr 自己只覆盖「和官方同名、且被改动过」的文件（改成 `<name>-edited` 退回官方版）。
个人 / 第三方 mod 不会被 Herdr 自动更新或覆盖。真正的危险是**手动重拷上游版本**：一个
新下载的 `better-changes` 会原样落进同名文件夹，把改动整份冲掉。

按"我们到底改过什么"来分（检查方式：文件夹 mtime vs 内部文件 mtime）：

- `better-changes`：装完之后 14:54–15:53 之间被改过——唯一一个改过的第三方 mod，而且改动
  会持续累积。→ 进仓库 + 改名 `presto-changes`，从此上游版本只能落在别的文件夹。
  顺带把 `data/better-changes/` 挪成 `data/presto-changes/`，本地 UI 状态跟着走。
- `better-files` / `better-sidebar` / `better-search` / `better-config` / `branch-pr` /
  `branch-issue` / `redline` / `file-editor` / `editor-links`：**零改动**（文件 mtime 与安装时间
  一致）。→ 不改名。改名要连带改它们互相引用的 mod 名、`data/<name>/`、`shared("<name>.*")`，
  等于全部 fork 一遍，收益为零。
- 两个自有 mod 本来就不同名，没有覆盖风险。

改名代价的实测：这次改 `presto-changes` 触发了 8 处 `mods/<name>/` 资源路径、5 处自我识别
（`p.mod === …`、`loadSettings(...)`、`panelCommands(...)`）和 2 个第三方 mod 的 5 处引用，
就是上面 `patches/` 的由来。

什么时候才需要再改名：Herdr 官方若发布了同名 mod（`presto-changes` / `my-toast` /
`sheet-tabs-panels`），启动时它们会变成 `<name>-edited` 并退回官方版——那时改名即可。

## 维护须知

- `presto-changes` 的上游基线是 Better Changes 2.7.0。合并上游更新：
  解到别处 → `diff -ru ~/.config/herdr-app/mods/presto-changes <新版本>` → 手动挑。
  **不要**把上游直接拷进 `mods/presto-changes/`。
- `sheet-tabs-panels` 是官方 `sheet-tabs` 0.1.20 的冻结 fork。看差异：
  `diff -u ~/.config/herdr-app/mods/sheet-tabs/main.js mods/sheet-tabs-panels/main.js`
  （目前只差 PRs 面板按钮、面板开关按钮、宽度计算、图标路径）。
- 面板宽度、当前显示哪个面板、侧栏宽度这些"点击状态"存在
  `~/.config/herdr-app/layouts/.state/presto.json`，不在本仓库，也不该手改。
- `settings.json` 的 `layouts.presto.pane_gaps` 是布局选项的选中值，属于个人设置，不在仓库。
- 想公开发布（herdr.dev/layouts）：再加 `RECIPE.md` 和 `preview.png`，仓库打 topic `herdr-layout`。

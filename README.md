# herdr-app-presto

Herdr app 的 `presto` 布局，加上这个布局里"我们自己的"四个 mod，独立维护。
第三方 mod 只记录版本依赖，不改名。`presto-changes` 和 `presto-pr` 是 fork 并改名搬进来的：
前者被改得面目全非，后者换掉了自带的编译 helper（改用 `gh` CLI），两者都不能再跟上游同名。

```
layouts/presto.json          窗口结构、面板、pane 外观、选项（pane_gaps 等）
mods/presto-changes/         fork of Better Changes 2.7.0（Changes 面板 + diff 页）
mods/presto-pr/              fork of Branch PR 2.6.0（右栏 PRs；GitHub 全走 gh，不再用 bin/herdr-pr）
mods/presto-tabs/            fork of 官方 sheet-tabs 0.1.20：多了 PRs 按钮和面板开关
mods/presto-toast/           置顶居中的通知列表（布局里登记为 toast，并浮在顶部）
patches/                     对第三方 mod 的最小改动，由 install.sh 自动打
keys.fragment.json           这个布局需要的键位片段（手动并进 keys.json）
install.sh                   push / pull / verify
```

测试基线：herdr-app 0.1.20、macOS。

## 安装

```sh
./install.sh              # repo -> ~/.config/herdr-app（布局、自有 mod、打 patches）
./install.sh pull         # 在 app 里改过布局后取回（默认只取布局）
./install.sh pull presto-pr        # 取回某个自有 mod
./install.sh verify       # herdr-app check 四个自有 mod + 检查 patches 是否还在
```

打补丁用 `git apply --check` 判断是否已打过：macOS 自带的 BSD `patch` 即使跳过也返回 0，
用它判断会把没打上的补丁当成已打上。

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
| `presto-changes` | **本仓库** fork | Better Changes 2.7.0 | 右栏 Changes + diff 页 |
| `presto-pr` | **本仓库** fork | Branch PR 2.6.0 | 右栏 PRs（GitHub 走 `gh`） |
| `presto-tabs` | **本仓库** fork | sheet-tabs 0.1.20 | 标签栏 + 面板按钮 |
| `presto-toast` | **本仓库** | — | 通知 |

间接依赖：`better-config` 0.4.0（better-* 的设置弹窗）、
`menu` / `new-menu` / `machine-add` / `picker`（官方，被 better-sidebar 和键位调用）。
`better-search`（搜索弹窗）已移除：只有 `cmd-alt-p` 一个入口，没有别的 mod 依赖它。

装了但本布局不依赖：`redline`、`file-editor`、`editor-links`、`branch-issue`。
`keys.fragment.json` 里的 `cmd-shift-f` / `mod:file-editor` 段落对应前两个。

## patches/ 是什么

`better-files` 和 `branch-pr` 用「mod 名字」和 `shared("better-changes.*")` 直接找 Changes：

- `better-files/actions/outside.js` 与 `presto-pr/main.js` 读
  `${appHome()}/mods/better-changes/mod.json` 判断 Changes 是否装着；
- 两处 `p.mod === "better-changes"` 找已打开的 diff 页，另两处 `mod: "better-changes"` 用
  `tab.new` 新开一页。

`presto-changes` 改名后这些就不再成立。`patches/0001-*.patch` 把它们改成"先找
`presto-changes`、再退回 `better-changes`"，并把找到的名字放进原有的 shared 值里
（`better-files.has-changes` 由布尔变成 mod 名，`presto-pr` 的 `this.changesMod` 同理）。
`install.sh` push 时自动打，`install.sh verify` 会告诉你补丁还在不在。

补丁没有退出计划以外的东西：上游 `better-files` 一升级就会丢，丢了只是少两个
"在 Changes 里打开"的入口（代码里本来就有 absence 降级），不会报错。重打：`./install.sh`。

`shared("better-changes.*")` 的 key 名**故意保留**旧名：换名会让这些 key 对不上，
也会让上面两个补丁失效；key 只是字符串，不影响所有权。

## presto-pr 是什么

`presto-pr` 是 `branch-pr` 2.6.0 的 fork，做两件事：

1. **给 Branch 页加「Open a pull request」**：没有 open PR 时显示。标题和正文可以由 agent
   代写（与 `presto-changes` 同一份 4 个 writer，表单里「Write with」可切换，选中的存在
   `presto-pr.writer`；没选过就退回 Changes 的 `writer`，再退回 Claude Haiku），确认后
   `git push --set-upstream` + `gh pr create`。issue 从分支名（`482-…`、`feat/#77-…`）和
   commit 正文（`#482`）里找号，一次 GraphQL 批量确认是不是 open issue（PR 号会被排除），
   交给 writer 判断哪些真的被完成，最后在正文下补 `Closes #482`。
2. **把编译好的 `bin/herdr-pr` 换成 `gh`**。上游用一个 4.4MB 的 Go 二进制代理所有 GitHub
   读写（`branch-pr/helper`，我们既不能改也不能编）。fork 里 `github/api.js` 用 `gh` 的
   GraphQL / REST 实现了同样的动作（`list` / `branch` / `detail` / `files` / `jobs` /
   `logs` / `change-state` / `reviewer` / `comment` / `reply` / `resolve` / `reopen`），
   **返回的 JSON 形状与上游逐字段一致**（用上游二进制跑同样的请求，逐字段比对过 shape），
   所以 `views/` 与 `github/model.js` 一行未改。副作用：远程 space 不再需要本地 git 路径，
   `gh` 在本机跑，认证只有 `gh auth` 一处。

保留下来的旧名字（**故意**）：`branch.<name>.herdr-pr` 这个 git config key（`better-sidebar`
和 `branch-issue` 都读它）、`shared("branch-pr.open")`（别的 mod 往里发请求）、
`mod.json` 的 `cloned_from`。

合并上游：解一份新的 `branch-pr` 到别处 → `diff -ru` 本地这份（路径里的 `presto-pr` 先
换回 `branch-pr` 再比）→ 手动挑。**不要**把上游直接拷进 `mods/presto-pr/`。
`github/api.js` 是纯增量文件，上游不会动它；需要跟着上游改的是 `main.js`、`views/`、
`github/model.js` 这些还在共用的部分。

退出计划：上游若自己改用 `gh` 并自带「create PR」，删掉本目录、把 layout 的
`presto-pr` 换回 `branch-pr`、`install.sh` 的 `OWNED` 去掉它即可；owner 是本仓库。

## 覆盖与命名：为什么只改了一个

Herdr 自己只覆盖「和官方同名、且被改动过」的文件（改成 `<name>-edited` 退回官方版）。
个人 / 第三方 mod 不会被 Herdr 自动更新或覆盖。真正的危险是**手动重拷上游版本**：一个
新下载的 `better-changes` 会原样落进同名文件夹，把改动整份冲掉。

按"我们到底改过什么"来分（检查方式：文件夹 mtime vs 内部文件 mtime）：

- `better-changes`：装完之后 14:54–15:53 之间被改过——唯一一个改过的第三方 mod，而且改动
  会持续累积。→ 进仓库 + 改名 `presto-changes`，从此上游版本只能落在别的文件夹。
  顺带把 `data/better-changes/` 挪成 `data/presto-changes/`，本地 UI 状态跟着走。
- `better-files` / `better-sidebar` / `better-config` / `branch-issue` / `redline` /
  `file-editor` / `editor-links`：**零改动**（文件 mtime 与安装时间一致）。→ 不改名。改名要连带改它们互相引用的 mod 名、`data/<name>/`、`shared("<name>.*")`，
  等于全部 fork 一遍，收益为零。
- 两个自有 mod 本来就不同名，没有覆盖风险。

改名代价的实测：这次改 `presto-changes` 触发了 8 处 `mods/<name>/` 资源路径、5 处自我识别
（`p.mod === …`、`loadSettings(...)`、`panelCommands(...)`）和 2 个第三方 mod 的 5 处引用，
就是上面 `patches/` 的由来。

什么时候才需要再改名：Herdr 官方若发布了同名 mod（`presto-changes` / `presto-pr` /
`presto-tabs` / `presto-toast`），启动时它们会变成 `<name>-edited` 并退回官方版——那时改名即可。

## 维护须知

- **writer 的实测耗时**（本机 2026-12，任务＝写一条提交信息，`time` 全进程）：
  `claude -p haiku` 5.5–8.2s；`pi` + `longshine/glm-5.3-flash` 2.8–6.8s；
  `pi` + `nextty/minimax-code/MiniMax-M3.1-Flash` 8.4–15.1s（provider 自报
  `durationMs: 8704` 只为 3 个输出 token，`reasoning: 0`——慢在那一跳的固定开销，
  不是模型在思考）。所以更快的选择是 GLM 5.3 Flash；writer 表里目前仍按使用者的
  选择用 MiniMax M3.1 Flash，那一档的耗时就是这么来的。
  `pi` 自身启动到 session ready 约 1.0–1.7s（装了一堆 extension），
  `--no-extensions -e <provider>` 可降到 0.8s，但会连带禁掉 model 所在的 provider
  extension，不划算。
- 发给 writer 的 diff 上限是 20,000 字符（`DIFF_MOST`）：60,000 字符时 prompt 里
  多出来的部分实测多花 1.5–4s，而一条提交信息/pr 正文用不到。
- `gh` 每次进程约 1.0–1.4s（auth + 网络），所以 issue 状态是一次 GraphQL 批量查，
  不是每个号一次 `gh issue view`；另外 `gh issue view --json isPullRequest` 是**非法字段**，
  整条命令会直接失败（踩过），批量查询里 PR 号自然解析为 null，不需要这个字段。

- `presto-changes` 的上游基线是 Better Changes 2.7.0。合并上游更新：
  解到别处 → `diff -ru ~/.config/herdr-app/mods/presto-changes <新版本>` → 手动挑。
  **不要**把上游直接拷进 `mods/presto-changes/`。
- `presto-pr` 的上游基线是 Branch PR 2.6.0；`github/api.js` 是我们的，其余共用。
- `presto-tabs` 是官方 `sheet-tabs` 0.1.20 的冻结 fork。看差异：
  `diff -u ~/.config/herdr-app/mods/sheet-tabs/main.js mods/presto-tabs/main.js`
  （目前只差 PRs 面板按钮、面板开关按钮、宽度计算、图标路径）。
- 面板宽度、当前显示哪个面板、侧栏宽度这些"点击状态"存在
  `~/.config/herdr-app/layouts/.state/presto.json`，不在本仓库，也不该手改。
- `settings.json` 的 `layouts.presto.pane_gaps` 是布局选项的选中值，属于个人设置，不在仓库。
- 想公开发布（herdr.dev/layouts）：再加 `RECIPE.md` 和 `preview.png`，仓库打 topic `herdr-layout`。

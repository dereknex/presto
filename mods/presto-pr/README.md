# Presto PR

`presto-pr` 是 [Branch PR](https://github.com/munza/herdr-mods/tree/main/branch-pr) 2.6.0 的 fork，本仓库维护：右栏的 PR 面板，GitHub 的读写全部走 `gh`。
上游用一个 4.4MB 的 Go 二进制（`bin/herdr-pr`）代理所有 GitHub 请求，我们既改不动也编不了，所以换成了 `gh`。

## 做什么

- **Branch 页**：当前分支上的 PR，以及它离合并还差什么（checks、review、未解决的会话）。
- **Repo 页**：整个仓库的 PR，可按 All / Created / Involved 和 open / draft / merged / closed 过滤，一页 `list.page_size` 条。
- **一个 PR**：Overview / Comments / Checks / Files 四个子页；Agents、Reviewers、Worktrees 分区列出相关的人和 checkout；失败的命令可把输出交给 agent 修。
- **动作**：合并、关闭、重开、review（approve / request changes / comment）、评论与回复、解决会话、指定 reviewer、创建 worktree。
- **开 PR**（本 fork 新增）：分支还没有 open PR 时，列表下方出现 `Open a pull request from <branch>`；标题和正文可以手写，也可以让本机 agent 按分支的 commit 和改动代写。
- **issue 关联**（本 fork 新增）：从分支名（`482-…`、`feat/#77-…`）和 commit 正文（`#482`）里找号，一次 GraphQL 批量确认是不是 open issue（PR 号会被排除），由 writer 判断哪些真的被完成，然后在正文下补 `Closes #482`。

## 相对上游的改动

| 位置 | 改动 |
| --- | --- |
| `github/api.js` | 新增：`gh` 的 GraphQL / REST 实现 `list`、`branch`、`detail`、`files`、`jobs`、`logs`、`change-state`、`reviewer`、`comment`、`reply`、`resolve`、`reopen`，返回的 JSON 形状与上游二进制逐字段一致 |
| `github/gh.js` | 新增：调 `gh` 的小封装（超时、错误信息） |
| `github/issues.js` | 新增：从分支与 commit 里取 issue 号，批量查 open 状态，补 `Closes #…` |
| `github/write.js` / `answer.js` | 新增：PR 标题与正文的 writer，答案按 JSON 解析 |
| `actions/create.js` / `views/create.js` | 新增：开 PR 的表单、`git push --set-upstream`、`gh pr create` |
| `main.js` / `github/reads.js` / `github/model.js` 等 | 改调 `github/api.js`；`mod` 名改 `presto-pr`；`write.*` 设置 |
| `icons/` | 新增 `plus`、`claude`、`codex`、`pi` |
| 全部 | 资源路径改 `presto-pr`；`branch.<name>.herdr-pr` 与 `shared("branch-pr.open")` **保持旧名**（`better-sidebar` 和 `branch-issue` 还读它们） |

`views/`、`github/model.js` 里解析 GitHub 答案的部分与上游共用，上游改动时要跟着改；
`github/api.js` 是纯增量文件，上游不会动它。

## 设置

改 `~/.config/herdr-app/mods/presto-pr/mod.json` 的 `settings`（只写要改的），或用 Better Config；保存即生效。

| Key | Default | 作用 |
| --- | --- | --- |
| `refresh.every` | `60s` | 可见面板多久重读一次 GitHub。 |
| `refresh.search_debounce` | `450ms` | 搜索时打字停多久之后才发请求。 |
| `list.page_size` | `25` | 列表一次加载多少条（1–100）。 |
| `list.default.tab` | `all` | Repo 页第一次打开时显示哪一类：`all` / `mine` / `involved`；有保存过的视图之后按视图来。 |
| `list.default.state` | `open` | Repo 页第一次打开时的状态过滤：`open` / `draft` / `merged` / `closed` / `all`。 |
| `worktrees.root` | `~/.herdr/worktrees` | New worktree 的兜底目录，Herdr 的 `settings.json` 没设 `worktrees.directory` 时用。 |
| `worktrees.open_with` | `terminal` | 新 worktree 用什么打开：`terminal`，或已安装 agent 的 key（如 `claude`）。 |
| `logs.keep_last` | `60KB` | 失败命令保留多少输出用于展示。 |
| `tools.github` | `gh` | `gh` 命令或其完整路径。 |
| `write.writers` | 四个内置 writer | 表单里 Write with 列出的 program，按写下的顺序；每项是 `claude:haiku` 这类 id，或任意 `<tool>:<model>`。留空用内置四个。 |
| `write.writer` | `claude:haiku` | 默认选中的 writer；不在列表里时落到第一项。表单里点过的选择仍然优先。 |

## 依赖

- `gh`，已 `gh auth login`。认证只有这一处：本机能跑 `gh` 就够，远程 space 不需要本地 git 路径。
- `git`，在被操作的 checkout 所在的机器上（开着 PR 时要 push 分支）。

## 维护

上游基线是 Branch PR 2.6.0。合并上游更新：

```sh
# 解一份新的 branch-pr 到别处
diff -ru <新版本>/mods/branch-pr ~/.config/herdr-app/mods/presto-pr
```

手动挑改动，拿到 `views/`、`main.js`、`github/model.js` 这些共用部分的改动即可。
**不要**把上游直接拷进 `mods/presto-pr/`。

退出计划：上游若自己改用 `gh` 并自带「create PR」，删掉本目录、把布局里的 `presto-pr` 换回 `branch-pr`、`install.sh` 的 `OWNED` 去掉它。owner 是本仓库。

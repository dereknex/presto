# Presto Changes

`presto-changes` 是 [Better Changes](https://github.com/munza/herdr-mods/tree/main/better-changes) 2.7.0 的 fork，本仓库维护：
右栏的 Changes / Commits 面板，加上居中的 diff 页，以及分支菜单和"让 agent 写提交信息"。

因为它改得太多，不能再跟上游同名：上游同名目录会被 Herdr 判成"改动过的官方 mod"而退回官方版。
详细的改名代价见仓库根 README 的「覆盖与命名」。

## 做什么

- **Changes**：Conflicts / Staged / Unstaged / Committed（未推送）四组文件，可折叠；`+` / `−` 暂存或取消暂存单个文件，`Stage all` / `Unstage all` 处理整库。
  Unstaged 的每个文件（及 `Discard all`）可以先丢弃改动：已跟踪文件从 index 恢复，未跟踪文件被删除；点一下先出确认条，再点确认才执行，冲突不会被丢弃。
- **冲突解决**：Conflicts 行上的 ✓ 把当前文件标为已解决；冲突的 diff 页顶部有 `Use yours` / `Use incoming` / `Mark resolved`，选择删除的那一侧会把文件删掉并暂存。
- **Commits**：历史按当前分支与其远端分支分组，打开某个提交看说明和改动文件。
- **diff 页**：每个 space 复用一个居中的 tab，按文件命名；Inline 或 Side by side；悬停标题行的 **Full file** 显示整个文件并标出改动。语法高亮由 `syntax.js` 提供。
- **提交框**：Commit / Amend 两种模式，`Enter` 只换行，只有按钮会提交；失败时保留写好的信息。不推送。
- **分支菜单**（本 fork 新增）：提交框上方的分支按钮打开 Sync、Pull、Push 和本地分支列表；Sync 先 Pull 再 Push（Pull 失败或冲突就停下），后面显示待 pull / 待 push 的提交数；分支按提交时间排序，一页 6 个，两头各有 `更早…` / `更多…` 行翻页。
- **写提交信息**（本 fork 新增）：提交框右侧的按钮让本机的编程 agent 程序按已暂存改动和本仓库既有提交风格写一条信息；写的过程中你敲下的内容不会被覆盖。

## 相对上游的改动

| 位置 | 改动 |
| --- | --- |
| `git/write.js` | 新增：提交信息 writer（`claude -p` / `pi -p` / `codex exec`），带 prompt、去掉代码围栏、按 72 列折行 |
| `git/reads.js` | 新增 `readBranches`：本地分支名，最近提交的在前 |
| `git/model.js` | 冲突保留原始 `conflictXY`；新增 `discardCommands` / `conflictCommands`（纯函数，带测试） |
| `git/repository.js` | 调 `generate()` 写信息；分支加载与切换；Sync、Discard、冲突解决；`mod` 名改 `presto-changes` |
| `views/branches.js` | 新增：分支菜单的分页计算（`branchPage`），菜单有限高而不是滚动 |
| `views/sidebar.js` | 新增分支菜单（含 Sync）、丢弃确认条与按钮、写信息按钮与 writer 菜单；面板自带 `maxHeight` |
| `views/diff.js` | 新增冲突操作条；冲突解决后自动跟到 staged diff |
| `views/ui.js` | 菜单支持 `maxHeight`，过长时可滚动 |
| `main.js` / `mod.schema.json` | `write.writers` / `write.writer` 设置 |
| `icons/` | 新增 `branch`、`pull`、`push`、`sync`、`discard`、`claude`、`codex`、`pi` |
| 全部 | 资源路径、`mod` 名改 `presto-changes`；`shared("better-changes.*")` 的 key **保持旧名**（换名会让 `better-files` 和 `presto-pr` 的补丁对不上） |

## 设置

改 `~/.config/herdr-app/mods/presto-changes/mod.json` 的 `settings`（只写要改的），或用 Better Config 的弹窗；保存即生效。
`mod.schema.json` 描述每一项，编辑器按 `$schema` 提示。未知键和类型不对的值会被报告并忽略。

| Key | Default | 作用 |
| --- | --- | --- |
| `refresh.status` | `10s` | 多久读一次 Git（毫秒、秒、分、时都行）。 |
| `limits.files` | `1000` | 文件列表最多显示多少项。 |
| `limits.diff_lines` | `1500` | diff 最多显示多少行，Full file 也算在内。 |
| `limits.line_length` | `4000` | diff 里超过这个长度的行被截断。 |
| `limits.commits_per_page` | `50` | 提交列表一页多少条。 |
| `default.view` | `tree` | 文件列表的初始形态：`tree` 或 `flat`，在 ⋮ 菜单里选过之后按选择的来。 |
| `default.diff` | `inline` | diff 的初始形态：`inline` 或 `split`。 |
| `panel.toggle` | `false` | 面板键在面板已打开时把它关掉，而不是什么都不做。 |
| `write.writers` | 四个内置 writer | 菜单里列出的 writer，按写下的顺序；每项是 `claude:haiku` 这类 id，或任意 `<tool>:<model>`（如 `claude:opus`）。留空用内置四个。 |
| `write.writer` | `claude:haiku` | 默认选中的 writer。不在 `write.writers` 里（或写错）时落到列表第一项。菜单里点过的选择仍然优先。 |

内置 writer 与各自耗时（本机实测，写一条提交信息全进程）：`claude:haiku` 5.5–8.2s、`pi:minimax-m3.1-flash` 8.4–15.1s、`claude:sonnet`、`codex:gpt-6-luna`。
`pi` 从启动到 session ready 就要 1.0–1.7s（装了一堆 extension），这是它慢的部分原因。

## 维护

上游基线是 Better Changes 2.7.0。合并上游更新：

```sh
# 解一份新的 better-changes 到别处
diff -ru <新版本>/mods/better-changes ~/.config/herdr-app/mods/presto-changes
```

手动挑改动。**不要**把上游直接拷进 `mods/presto-changes/`：那会整份冲掉本 fork 的改动。
`shared("better-changes.*")` 与 `this.changesMod` 里的名字是故意保留的，别顺手改。

发给 writer 的 diff 上限 20,000 字符（`git/write.js` 的 `DIFF_MOST`）：更大的 prompt 只是多花几秒，一条提交信息用不到。

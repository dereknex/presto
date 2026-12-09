# herdr-app-presto

这个仓库是一个 Herdr 布局（`presto`）加上它自己的四个 mod。README 面向人，这份面向改它的人或 agent。

结构、安装、依赖、布局、设置的说明在 [README.md](README.md)；每个 mod 的细节在 `mods/<name>/README.md`。

## 改之前的规矩

- **一个 mod 自己的文件夹之外**：不要 `import` 别的 mod 的代码。mod 之间只通过 `shared()` key 和 `mod.open` 说话，key 名是契约。
- **改过的名字不要改回去**：`presto-changes` / `presto-pr` 里的 `shared("better-changes.*")`、`shared("branch-pr.open")`、
  `branch.<name>.herdr-pr`、`mod.json` 的 `cloned_from` 都是**故意**保留的旧名，`patches/` 和 `better-sidebar` 依赖它们。
- **不要手改 app 里的状态**：`layouts/.state/presto.json`、`settings.json`、`shared.json` 是运行时状态。
  布局需要在 app 里调，调完 `./install.sh pull` 取回来。
- **不要直接拷上游版本进来**：`presto-changes` / `presto-pr` / `presto-tabs` 都带自己的改动，
  覆盖会把它们冲掉。上游升级按各 mod README 的 diff 流程手动挑。

## 会被复制成多份的文件

| 文件 | 在哪里 | 规矩 |
| --- | --- | --- |
| `settings.js` | `presto-changes`、`presto-pr` | 逐字节相同，改一处就改另一处（`tests/settings.test.cjs` 会查） |
| `file-icons.js` | `presto-changes`、`presto-pr` | 来自上游 Better Icons 的同一份逻辑，可与上游一起更新 |
| `WRITERS` 表 | `presto-changes/git/write.js`、`presto-pr/github/write.js` | 两个 mod 用同一组 writer（`tests/writers.test.cjs` 会查） |

## 设置要改三处

1. `mods/<mod>/mod.schema.json`：title、description、type、default；
2. `mods/<mod>/main.js` 的 `DEFAULT_SETTINGS`：代码实际用的默认值；
3. `mods/<mod>/README.md` 的设置表：人读的那一份。

`tests/schema.test.cjs` 会检查这三处是否一致，也会检查 `mod.json` 通过自己的 schema。
设置值本身在 `settings.js` 里合并（未知键与错类型只报告不致命），新增设置不需要改 `settings.js`。

## 加一个 mod

1. `mods/<name>/`：`main.js`、`mod.json`（`$schema` 指自己、`place`、`title`）、`mod.schema.json`、`README.md`，要设置就再放一份 `settings.js`。
2. 布局要在 `layouts/presto.json` 里引用它，键位要的话写进 `keys.fragment.json`（不自动合并）。
3. `install.sh` 的 `OWNED` 加上名字，它才会被 push / 取回 / `verify`。
4. `README.md` 的依赖表加一行，链到它的 README。
5. `node --test tests/*.test.cjs`；`./install.sh`；`./install.sh verify`。

## 运行与测试

```sh
./install.sh                 # 同步到 ~/.config/herdr-app，Herdr 自己重载 mod
./install.sh verify          # herdr-app check 四个自有 mod，加补丁状态
node --test tests/*.test.cjs # 纯 node，无依赖
```

`herdr-app check <mod 文件夹>` 会真加载一遍并报告问题，是发现语法错、图标路径错最快的办法。

## 提交信息

`feat(presto-pr): …`、`fix(presto-changes): …`、`docs: …` 这种 `<type>(<mod>): <做了什么>`，
跨 mod 的改动可以不要括号里的 mod。类型用 `feat` / `fix` / `refactor` / `test` / `docs` / `chore`。

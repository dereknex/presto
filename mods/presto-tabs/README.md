# Presto tabs

`presto-tabs` 是 Herdr 官方 `sheet-tabs` 0.1.20 的冻结 fork，本仓库维护：窗口顶部的标签栏，加面板按钮。
官方版跟着 Herdr 升级，我们这份不跟：`mod.json` 的 `cloned_from` 记着基线版本。

## 做什么

- **标签栏**：每个 tab 一条，宽度按内容算、超出换行；未命名的 tab 跟着 agent 的实时标题走（去掉状态字形），人起的名字不动。
- **面板按钮**：Files、Changes、PRs 三个图标，点了切换右栏相应的面板并把右栏显示出来；当前显示哪个按 space 记住。
- **面板开关**：右侧按钮收起 / 展开整个右栏（`layout.toggle:panel`）。
- **滚轮**：在标签栏上滚动（或触控板横扫）切换上一个 / 下一个 tab；一格一个，长划每次 60px，最多每 100ms 一次。
- **侧栏按钮**：按布局选项 `sidebar_button`（`rail` 折叠成窄条 / `hide` 收起），宽度记在 shared 里，切回来还是原来的宽度。

## 相对官方 sheet-tabs 0.1.20 的改动

| 位置 | 改动 |
| --- | --- |
| `main.js` | 加 PRs 面板按钮；加右栏开关按钮；面板宽度计算把 PRs 算进去（`panelWidths` / `iconWidths`）；横向滚动用 `Scrollbar` 而不是官方那套溢出菜单 |
| `main.js` | 去掉官方的溢出菜单（`props().hidden` 弹窗、`PathBuilder` 背景、`measure` / `hidden` 那批测量代码） |
| `sidebar.js` | 抽出侧栏折叠 / 展开 / 记宽度的逻辑 |
| 图标 | `icons/pull-request.svg` 与 `foot-left.svg` / `foot-right.svg` 自备，路径改 `mods/presto-tabs/` |

它没有设置项。改面板宽度上限这类东西在布局 `presto.json` 里（`panel` 节点的 `size` / `min` / `max`）。

## 维护

```sh
diff -u ~/.config/herdr-app/mods/sheet-tabs/main.js mods/presto-tabs/main.js
```

官方升级时看这份差异再手动挑。**不要**把官方新版本拷进 `mods/presto-tabs/`。
布局里用到的 shared key 是 `workspace.panels`（哪些面板按钮显示）与 `["sidebar.width", "<layout>"]`。

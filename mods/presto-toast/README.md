# Presto toast

置顶居中的通知列表。Herdr 的通知默认落在右下角；这个 mod 把同一条通知改成浮在窗口顶部中间。

## 怎么做到的

布局同时用到它的两份：

- `presto.json` 的 `"toast": "presto-toast"`：Herdr 弹通知时开的是一份 overlay 副本。这份不画东西，只把 `{ id, title, body, level, icon, action, expires }` 塞进 shared 的 `notices`，然后自己关掉。
- `presto.json` 的 `floating` 里 `{ edge: "top", align: "center" }`：常驻的那份画列表。

列表最多 4 条，过期时间默认 8 秒（`props().timeout` 可覆盖），每秒清一次过期的；点一条会执行它的 `action` 并移除它。
左边是一个按等级着色的圆点（`error`/`warning`/`success`/`info`），通知自带 `icon` 时用图标；正文只显示第一行。

它没有设置项，也不调用 Herdr 的 toast 命令之外的任何东西；文案与等级都来自发起通知的 mod。

## 维护

这份是本仓库自己写的，没有上游。改外观只动 `main.js`；改位置/宽度在布局的 `floating` 节点上（`edge` / `align`）和 `main.js` 的 `w(380)`。

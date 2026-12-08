// Notifications at the top centre. The layout points "toast" at this mod: that
// overlay copy files the notification into shared state and closes itself
// before it can be drawn at the bottom right. A floating copy of the same mod
// (edge "top", align "center") draws the list.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, shared, setShared, theme } from "herdr";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };
const KEY = "notices";
const list = () => shared(KEY) ?? [];

export default class MyToast extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.overlay) {
      const n = {
        id: p.overlay,
        title: p.title ?? "",
        body: p.body ?? "",
        level: p.level ?? "info",
        icon: p.icon ?? null,
        action: p.action ?? null,
        expires: Date.now() + (typeof p.timeout === "number" ? p.timeout : 8000),
      };
      setShared(KEY, [...list().filter((o) => o.id !== n.id), n].slice(-4));
      closeOverlay(p.overlay);
      return;
    }
    cx.timer.every(1000, () => {
      const all = list();
      const live = all.filter((n) => n.expires > Date.now());
      if (live.length !== all.length) setShared(KEY, live);
    });
  }

  dismiss(id) {
    setShared(KEY, list().filter((n) => n.id !== id));
  }

  render() {
    const p = props() ?? {};
    if (p.overlay) return div().size(1);
    const t = theme();
    const items = list().filter((n) => n.expires > Date.now()).slice(-4);
    if (!items.length) return div();
    return v_flex().gap(8).w(380).children(
      items.map((n) =>
        h_flex()
          .id(`notice-${n.id}`)
          .w_full()
          .gap(10)
          .px(14)
          .py(10)
          .items_center()
          .bg(t.popover)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click(() => {
            if (n.action?.name) run(n.action.name, n.action.args ?? {});
            this.dismiss(n.id);
          })
          .child(n.icon ? image(n.icon).w(16).h(16).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOT[n.level] ?? "accent"]))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(div().truncate().font_semibold().text_size(12).text_color(t.foreground).child(n.title))
              .when(Boolean(n.body), (el) =>
                el.child(div().truncate().text_size(11).text_color(t.muted).child(n.body.split("\n", 1)[0]))),
          ),
      ),
    );
  }
}

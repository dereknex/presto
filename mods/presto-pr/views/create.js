// What the branch's list shows under its PRs when there is no open one: a way in
// ("Open a pull request"), then the form it opens.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme } from "herdr";
import { TEXT, Button, IconButton, TextBox, TextButton, TextField } from "./ui.js";
import { WRITERS } from "../github/write.js";

export const createViewMethods = {
  createPRBlock() {
    const form = this.prForm;
    // A form belongs to the space it was opened in.
    if (form && form.spaceKey === this.spaceKey) return this.createPRFormView(form);
    if (!this.canCreatePR()) return null;
    return h_flex()
      .id("pr-create-open")
      .flex_none()
      .px(8)
      .py(4)
      .child(
        TextButton({
          id: "pr-create-button",
          icon: "plus",
          label: `Open a pull request from ${this.branch}`,
          onClick: (cx) => this.showCreatePR(cx),
        }),
      );
  },

  createPRFormView(form) {
    const t = theme();
    const who = this.prWriter();
    const close = (cx) => {
      this.prForm = null;
      cx.notify();
    };
    const box = v_flex()
      .id("pr-create-form")
      .flex_none()
      .mx(8)
      .my(4)
      .p(10)
      .gap(8)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .child(
        div()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .child(form.base ? `${form.branch} → ${form.base}` : form.branch),
      )
      .child(TextField({ id: "pr-create-title", state: form.title, height: 30 }))
      .child(TextBox({ id: "pr-create-body", state: form.body, label: "Description", height: 120 }))
      .child(
        div()
          .text_size(TEXT.caption)
          .text_color(form.error ? t.ansi1 : t.dim)
          .whitespace_normal()
          .child(form.error ?? form.note ?? ""),
      )
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .justify_end()
          .flex_wrap()
          .child(
            this.chooser({
              id: "pr-create-writer",
              prefix: "Write with",
              label: who.label,
              accessibilityLabel: "The program that writes the title and body",
              anchor: "top_right",
              width: 220,
              choices: WRITERS.map((w) => ({ id: w.id, label: w.label })),
              value: who.id,
              onChoose: (id, cx) => this.setWriter(id, cx),
            }),
          )
          .child(
            IconButton({
              id: "pr-create-write",
              icon: who.tool,
              label: `Write the title and body · ${who.label}`,
              spinning: Boolean(form.writing),
              disabled: form.reading || form.busy || form.writing || !form.count,
              onClick: (cx) => this.writeDraft(cx),
            }),
          )
          .child(
            Button({
              id: "pr-create-cancel",
              label: "Cancel",
              disabled: form.busy,
              onClick: close,
            }),
          )
          .child(
            Button({
              id: "pr-create-submit",
              label: form.busy ? "Opening…" : "Open pull request",
              primary: true,
              disabled: form.busy || form.reading || !form.count || !form.title.value().trim(),
              onClick: (cx) => this.createPR(cx),
            }),
          ),
      );
    return box;
  },
};

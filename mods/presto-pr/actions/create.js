// Opening a pull request for the branch this space is on, when it has none: the
// title and body can be written by a coding agent, then GitHub is asked to open it.
// A form of its own, like the worktree form: it lives under the branch's list.
import { exec } from "herdr";
import { InputState, TextareaState } from "gpui-base";
import { generate, writer, writers } from "../github/write.js";
import { gh } from "../github/gh.js";
import { issueNumbers, openIssues, withCloses } from "../github/issues.js";

const TIMEOUT = 180000;
const PUSH_TIMEOUT = 120000;
// No external diff drivers, no textconv filters, no colour.
const FLAGS = ["--no-ext-diff", "--no-textconv", "--no-color"];

export const createMethods = {
  // A PR that is open already, so this branch has nothing left to open.
  branchPRsOpen() {
    return this.branchPRs.filter((p) => p.state === "OPEN");
  },

  // Which program writes the title and body: this panel's last choice, else
  // mod.json's settings.write.writer, else the first of the list it offers.
  prWriter() {
    return writer(
      this.writerId ?? localStorage.getItem("presto-pr.writer") ?? this.settings?.write?.writer,
      this.settings?.write?.writers,
    );
  },

  // The programs the form offers, in the order settings.write.writers names them.
  prWriterChoices() {
    return writers(this.settings?.write?.writers);
  },

  setWriter(id, cx) {
    this.writerId = id;
    localStorage.setItem("presto-pr.writer", id);
    cx.notify();
  },

  canCreatePR() {
    return (
      Boolean(this.branchLoaded && this.branch && this.repo && this.sp?.folder) &&
      !this.branchPRsOpen().length
    );
  },

  // The remote this branch pushes to, the branch there it is based on, and how many
  // commits are ahead of it. Read from the space's own checkout.
  async branchFacts(form) {
    const options = { cwd: form.sp.folder, on: form.sp.machine };
    const git = async (args) => {
      const r = await exec("git", args, options);
      if (r.code !== 0) return "";
      return r.stdout.trim();
    };
    const tracked = await git(["config", "--get", `branch.${form.branch}.remote`]);
    const remote = tracked && tracked !== "." ? tracked : "origin";
    const exists = async (ref) => (await git(["rev-parse", "--verify", "--quiet", ref])) !== "";
    // `origin/HEAD` says which branch the clone's default is, when the clone has one.
    let head = await git(["symbolic-ref", "--quiet", "--short", `refs/remotes/${remote}/HEAD`]);
    if (!head || !(await exists(head))) {
      head = "";
      for (const name of ["main", "master"])
        if (await exists(`${remote}/${name}`)) {
          head = `${remote}/${name}`;
          break;
        }
    }
    // `origin/feature/x` is a branch called `feature/x`. With no default branch on the
    // remote there is nothing to compare against, so every commit counts and GitHub
    // says so if `main` is not the base.
    const base = head ? head.split("/").slice(1).join("/") : "main";
    const count = Number(await git(["rev-list", "--count", head ? `${head}..HEAD` : "HEAD"])) || 0;
    return { remote, head: head || base, base, count };
  },

  showCreatePR(cx) {
    if (this.prForm?.spaceKey === this.spaceKey) {
      this.prForm = null;
      cx.notify();
      return;
    }
    const sp = this.sp;
    if (!sp?.folder || !this.branch) return;
    const form = {
      spaceKey: this.spaceKey,
      repo: this.repo,
      branch: this.branch,
      sp: { ...sp },
      title: InputState.new({ placeholder: "Title" }),
      body: TextareaState.new({ placeholder: "What this changes, and why", rows: 8 }),
      base: "",
      count: 0,
      reading: true,
      writing: false,
      busy: false,
      note: null,
      error: null,
    };
    this.prForm = form;
    form.title.on("change", (_e, cx) => cx.notify());
    form.body.on("change", (_e, cx) => cx.notify());
    form.title.focus();
    cx.spawn(async (cx) => {
      try {
        const facts = await this.branchFacts(form);
        if (this.prForm !== form) return;
        form.remote = facts.remote;
        form.head = facts.head;
        form.base = facts.base;
        // The base branch has nothing to open against itself.
        form.count = form.branch === facts.base ? 0 : facts.count;
        if (form.branch === facts.base)
          form.note = `${form.branch} is the base branch: check out a feature branch first.`;
        else if (!facts.count)
          form.note = `No commits ahead of ${facts.base}: there is nothing to open.`;
      } catch (error) {
        if (this.prForm === form) form.error = error.message;
      } finally {
        if (this.prForm === form) {
          form.reading = false;
          cx.notify();
        }
      }
    });
    cx.notify();
  },

  // The writer describes the branch; a title or body typed while it thinks is kept.
  writeDraft(cx) {
    const form = this.prForm;
    if (!form || form.busy || form.writing || form.reading || !form.count) return;
    const { sp } = form;
    const typed = { title: form.title.value(), body: form.body.value() };
    const who = this.prWriter();
    form.writing = true;
    form.note = `Writing the title and body with ${who.label}…`;
    cx.notify();
    cx.spawn(async (cx) => {
      const read = async (args) => {
        const r = await exec("git", args, { cwd: sp.folder, on: sp.machine });
        if (r.code !== 0) throw Error(r.stderr.trim() || r.stdout.trim() || "git failed");
        return r.stdout.trim();
      };
      try {
        const [commits, stat, diff] = await Promise.all([
          read(["log", `${form.head}..HEAD`, "--no-merges", "--format=%s%n%b%x1e"]),
          read(["diff", ...FLAGS, "--stat=100", `${form.head}...HEAD`]),
          read(["diff", ...FLAGS, `${form.head}...HEAD`]),
        ]);
        const told = commits.split("\x1e").map((c) => c.trim()).filter(Boolean).join("\n\n---\n\n");
        // The issues this branch names, and which of them are open. A change that only
        // touches an issue shouldn't close it, so the writer picks, GitHub is asked
        // what the numbers are, and only open ones are offered.
        const numbers = issueNumbers({ branch: form.branch, commits: told });
        const issues = numbers.length ? await openIssues(form.repo, numbers) : [];
        const written = await generate(
          { base: form.base, branch: form.branch, commits: told, stat, diff, issues },
          who,
        );
        if (this.prForm !== form) return;
        form.note = null;
        if (form.title.value() === typed.title && form.body.value() === typed.body) {
          const closes = (written.closes ?? []).filter((n) => issues.some((i) => i.number === n));
          form.title.set_value(written.title);
          form.body.set_value(withCloses(written.body, closes));
        }
      } catch (error) {
        if (this.prForm === form) form.note = `Cannot write it: ${error.message}`;
      } finally {
        if (this.prForm === form) form.writing = false;
        cx.notify();
      }
    });
  },

  // The branch has to be on the remote before GitHub can open it, so it is pushed
  // first, unless it already tracks a branch of that remote.
  createPR(cx) {
    const form = this.prForm;
    if (!form || form.busy || form.reading || this.mutating) return;
    const title = form.title.value().trim();
    if (!title) {
      form.error = "A pull request needs a title.";
      cx.notify();
      return;
    }
    const body = form.body.value().trim();
    const key = this.spaceKey;
    const options = { cwd: form.sp.folder, on: form.sp.machine, timeout: PUSH_TIMEOUT };
    const git = async (args) => {
      const r = await exec("git", args, options);
      if (r.code !== 0)
        throw Error(r.stderr.trim() || r.stdout.trim() || "git failed");
      return r.stdout.trim();
    };
    form.busy = true;
    form.error = null;
    form.note = null;
    // A minute's refresh mustn't reload the list under the form while it opens.
    this.mutating = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const upstream = await exec(
          "git",
          ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
          options,
        );
        const tracked = upstream.code === 0 ? upstream.stdout.trim() : "";
        if (!tracked.startsWith(`${form.remote}/`))
          await git(["push", "--set-upstream", form.remote, form.branch]);
        const created = await gh(
          ["pr", "create", "--repo", form.repo, "--head", form.branch,
            "--base", form.base, "--title", title, "--body", body],
          // In the checkout, so gh can tell a fork's PR from one in the same repository.
          { cwd: form.sp.machine ? undefined : form.sp.folder, timeout: TIMEOUT },
        );
        if (created.code !== 0)
          throw Error(created.stderr.trim() || created.stdout.trim() || "gh pr create failed");
        const url = /https:\/\/\S+/.exec(created.stdout)?.[0] ?? "";
        if (key !== this.spaceKey) return;
        this.prForm = null;
        this.notice = url ? `Opened ${url}` : "Pull request opened.";
      } catch (error) {
        if (this.prForm === form) {
          form.error = error.message;
          form.busy = false;
        }
      } finally {
        this.mutating = false;
        cx.notify();
        // The branch's list finds it, and opens it when it is the only one.
        if (!this.prForm) this.loadBranchPRs(cx);
      }
    });
  },
};

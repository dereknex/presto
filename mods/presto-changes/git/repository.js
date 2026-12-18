// The mod's Git state: following the repository, changing the index, history,
// commit and amend. The reads themselves are in git-reads.js.
import { spaces, panes, focused, exec, watchFolder, shared, setShared, checking, notify } from "herdr";
import {
  readStatus,
  readBranchAndRepo,
  readBranches,
  readCommitted,
  readRemoteHead,
  readBehind,
  readLog,
  readCommitFiles,
} from "./reads.js";
import { generate } from "./write.js";
import { discardCommands, conflictCommands } from "./model.js";

// Reads must not take optional index locks or start fsmonitor helpers.
const READ_ONLY = [
  "--no-optional-locks",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "diff.autoRefreshIndex=false",
];
const BULK_PATHS = 200; // Per command, to stay under the system's argument limit.

// The active terminal's folder, or the repository saved for our own diff tab,
// since a mod pane has no terminal folder.
function activeLocation() {
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs?.find((t) => t.active)?.id;
  const candidates = panes().filter((p) => p.tab === tab && p.cwd);
  if (!candidates.length && panes().some((p) => p.tab === tab && p.mod === "presto-changes")) {
    const source = (shared("better-changes.diff-tabs") ?? {})[space?.id]?.source;
    if (source) return source;
  }
  return {
    cwd:
      candidates.find((p) => p.focused)?.cwd ??
      candidates[0]?.cwd ??
      focused()?.cwd ??
      space?.folder,
    on: space?.machine ?? null,
  };
}

export const gitMethods = {
  // ── Repository ────────────────────────────────────────────────────────────

  location() {
    if (this.mode === "diff")
      return (
        (shared("better-changes.diff-tabs") ?? {})[this.diffSpace]?.source ??
        this.source ??
        activeLocation()
      );
    return this.source ?? activeLocation();
  },

  // Both folder and machine: the same path on two machines is two repositories.
  contextKey() {
    return JSON.stringify(this.location());
  },

  git(args, root = this.root, on = this.on) {
    return exec("git", [...READ_ONLY, ...args], { cwd: root, on });
  },

  // A slow read may finish after the person moved to another repository.
  isCurrent(context) {
    return context === this.contextKey();
  },

  refresh(cx) {
    if (checking() || this.loading || this.busy) return;
    const { cwd, on } = this.location();
    const context = this.contextKey();
    if (context !== this.context) this.startNewContext(context);
    if (!cwd) return;

    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.readRepository(cwd, on, context, cx);
      } catch (error) {
        if (this.isCurrent(context)) this.error = error.message;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  },

  // Forget everything about the last repository, including diffs still loading.
  startNewContext(context) {
    this.branches = [];
    this.branchesLoading = false;
    this.branchesError = null;
    this.branchMenuOpen = false;
    this.branchesToken++;
    this.context = context;
    this.root = null;
    this.files = [];
    this.committed = null;
    this.path = null;
    this.rows = [];
    this.closed = new Set();
    this.diffToken++;
    this.selection = null;
    this.confirmDiscard = null;
    this.error = null;
    this.note = null;
    this.stopWatching();
    this.resetCommits();
    if (this.input) {
      this.message = "";
      this.input.set_value("");
      this.commitMode = "commit";
      this.commitMenuOpen = false;
      this.amendToken++;
      this.amendLoading = false;
      this.amendHead = null;
    }
  },

  async readRepository(cwd, on, context, cx) {
    const top = await this.git(["rev-parse", "--show-toplevel"], cwd, on);
    if (!this.isCurrent(context)) return;
    if (top.code !== 0) {
      this.root = null;
      this.files = [];
      this.error = "Not a Git repository";
      return;
    }

    const root = top.stdout.trim();
    const git = (args) => this.git(args, root, on);
    const status = await readStatus(git);
    if (!this.isCurrent(context)) return;
    this.storeStatus(root, on, status);
    this.watch(root, cx);

    if (this.mode === "sidebar") {
      await this.readSidebarState(git, context, cx);
    } else {
      this.syncSelection(cx);
      if (this.path && !this.diffLoading) this.loadDiff(cx);
    }
  },

  storeStatus(root, on, { files, hasHead }) {
    this.root = root;
    this.on = on;
    this.hasHead = hasHead;
    this.total = files.length;
    this.allFiles = files;
    this.files = files.slice(0, this.settings.limits.files);
    this.stagedCount = files.filter((f) => f.staged).length;
    this.conflictPaths = files.filter((f) => f.conflict).map((f) => f.path);
    this.conflicts = this.conflictPaths.length > 0;
    this.error = null;
  },

  async readSidebarState(git, context, cx) {
    const committed = await readCommitted(git, this.committed, this.settings.limits.files);
    const { branch, repo } = await readBranchAndRepo(git);
    if (!this.isCurrent(context)) return;
    this.committed = committed;
    this.branch = branch;
    this.repo = repo;
    if (this.tab === "commit") this.loadCommits(cx);
  },

  // Remote repositories rely on the poll: watchFolder is local only.
  watch(root, cx) {
    if (checking() || this.on || this.watchState?.root === root) return;
    const state = { root, request: watchFolder(root) };
    this.watchState = state;
    this.watched = root;
    cx.spawn(async (cx) => {
      try {
        while (this.watchState === state) {
          await state.request;
          if (this.watchState !== state) return;
          this.refresh(cx);
          if (this.watchState !== state) return;
          state.request = watchFolder(root);
        }
      } catch {
        if (this.watchState === state) this.stopWatching();
      }
    });
  },

  stopWatching() {
    const state = this.watchState;
    this.watchState = null;
    this.watched = null;
    state?.request?.cancel?.();
  },

  // ── Branches ──────────────────────────────────────────────────────────────

  // Read when the menu opens: a repository can have hundreds of branches.
  loadBranches(cx) {
    if (!this.root || this.branchesLoading || this.busy) return;
    if (this.contextKey() !== this.context) return;
    const { root, on, context } = this;
    const token = ++this.branchesToken;
    this.branchesLoading = true;
    this.branchesError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const names = await readBranches((args) => this.git(args, root, on));
        if (token !== this.branchesToken || !this.isCurrent(context)) return;
        this.branches = names;
      } catch (error) {
        if (token === this.branchesToken) this.branchesError = error.message;
      } finally {
        if (token === this.branchesToken) {
          this.branchesLoading = false;
          cx.notify();
        }
      }
    });
  },

  // Git refuses rather than lose local changes, so a failure only sets `note`.
  switchBranch(name, cx) {
    if (!this.root || this.busy || this.contextKey() !== this.context) return;
    const { root, on, context } = this;
    this.branchMenuOpen = false;
    this.busy = true;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const result = await this.git(["switch", name], root, on);
        if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
        this.reload = Date.now();
        setShared("better-changes.reload", { root, on: on ?? null, at: this.reload });
      } catch (error) {
        if (this.isCurrent(context)) this.note = `Cannot switch to ${name}: ${error.message}`;
      } finally {
        this.busy = false;
        this.refresh(cx);
        cx.notify();
      }
    });
  },

  // ── Pull and push ─────────────────────────────────────────────────────────

  // Git's own pull and push, with the person's config; sync runs pull then push and
  // stops before pushing when pull fails. A success is a toast, a failure stays in
  // `note` where it can be read.
  transfer(action, cx) {
    if (!this.root || this.busy || this.contextKey() !== this.context) return;
    const { root, on, context } = this;
    const steps = action === "sync" ? ["pull", "push"] : [action];
    const label = action === "sync" ? "Sync" : action === "pull" ? "Pull" : "Push";
    this.branchMenuOpen = false;
    this.busy = true;
    this.operation = action;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        let said = "";
        for (const step of steps) {
          const result = await this.git([step], root, on);
          if (result.code !== 0)
            throw Error(`${step}: ${(result.stderr || result.stdout).trim()}`);
          said = result.stdout.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? said;
        }
        notify({ title: `${label}ed`, body: said, level: "success" });
        this.reload = Date.now();
        setShared("better-changes.reload", { root, on: on ?? null, at: this.reload });
      } catch (error) {
        if (this.isCurrent(context)) {
          // The note holds the whole message; the toast is seen from either tab.
          const title = `${label} failed`;
          this.note = `${title}: ${error.message}`;
          notify({ title, body: error.message, level: "error" });
        }
      } finally {
        this.busy = false;
        this.operation = null;
        this.refresh(cx);
        cx.notify();
      }
    });
  },

  // ── Stage and unstage ─────────────────────────────────────────────────────

  // Never touches working files. Before the first commit there is no HEAD to
  // reset to. Literal pathspecs keep names such as [a].txt from being patterns.
  // With no path, it acts on the whole repository, including files past the list
  // limit, but never on a conflict: staging one would mark it resolved with its
  // markers still in, and unstaging would throw away Git's record of the conflict.
  indexArgs(action, path) {
    const literal = ["--literal-pathspecs"];
    if (action === "stage") return [...literal, "add", "--", path];
    if (this.hasHead) return [...literal, "reset", "-q", "HEAD", "--", path];
    return [...literal, "rm", "--cached", "-r", "-f", "--", path];
  },

  // The commands for Stage all or Unstage all. Git's exclude pathspecs don't stop
  // `add -A` from resolving a conflict, so during a merge they name each file.
  bulkIndexCommands(action) {
    const stage = action === "stage";
    if (!this.conflicts) {
      if (stage) return [["add", "-A"]];
      if (this.hasHead) return [["--literal-pathspecs", "reset", "-q", "HEAD", "--", "."]];
      return [["--literal-pathspecs", "rm", "--cached", "-r", "-f", "--", "."]];
    }
    const wanted = this.allFiles.filter((f) => !f.conflict && (stage ? f.unstaged : f.staged));
    const commands = [];
    for (let i = 0; i < wanted.length; i += BULK_PATHS) {
      const paths = wanted.slice(i, i + BULK_PATHS).map((f) => f.path);
      commands.push(
        stage
          ? ["--literal-pathspecs", "add", "--", ...paths]
          : ["--literal-pathspecs", "reset", "-q", "HEAD", "--", ...paths],
      );
    }
    return commands;
  },

  // Runs Git commands in order, then reloads every copy. A failure stays in `note`.
  runGitCommands(commands, failure, cx, after) {
    if (!this.root || this.busy || this.contextKey() !== this.context || !commands.length)
      return;
    const { root, on, context } = this;
    this.busy = true;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        for (const args of commands) {
          const result = await this.git(args, root, on);
          if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
        }
        this.reload = Date.now();
        setShared("better-changes.reload", { root, on: on ?? null, at: this.reload });
        if (after && this.isCurrent(context)) after();
      } catch (error) {
        if (this.isCurrent(context)) this.note = `${failure}: ${error.message}`;
      } finally {
        this.busy = false;
        this.refresh(cx);
        cx.notify();
      }
    });
  },

  indexAction(action, path, cx) {
    if (!this.root || this.busy || this.contextKey() !== this.context) return;
    const commands = path ? [this.indexArgs(action, path)] : this.bulkIndexCommands(action);
    this.runGitCommands(
      commands,
      `${action === "stage" ? "Stage" : "Unstage"} failed`,
      cx,
    );
  },

  // ── Discard and conflicts ─────────────────────────────────────────────────

  // Discarding loses work, so the first click only asks; `discard` does it.
  askDiscard(path, cx) {
    if (!this.root || this.busy || this.contextKey() !== this.context) return;
    this.confirmDiscard = { path: path ?? null };
    cx.notify();
  },

  cancelDiscard(cx) {
    this.confirmDiscard = null;
    cx.notify();
  },

  discard(cx) {
    const ask = this.confirmDiscard;
    if (!ask || !this.root || this.busy || this.contextKey() !== this.context) return;
    const commands = discardCommands(this.allFiles ?? [], ask.path, BULK_PATHS);
    this.confirmDiscard = null;
    if (!commands.length) {
      cx.notify();
      return;
    }
    this.runGitCommands(commands, "Discard failed", cx);
  },

  resolveConflict(path, choice, cx) {
    if (!this.root || this.busy || this.contextKey() !== this.context) return;
    const file = this.allFiles?.find((f) => f.path === path && f.conflict);
    if (!file) return;
    const commands = conflictCommands(file, choice);
    this.runGitCommands(commands, "Resolve failed", cx, () => {
      // The file is staged now, so the open diff and sidebar follow it there.
      const selection = shared("better-changes.selection");
      if (selection?.context === this.context && selection.path === path && selection.scope === "conflict")
        setShared("better-changes.selection", { ...selection, scope: "staged", at: Date.now() });
    });
  },

  // ── History ───────────────────────────────────────────────────────────────

  resetCommits() {
    this.commits = [];
    this.remoteHead = null;
    this.behind = 0;
    this.commitsDone = false;
    this.commitsLoading = false;
    this.commitsError = null;
    this.selectedCommit = null;
    this.commitFiles = [];
    this.commitFilesLoading = false;
    this.commitFilesError = null;
    this.commitsToken = (this.commitsToken ?? 0) + 1;
    this.commitToken = (this.commitToken ?? 0) + 1;
  },

  // `more` appends the next page; otherwise this reloads the pages already shown.
  loadCommits(cx, more = false) {
    if (this.commitsLoading || !this.root) return;
    if (!this.hasHead) {
      this.commitsDone = true;
      return;
    }
    const context = this.context;
    const token = ++this.commitsToken;
    const isStale = () => token !== this.commitsToken || !this.isCurrent(context);
    const pageSize = this.settings.limits.commits_per_page;
    const count = more ? pageSize : Math.max(pageSize, this.commits.length);
    const skip = more ? this.commits.length : 0;
    const git = (args) => this.git(args);

    this.commitsLoading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const page = await readLog(git, count, skip);
        if (isStale()) return;
        if (!more) {
          const behind = await readBehind(git, this.committed);
          const remoteHead = await readRemoteHead(git, this.committed);
          if (isStale()) return;
          this.behind = behind;
          this.remoteHead = remoteHead;
        }
        this.commits = more ? [...this.commits, ...page] : page;
        this.commitsDone = page.length < count;
        this.commitsError = null;
      } catch (error) {
        if (token === this.commitsToken) this.commitsError = error.message;
      } finally {
        if (token === this.commitsToken) {
          this.commitsLoading = false;
          cx.notify();
        }
      }
    });
  },

  // ── Commit and amend ──────────────────────────────────────────────────────

  setCommitMode(mode, cx) {
    if (
      !this.input ||
      !this.root ||
      this.busy ||
      this.contextKey() !== this.context ||
      (mode === "amend" && !this.hasHead)
    )
      return;
    // Leaving Amend takes back the message it loaded, unless it was edited.
    if (mode === "commit" && this.amendLoaded && this.message === this.amendLoaded) {
      this.message = "";
      this.input.set_value("");
    }
    this.amendLoaded = null;
    this.commitMode = mode;
    this.commitMenuOpen = false;
    this.note = null;
    this.amendHead = null;
    const token = ++this.amendToken;
    this.amendLoading = mode === "amend";
    cx.notify();
    if (mode !== "amend") return;
    const { context, root, on } = this;
    const revision = this.messageRevision;
    cx.spawn(async (cx) => {
      try {
        const result = await this.git(["log", "-1", "--format=%H%x00%B"], root, on);
        if (token !== this.amendToken || !this.isCurrent(context)) return;
        if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
        const separator = result.stdout.indexOf("\0");
        const head = result.stdout.slice(0, separator);
        if (separator < 0 || !/^[0-9a-f]{40,64}$/i.test(head))
          throw Error("Cannot read the latest commit.");
        this.amendHead = head;
        // Never replace a draft, or one edited while this read was running.
        if (!this.message.trim() && this.messageRevision === revision) {
          this.message = result.stdout.slice(separator + 1).trimEnd();
          this.input.set_value(this.message);
          this.amendLoaded = this.message;
        }
      } catch (error) {
        if (token === this.amendToken && this.isCurrent(context))
          this.note = `Cannot prepare amend: ${error.message}`;
      } finally {
        if (token === this.amendToken) {
          this.amendLoading = false;
          cx.notify();
        }
      }
    });
  },

  // A commit message from the configured writer, describing what is staged. A draft typed
  // while the program was thinking is never replaced.
  writeMessage(cx) {
    if (!this.input || !this.root || this.busy || this.writing) return;
    if (this.contextKey() !== this.context) return;
    if (!this.stagedCount) {
      this.note = "Stage the changes first: the message is written from the index.";
      cx.notify();
      return;
    }
    const { root, on, context } = this;
    const revision = this.messageRevision;
    const draft = this.message;
    this.writing = true;
    this.note = `Writing the message with ${this.messageWriter().label}…`;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const message = await generate({
          git: (args) => this.git(args, root, on),
          branch: this.branch,
          writerId: this.writerId ?? this.settings.write?.writer,
          writerIds: this.settings.write?.writers,
        });
        if (this.isCurrent(context)) {
          this.note = null;
          if (this.messageRevision === revision && this.message === draft) {
            this.message = message;
            this.input.set_value(message);
          }
        }
      } catch (error) {
        if (this.isCurrent(context)) this.note = `Cannot write a message: ${error.message}`;
      } finally {
        // Also after a reload: a spinner left on would never stop.
        this.writing = false;
        cx.notify();
      }
    });
  },

  canCommit() {
    if (
      !this.input ||
      !this.message.trim() ||
      !this.root ||
      this.busy ||
      this.loading ||
      this.conflicts ||
      this.contextKey() !== this.context
    )
      return false;
    // A message-only amend is valid; a new commit needs something staged.
    return Boolean(
      this.commitMode === "amend"
        ? this.hasHead && this.amendHead && !this.amendLoading
        : this.stagedCount,
    );
  },

  // Both use the index as it is, never `-a`. A failure keeps the draft, and a
  // success keeps anything typed while it ran.
  commit(cx) {
    if (!this.canCommit()) return;
    const { root, on, context } = this;
    const draft = this.message;
    const amend = this.commitMode === "amend";
    const expected = this.amendHead;
    this.busy = true;
    this.operation = amend ? "amend" : "commit";
    this.commitMenuOpen = false;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (amend) {
          // Another tool may have moved HEAD since Amend was chosen.
          const head = await this.git(["rev-parse", "--verify", "HEAD"], root, on);
          if (head.code !== 0 || head.stdout.trim() !== expected)
            throw Error("The latest commit changed. Choose Amend again before retrying.");
        }
        const result = await this.git(
          ["commit", ...(amend ? ["--amend"] : []), "-m", draft.trim()],
          root,
          on,
        );
        if (result.code !== 0) throw Error((result.stderr || result.stdout).trim());
        this.reload = Date.now();
        setShared("better-changes.reload", { root, on: on ?? null, at: this.reload });
        if (this.isCurrent(context)) {
          if (this.message === draft) {
            this.message = "";
            this.input.set_value("");
          }
          this.commitMode = "commit";
          this.amendHead = null;
        }
      } catch (error) {
        if (this.isCurrent(context))
          this.note = `${amend ? "Amend" : "Commit"} failed: ${error.message}`;
      } finally {
        this.busy = false;
        this.operation = null;
        this.refresh(cx);
        cx.notify();
      }
    });
  },

  openCommit(commit, cx) {
    const context = this.context;
    const token = ++this.commitToken;
    this.selectedCommit = commit;
    this.commitFiles = [];
    this.commitFilesError = null;
    this.commitFilesLoading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const files = await readCommitFiles((args) => this.git(args), commit.hash);
        if (token !== this.commitToken || !this.isCurrent(context)) return;
        this.commitFiles = files;
      } catch (error) {
        if (token === this.commitToken) this.commitFilesError = error.message;
      } finally {
        if (token === this.commitToken) {
          this.commitFilesLoading = false;
          cx.notify();
        }
      }
    });
  },
};

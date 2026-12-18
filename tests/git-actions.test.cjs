// The Git commands behind Discard and conflict resolution: pure planning, checked
// without running Git. Untracked files are cleaned, tracked files restored; a
// conflict side that deleted the file is resolved by removing it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./lib.cjs");

const { discardCommands, conflictCommands, changedFiles } = load("presto-changes", "git/model.js", [
  "discardCommands",
  "conflictCommands",
  "changedFiles",
]);

const L = "--literal-pathspecs";

test("status keeps each conflict's raw porcelain status", () => {
  const files = changedFiles("UU a.txt\0DU b.txt\0?? new.txt\0 M c.txt\0", ["", ""]);
  assert.deepEqual(
    files.map((f) => [f.path, f.conflict, f.conflictXY]),
    [
      ["a.txt", true, "UU"],
      ["b.txt", true, "DU"],
      ["c.txt", false, null],
      ["new.txt", false, null],
    ],
  );
});

test("discard restores tracked files, deletes untracked ones and skips conflicts and staged-only files", () => {
  const files = [
    { path: "mod.txt", fresh: false, conflict: false, unstaged: true },
    { path: "new.txt", fresh: true, conflict: false, unstaged: true },
    { path: "conflict.txt", fresh: false, conflict: true, unstaged: true },
    { path: "staged.txt", fresh: false, conflict: false, unstaged: false },
  ];
  assert.deepEqual(discardCommands(files, "mod.txt", 200), [[L, "restore", "--worktree", "--", "mod.txt"]]);
  assert.deepEqual(discardCommands(files, "new.txt", 200), [[L, "clean", "-f", "-d", "--", "new.txt"]]);
  assert.deepEqual(discardCommands(files, "conflict.txt", 200), []);
  assert.deepEqual(discardCommands(files, "staged.txt", 200), []);
  assert.deepEqual(discardCommands(files, null, 200), [
    [L, "restore", "--worktree", "--", "mod.txt"],
    [L, "clean", "-f", "-d", "--", "new.txt"],
  ]);
});

test("discarding all chunks paths to stay under the argument limit", () => {
  const files = ["a", "b", "c"].map((path) => ({ path, fresh: false, conflict: false, unstaged: true }));
  assert.deepEqual(discardCommands(files, null, 2), [
    [L, "restore", "--worktree", "--", "a", "b"],
    [L, "restore", "--worktree", "--", "c"],
  ]);
});

test("taking a side that deleted the file deletes it, and the other side checks out its copy", () => {
  const conflict = (conflictXY) => ({ path: "f.txt", conflict: true, conflictXY });
  const present = (xy, side) => [
    [L, "checkout", `--${side}`, "--", "f.txt"],
    [L, "add", "-A", "--", "f.txt"],
  ];
  const deleted = [[L, "rm", "-f", "--", "f.txt"]];

  for (const xy of ["UU", "AA"]) {
    assert.deepEqual(conflictCommands(conflict(xy), "ours"), present(xy, "ours"));
    assert.deepEqual(conflictCommands(conflict(xy), "theirs"), present(xy, "theirs"));
  }
  // Deleted by you: ours has no blob, incoming does.
  assert.deepEqual(conflictCommands(conflict("DU"), "ours"), deleted);
  assert.deepEqual(conflictCommands(conflict("DU"), "theirs"), present("DU", "theirs"));
  // Added by you: incoming has no blob.
  assert.deepEqual(conflictCommands(conflict("AU"), "ours"), present("AU", "ours"));
  assert.deepEqual(conflictCommands(conflict("AU"), "theirs"), deleted);
  // Deleted incoming / added incoming.
  assert.deepEqual(conflictCommands(conflict("UD"), "ours"), present("UD", "ours"));
  assert.deepEqual(conflictCommands(conflict("UD"), "theirs"), deleted);
  assert.deepEqual(conflictCommands(conflict("UA"), "ours"), deleted);
  assert.deepEqual(conflictCommands(conflict("UA"), "theirs"), present("UA", "theirs"));
  // Both deleted.
  assert.deepEqual(conflictCommands(conflict("DD"), "ours"), deleted);
  assert.deepEqual(conflictCommands(conflict("DD"), "theirs"), deleted);
});

test("marking resolved stages the working tree, conflict or not, and bad input fails loudly", () => {
  const file = { path: "f.txt", conflict: true, conflictXY: "UU" };
  assert.deepEqual(conflictCommands(file, "resolved"), [[L, "add", "-A", "--", "f.txt"]]);
  assert.deepEqual(conflictCommands({ ...file, conflict: false }, "resolved"), []);
  assert.throws(() => conflictCommands(file, "both"), /Unknown conflict choice/);
  assert.throws(() => conflictCommands({ path: "f.txt", conflict: true, conflictXY: "??" }, "ours"), /Unknown conflict status/);
});

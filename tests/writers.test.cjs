// Which program writes a commit message (presto-changes) or a pull request's title and
// body (presto-pr): the two lists the settings name, and the one to use from them.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./lib.cjs");

const changes = load("presto-changes", "git/write.js", ["WRITERS", "writer", "writers", "isWriter"]);
const pr = load("presto-pr", "github/write.js", ["WRITERS", "writer", "writers", "isWriter"]);

const ids = (list) => list.map((w) => w.id);
const both = [
  ["presto-changes", changes],
  ["presto-pr", pr],
];

test("both mods ship the same writers, so one machine writes both things", () => {
  assert.deepEqual(changes.WRITERS, pr.WRITERS);
});

for (const [name, mod] of both) {
  test(`${name}: a setting names the list, in its order`, () => {
    // Nothing set: the list the mod ships with, in its order.
    assert.deepEqual(ids(mod.writers(undefined)), ids(mod.WRITERS));
    assert.deepEqual(ids(mod.writers([])), ids(mod.WRITERS));
    // Set: the ids it names, each resolved, in the order it names them.
    assert.deepEqual(ids(mod.writers(["codex:gpt-7", "claude:haiku"])), ["codex:gpt-7", "claude:haiku"]);
    assert.equal(mod.writers(["claude:opus"])[0].model, "opus");
    assert.equal(mod.writers(["claude:opus"])[0].label, "claude · opus");
    // A shipped id keeps the model name the tool wants, which is not its id.
    assert.equal(mod.writers(["pi:minimax-m3.1-flash"])[0].model, "minimax-code/MiniMax-M3.1-Flash");
  });

  test(`${name}: an entry it cannot run is skipped, and an empty list is the shipped one`, () => {
    assert.deepEqual(ids(mod.writers(["cladue:haiku", "claude:opus", 3, null])), ["claude:opus"]);
    assert.deepEqual(ids(mod.writers(["nope"])), ids(mod.WRITERS));
    assert.deepEqual(ids(mod.writers("claude:opus")), ids(mod.WRITERS), "a string is not a list");
    assert.deepEqual(ids(mod.writers({ 0: "claude:opus" })), ids(mod.WRITERS), "nor is an object");
  });

  test(`${name}: the writer used is the one asked for, else the list's first`, () => {
    const list = ["claude:opus", "codex:gpt-7"];
    assert.equal(mod.writer("codex:gpt-7", list).model, "gpt-7");
    // A pick that is no longer offered falls to the first the list has.
    assert.equal(mod.writer("claude:sonnet", list).id, "claude:opus");
    assert.equal(mod.writer(undefined, list).id, "claude:opus");
    // With nothing said at all: the shipped first.
    assert.equal(mod.writer(undefined, undefined).id, mod.WRITERS[0].id);
  });

  test(`${name}: isWriter says which values name a program it can run`, () => {
    for (const good of ["claude:haiku", "claude:opus", "pi:minimax-code/MiniMax-M3.1-Flash", "codex:gpt-6-luna"])
      assert.equal(mod.isWriter(good), true, good);
    for (const bad of ["cladue:haiku", "haiku", "", "claude:", "gpt:4", undefined, null, 7, {}])
      assert.equal(mod.isWriter(bad), false, String(bad));
  });
}

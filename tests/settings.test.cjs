// settings.js is one file copied into each mod that takes settings: it merges the
// installed mod.json over the mod's own defaults and names what it could not read.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { MODS, mods, load } = require("./lib.cjs");

const COPIES = mods().filter((name) => fs.existsSync(path.join(MODS, name, "settings.js")));

const { mergeSettings, duration, size } = load("presto-changes", "settings.js", [
  "mergeSettings",
  "duration",
  "size",
]);

test("the copy in every mod is the same file", () => {
  assert.ok(COPIES.length > 1, "expected more than one mod to take settings");
  const [first, ...rest] = COPIES.map((name) => fs.readFileSync(path.join(MODS, name, "settings.js"), "utf8"));
  for (const [i, text] of rest.entries()) assert.equal(text, first, `${COPIES[i + 1]}/settings.js differs from ${COPIES[0]}/settings.js`);
});

const DEFAULTS = { refresh: { every: "60s" }, list: { page_size: 25 }, logs: { keep_last: "60KB" }, write: { writers: ["claude:haiku"] } };

test("a setting replaces its default, and the rest stay", () => {
  assert.deepEqual(mergeSettings(DEFAULTS, { refresh: { every: "30s" } }, []), {
    ...DEFAULTS,
    refresh: { every: "30s" },
  });
  assert.deepEqual(mergeSettings(DEFAULTS, {}, []), DEFAULTS);
});

test("an unknown key, or a value of the wrong type, is reported and ignored", () => {
  const problems = [];
  const got = mergeSettings(DEFAULTS, { nope: 1, refresh: { nope: 2 }, list: { page_size: "many" } }, problems);
  assert.deepEqual(problems, ["nope is not a setting", "refresh.nope is not a setting", "list.page_size should be a number"]);
  assert.deepEqual(got, DEFAULTS);
});

test("a duration or size setting also takes a plain number", () => {
  assert.deepEqual(mergeSettings(DEFAULTS, { logs: { keep_last: 1024 } }, []).logs, { keep_last: 1024 });
  assert.deepEqual([], []);
  const problems = [];
  mergeSettings(DEFAULTS, { refresh: { every: true } }, problems);
  assert.deepEqual(problems, ["refresh.every should be a string"]);
});

test("an array setting is replaced whole, as it is written", () => {
  const got = mergeSettings(DEFAULTS, { write: { writers: ["claude:opus", "codex:gpt-7"] } }, []);
  assert.deepEqual(got.write.writers, ["claude:opus", "codex:gpt-7"]);
  // Anything but an array fails the type check, so the default stands.
  const problems = [];
  assert.deepEqual(mergeSettings(DEFAULTS, { write: { writers: "claude:opus" } }, problems).write.writers, ["claude:haiku"]);
  assert.deepEqual(problems, ["write.writers should be a object"]);
});

test("durations and sizes are read in the units a person writes", () => {
  assert.equal(duration("450ms", 1), 450);
  assert.equal(duration("60s", 1), 60000);
  assert.equal(duration("5m", 1), 300000);
  assert.equal(duration("1.5h", 1), 5400000);
  assert.equal(duration(250, 1), 250);
  assert.equal(duration("soon", 7), 7);
  assert.equal(duration("0s", 7), 7, "zero falls back: these pace timers");
  assert.equal(size("60KB", 1), 61440);
  assert.equal(size("2MB", 1), 2097152);
  assert.equal(size(512, 1), 512);
  assert.equal(size("big", 3), 3);
  assert.equal(size(-1, 3), 3);
});

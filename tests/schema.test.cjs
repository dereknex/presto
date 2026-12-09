// Every owned mod, checked against itself: mod.json passes its own schema, and the
// settings the schema describes are the ones the code ships and README documents.
//
// Settings live in three places, and nothing in Herdr keeps them in step: mod.schema.json
// (what Mod settings draws), the code's DEFAULT_SETTINGS (what is used), and the mod's
// README table (what a person reads). This test is that step.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { MODS, mods, readJson, defaultsOf } = require("./lib.cjs");

// A value checked against the JSON Schema keywords these schemas use.
function check(node, value, at, problems) {
  const types = [node.type].flat().filter(Boolean);
  const is = {
    string: typeof value === "string",
    boolean: typeof value === "boolean",
    number: typeof value === "number",
    integer: Number.isInteger(value),
    array: Array.isArray(value),
    object: value !== null && typeof value === "object" && !Array.isArray(value),
  };
  if (types.length && !types.some((t) => is[t])) return problems.push(`${at} should be ${types.join(" or ")}`);
  if (node.enum && !node.enum.includes(value)) problems.push(`${at} should be one of ${node.enum.join(", ")}`);
  if (typeof value === "string" && node.pattern && !new RegExp(node.pattern).test(value))
    problems.push(`${at} doesn't match ${node.pattern}`);
  if (is.array && node.items) value.forEach((v, i) => check(node.items, v, `${at}[${i}]`, problems));
  if (is.object && node.properties)
    for (const [key, v] of Object.entries(value)) {
      if (node.properties[key]) check(node.properties[key], v, `${at}.${key}`, problems);
      else if (node.additionalProperties === false) problems.push(`${at}.${key} isn't a setting`);
    }
  return problems;
}

// The schema's settings, flattened to `a.b` keys with their default.
function describe(schema, at = "", out = {}) {
  for (const [key, node] of Object.entries(schema.properties ?? {})) {
    const name = at ? `${at}.${key}` : key;
    if (node.properties) describe(node, name, out);
    else out[name] = node;
  }
  return out;
}

const flatten = (value, at = "", out = {}) => {
  for (const [key, v] of Object.entries(value ?? {})) {
    const name = at ? `${at}.${key}` : key;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) flatten(v, name, out);
    else out[name] = v;
  }
  return out;
};

test("every mod's mod.json passes its own schema", () => {
  for (const name of mods()) {
    const folder = path.join(MODS, name);
    const manifest = readJson(path.join(folder, "mod.json"));
    assert.equal(manifest.$schema, "./mod.schema.json", `${name}: mod.json should point at its schema`);
    // A person's changes only: shipping defaults here would hide the schema's.
    assert.equal(manifest.settings, undefined, `${name}: mod.json ships without settings`);
    const problems = check(readJson(path.join(folder, "mod.schema.json")), manifest, "mod.json", []);
    assert.deepEqual(problems, [], `${name}: mod.json doesn't pass its schema`);
  }
});

test("every setting is described, with a default that fits it", () => {
  for (const name of mods()) {
    const file = path.join(MODS, name, "mod.schema.json");
    if (!fs.existsSync(file)) continue;
    const schema = readJson(file);
    for (const [key, node] of Object.entries(describe(schema.properties.settings ?? {}))) {
      assert.ok(node.title, `${name}: ${key} needs a title`);
      assert.ok(node.description, `${name}: ${key} needs a description`);
      assert.notEqual(node.default, undefined, `${name}: ${key} needs a default`);
      assert.deepEqual(check(node, node.default, key, []), [], `${name}: ${key}'s default doesn't fit its type`);
    }
  }
});

test("the schema's defaults are the code's DEFAULT_SETTINGS", () => {
  for (const name of mods()) {
    const code = defaultsOf(name);
    if (!code) continue; // a mod with nothing to configure
    const file = path.join(MODS, name, "mod.schema.json");
    assert.ok(fs.existsSync(file), `${name}: has settings in code, so it needs a schema`);
    const described = Object.fromEntries(
      Object.entries(describe(readJson(file).properties.settings ?? {})).map(([key, node]) => [key, node.default]),
    );
    assert.deepEqual(
      Object.keys(described).sort(),
      Object.keys(flatten(code)).sort(),
      `${name}: schema and code know different settings`,
    );
    for (const [key, value] of Object.entries(flatten(code)))
      assert.deepEqual(described[key], value, `${name}: ${key} defaults to ${JSON.stringify(value)} in code, ${JSON.stringify(described[key])} in mod.schema.json`);
  }
});

test("each mod's README lists every setting the schema describes", () => {
  for (const name of mods()) {
    const file = path.join(MODS, name, "README.md");
    if (!fs.existsSync(file)) continue;
    const readme = fs.readFileSync(file, "utf8");
    const schemaFile = path.join(MODS, name, "mod.schema.json");
    const described = fs.existsSync(schemaFile)
      ? describe(readJson(schemaFile).properties.settings ?? {})
      : {};
    for (const key of Object.keys(described))
      assert.ok(readme.includes(`\`${key}\``), `${name}: README doesn't list the setting ${key}`);
  }
});

// Runs a mod's ES module files as plain scripts: the mods import from "herdr", which
// Node has no copy of, so imports and exports are stripped and the names are handed back.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const MODS = path.join(ROOT, "mods");

const strip = (source) =>
  source
    .replace(/^import[\s\S]*?;$/gm, "")
    .replace(/^export default (\w+);$/m, "return $1;")
    .replace(/^export /gm, "");

// A mod's file, run as a script, returning `names` from it.
function load(mod, file, names, given = {}) {
  const source = fs.readFileSync(path.join(MODS, mod, file), "utf8");
  const body = `${strip(source)}; return { ${names.join(", ")} };`;
  return new Function(...Object.keys(given), body)(...Object.values(given));
}

// The `DEFAULT_SETTINGS` object a mod's code falls back to, read from its main.js.
function defaultsOf(mod) {
  const text = fs.readFileSync(path.join(MODS, mod, "main.js"), "utf8");
  const at = text.indexOf("const DEFAULT_SETTINGS = {");
  if (at < 0) return null;
  let depth = 0;
  const start = text.indexOf("{", at);
  let i = start;
  for (; i < text.length; i++) if (text[i] === "{") depth++;
  else if (text[i] === "}" && --depth === 0) break;
  return Function(`return (${text.slice(start, i + 1)})`)();
}

const mods = () => fs.readdirSync(MODS).filter((name) => fs.existsSync(path.join(MODS, name, "mod.json")));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

module.exports = { ROOT, MODS, strip, load, defaultsOf, mods, readJson };

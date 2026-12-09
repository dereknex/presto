// A program's answer as a pull request's parts, whatever wrapping it came in. A program
// that answers with prose instead of JSON still gives its first line as the title.
const numbers = (value) =>
  Array.isArray(value) ? value.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];

export function answer(text) {
  let out = String(text ?? "").replace(/\r/g, "").trim();
  const fence = /^```[a-z]*\n([\s\S]*?)\n```$/.exec(out);
  if (fence) out = fence[1].trim();
  const start = out.indexOf("{"), end = out.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const json = out.slice(start, end + 1);
    // As written, then with the line breaks a program may have left inside a value.
    for (const attempt of [json, json.replace(/\n/g, "\\n").replace(/\t/g, "\\t")]) {
      try {
        const data = JSON.parse(attempt);
        return {
          title: String(data.title ?? "").trim(),
          body: String(data.body ?? "").trim(),
          closes: numbers(data.closes),
        };
      } catch {}
    }
  }
  const [title, ...rest] = out.split("\n");
  return { title: title.trim(), body: rest.join("\n").trim(), closes: [] };
}

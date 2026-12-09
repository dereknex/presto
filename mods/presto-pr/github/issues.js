// The issues a branch may be about, and what GitHub says about them: a pull request
// that finishes an issue links it, and only an open issue can be closed by one.
import { gh } from "./gh.js";

// Reading more than this costs more than it is worth for a title.
const MOST = 5;
const HASHED = /#([1-9][0-9]*)\b/g;
// `123-thing`, `feature/123`, `fix_123`: how a branch says which issue it is for.
const LEADING = /(?:^|[/_.-])([1-9][0-9]*)(?=[-_./]|$)/;

// The numbers people wrote into the branch and the commits, in the order they appear.
export function issueNumbers({ branch = "", commits = "" }) {
  const found = [];
  const add = (n) => !found.includes(n) && found.push(n);
  const lead = LEADING.exec(branch);
  if (lead) add(Number(lead[1]));
  for (const match of `${branch}\n${commits}`.matchAll(HASHED)) add(Number(match[1]));
  return found.slice(0, MOST);
}

// What GitHub says about each of them, in one request: `gh` takes about a second
// before it answers, so one call for all of them, not one call each.
//
// `repository.issue(number:)` resolves to nothing for a pull request, which is how a
// squash merge's `(#482)` stays out, and to an issue holding `state` and `title`.
// A missing number is an error in the same answer, so the exit code is ignored and
// what came back is read.
export async function openIssues(repo, numbers) {
  const [owner, name] = String(repo).split("/");
  if (!owner || !name || !numbers.length) return [];
  const nodes = numbers.map((n) => `i${n}:issue(number:${n}){number title state}`).join(" ");
  const query = `query{repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(name)}){${nodes}}}`;
  try {
    const r = await gh(["api", "graphql", "-f", `query=${query}`]);
    const found = JSON.parse(r.stdout)?.data?.repository ?? {};
    return numbers
      .map((n) => found[`i${n}`])
      .filter((issue) => issue && issue.state === "OPEN")
      .map((issue) => ({ number: issue.number, title: issue.title }));
  } catch {
    return [];
  }
}

// "Closes #12" under the body: the words GitHub reads as the link, and nothing else.
export const withCloses = (body, closes) =>
  [body.trim(), closes.map((n) => `Closes #${n}`).join("\n")].filter(Boolean).join("\n\n");

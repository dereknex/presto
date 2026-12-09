// `gh`, on this computer: every GitHub read and write in this mod goes through it,
// so nothing here is compiled or opaque, and `gh auth` is the only login.
import { exec } from "herdr";

const TIMEOUT = 60000;

// gh is often in a folder Herdr's PATH lacks when it was started from a GUI, and
// the mod's `tools.github` setting may name another program.
const RUN = `p="$0"
if ! command -v "$p" >/dev/null 2>&1; then
  for d in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin"; do
    [ -x "$d/$p" ] && PATH="$d:$PATH" && break
  done
  export PATH
fi
exec "$p" "$@"`;

export const gh = (args, { command = "gh", timeout = TIMEOUT, ...options } = {}) =>
  exec("sh", ["-c", RUN, command, ...args], { timeout, ...options });

// The panel has a whole view for these two, so they must read as they do to `gh`
// itself. Any other failure is passed on as `gh` worded it.
export function said(result) {
  const text = `${result.stderr ?? ""}\n${result.stdout ?? ""}`.trim();
  if (/executable file not found|command not found/i.test(text))
    return "GitHub CLI (gh) is not installed";
  if (/gh auth login|not logged in|authentication required|HTTP 401/i.test(text))
    return "GitHub CLI is not logged in";
  return text.split("\n").map((l) => l.trim()).filter(Boolean).pop() || "GitHub did not answer";
}

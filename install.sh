#!/bin/sh
# Copy this repo's layout and mods into the running Herdr app, or back out of it.
#   ./install.sh            repo -> app  (~/.config/herdr-app), then apply patches/
#   ./install.sh pull       app  -> repo, layout only (mods change here, not there)
#   ./install.sh pull <mod> app  -> repo, one owned mod (presto-changes, presto-pr, presto-tabs, presto-toast)
#   ./install.sh verify     checks the owned mods and that patches/ are applied
#   ./install.sh test       runs the repository's tests (node --test, no packages)
set -eu

APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
SRC="$(cd "$(dirname "$0")" && pwd)"
OWNED="presto-changes presto-pr presto-tabs presto-toast"
SKIP="--exclude gpui-kit.d.ts --exclude jsconfig.json --exclude node_modules"

push_mods() { for m in $OWNED; do rsync -a $SKIP "$SRC/mods/$m/" "$APP/mods/$m/"; done; }
pull_mods() { for m in ${1:-$OWNED}; do rsync -a $SKIP "$APP/mods/$m/" "$SRC/mods/$m/"; done; }
pull_layout() { rsync -a "$APP/layouts/presto.json" "$SRC/layouts/"; }

# `patch` on macOS is BSD's and exits 0 even when it skips a patch it thinks is applied,
# so the test is `git apply --check`, which fails instead of guessing.
not_applied() { (cd "$APP" && git apply --check "$1") >/dev/null 2>&1; }
is_applied() { (cd "$APP" && git apply -R --check "$1") >/dev/null 2>&1; }

apply_patches() {
  for p in "$SRC"/patches/*.patch; do
    [ -e "$p" ] || continue
    if not_applied "$p"; then
      (cd "$APP" && git apply "$p") && echo "applied: $(basename "$p")"
    elif is_applied "$p"; then
      echo "already applied: $(basename "$p")"
    else
      echo "FAILED to apply $(basename "$p") - an upstream copy changed those files; re-apply by hand" >&2
      exit 1
    fi
  done
}

case "${1:-push}" in
  push)
    rsync -a "$SRC/layouts/" "$APP/layouts/"
    push_mods
    apply_patches
    echo "installed into $APP (Herdr reloads mods by itself)" ;;
  pull)
    pull_layout
    if [ -n "${2:-}" ]; then pull_mods "$2"; fi
    echo "copied back into $SRC" ;;
  verify)
    for m in $OWNED; do herdr-app check "$SRC/mods/$m"; done
    for p in "$SRC"/patches/*.patch; do
      [ -e "$p" ] || continue
      if is_applied "$p"; then echo "applied: $(basename "$p")"
      else echo "NOT applied, run ./install.sh: $(basename "$p")"; exit 1; fi
    done ;;
  test)
    cd "$SRC" && node --test tests/*.test.cjs ;;
  *) echo "usage: $0 [push|pull [mod]|verify|test]" >&2; exit 2 ;;
esac

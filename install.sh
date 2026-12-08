#!/bin/sh
# Copy this repo's layout and mods into the running Herdr app, or back out of it.
#   ./install.sh          repo -> app  (~/.config/herdr-app)
#   ./install.sh pull     app  -> repo (use after editing the layout in the app)
set -eu

APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
SRC="$(cd "$(dirname "$0")" && pwd)"
EXCLUDES="--exclude gpui-kit.d.ts --exclude jsconfig.json --exclude node_modules"

copy() { # $1 = from, $2 = to
  rsync -a $EXCLUDES "$1/layouts/" "$2/layouts/"
  rsync -a $EXCLUDES "$1/mods/"    "$2/mods/"
}

case "${1:-push}" in
  push) copy "$SRC" "$APP"; echo "installed into $APP (Herdr reloads mods by itself)" ;;
  pull) copy "$APP" "$SRC"; echo "copied $APP back into $SRC" ;;
  *)    echo "usage: $0 [push|pull]" >&2; exit 2 ;;
esac

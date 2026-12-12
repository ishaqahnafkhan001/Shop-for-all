#!/usr/bin/env bash
# Linux CI only. Isolate native bundlers and all descendants after npm ci.
set -euo pipefail
case "${1:-}" in
  build-admin|build-storefront) ;;
  *) exit 2 ;;
esac
script="$(cd "$(dirname "$0")" && pwd)/check.cjs"
# Drop privileges before running any checkout code. No network fallback.
sudo /usr/bin/unshare --net -- /usr/bin/setpriv \
  --reuid="$(id -u)" --regid="$(id -g)" --init-groups --no-new-privs \
  /usr/bin/env -i "HOME=$HOME" "PATH=$PATH" "$(command -v node)" "$script" "$1"

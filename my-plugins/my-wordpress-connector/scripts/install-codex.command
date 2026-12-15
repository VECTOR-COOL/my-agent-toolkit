#!/bin/sh
cd "$(dirname "$0")" || exit 1
if [ "$#" -eq 0 ]; then set -- --register-only; fi
exec node ./install-codex.mjs "$@"

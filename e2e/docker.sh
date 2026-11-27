#!/bin/sh
# The browser check: builds the game and plays it in Chromium inside a container without a network.
# The browsers come with the image; the `playwright` package comes from the mounted node_modules.
set -eu
cd "$(dirname "$0")/.."
IMAGE=mcr.microsoft.com/playwright:v1.63.0-noble
npm run build
# The build for a public static host, for the check of it by name (`static`).
case " $* " in *" static "*) npm run build:static ;; esac
# The scenarios are dealt out to several containers at once (E2E_SHARDS, default 4; 1: one container,
# as before), on any core unless E2E_CPUS names them. A scenario that fails is played once more alone. See e2e/shards.mjs.
# With rootless Docker a container's root is the user who runs it, so the screenshots it writes belong
# to that user. With an ordinary Docker, run as the same user: set E2E_AS_USER=1.
exec node e2e/shards.mjs "$@"

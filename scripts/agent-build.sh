#!/usr/bin/env bash
set -euo pipefail
# Private compiler output stays on the ephemeral runner. Report only the gate and exit code.
gate() {
  local name=$1 status
  shift
  echo "Running $name"
  if "$@" >"$RUNNER_TEMP/agent.log" 2>&1; then
    echo "Passed $name"
  else
    status=$?
    echo "::error::$name failed (exit $status). Reproduce at $SOURCE_SHA with scripts/agent-build.sh."
    grep -Eo 'error TS[0-9]{4,5}|ERR_PNPM_[A-Z_]+|ERR_[A-Z_]+|E(NOSPC|NOMEM|NOTFOUND|CONNRESET|TIMEDOUT|PERM|ACCES)|exit code [0-9]+' "$RUNNER_TEMP/agent.log" | sort -u || true
    exit "$status"
  fi
}
case "$TARGET" in
  checks) ;;
  win-x64) platform=windows; task=package:win:x64:unsigned ;;
  mac-arm64) platform=macos; task=package:mac:arm64:unsigned ;;
  *) exit 2 ;;
esac
gate dependencies pnpm --dir src install --frozen-lockfile
if [[ "$TARGET" == checks ]]; then
  cd src
  gate policy pnpm run verify-package-dependencies
  gate build pnpm run build
  gate notices pnpm run verify-third-party-notices
  gate regression pnpm exec vitest run --maxWorkers=2 \
    scripts/verify-package-dependencies.spec.ts \
    packages/client/ui-conversation/tests packages/client/ui-primitives/tests/markdown \
    packages/client/ui-primitives/tests/code- packages/host/webserver/tests/webserver.spec.ts \
    packages/client/remote-connection/tests/pairing-service.host.spec.ts \
    apps/desktop-publisher/tests apps/desktop/tests/desktop-upload-plan.spec.ts \
    apps/desktop/tests/desktop-rollout.spec.ts apps/desktop/tests/desktop-rollback.spec.ts
  exit 0
fi
# package-target.ts owns frozen installs for the plugin workspace and standalone packages.
cat > "src/apps/desktop/.env.$platform" <<'ENV'
DSH_DESKTOP_APP_ID=baby.mino.desktop
DSH_DESKTOP_AUTO_UPDATE_ENV=production
DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN=https://mino.baby
DSH_DESKTOP_MANDATORY_UPDATE_PROD_ORIGIN=https://mino.baby
DSH_DESKTOP_MANDATORY_UPDATE_CONFIG='{}'
ENV
gate "$TARGET" pnpm --dir src/apps/desktop run "$task"
# Use the native updater against loopback fixtures. Record a digest of the
# actual versions only after qualification, without publishing private logs.
desktop=src/apps/desktop
gate electron-runtime pnpm --dir "$desktop" exec install-electron
gate updater-channels pnpm --dir "$desktop" run test:updates:channels
node --input-type=module <<'JS'
import { createHash } from 'node:crypto'
import { installedVersions } from './src/apps/desktop/tests/updates/electron-updater/versions.mjs'
const digest = createHash('sha256').update(JSON.stringify(installedVersions())).digest('hex')
console.log('Qualified updater versions sha256=' + digest)
JS
node scripts/agent-receipt.mjs

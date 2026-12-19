import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./agent-build.sh', import.meta.url)).replaceAll('\\', '/')
for (const target of ['win-x64', 'mac-arm64']) {
  test(target + ' stages a receipt only after successful native updater qualification', t => {
    const root = mkdtempSync(join(tmpdir(), 'qualification-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const updater = join(root, 'src/apps/desktop/tests/updates/electron-updater')
    mkdirSync(updater, { recursive: true })
    mkdirSync(join(root, 'scripts'))
    writeFileSync(join(updater, 'versions.mjs'), 'export const installedVersions = () => ({ electron: "fixture" })')
    writeFileSync(join(root, 'scripts/agent-receipt.mjs'), 'console.log("receipt-ready")')
    for (const [fail, status] of [['', 0], ['test:updates:channels', 1], ['install-electron', 127]]) {
      const result = spawnSync('bash', ['-c', `
        pnpm() {
          echo 'private output'
          if [[ -n "$FAIL" && "$*" == *"$FAIL" ]]; then return "$FAIL_STATUS"; fi
        }
        source "$1"
      `, 'fixture', script], {
        cwd: root, encoding: 'utf8',
        env: { ...process.env, RUNNER_TEMP: '.', SOURCE_SHA: 'fixture', TARGET: target, FAIL: fail, FAIL_STATUS: String(status) },
      })
      assert.equal(result.status, status, result.stderr + result.stdout)
      assert.doesNotMatch(result.stdout + result.stderr, /private output/)
      if (status) assert.doesNotMatch(result.stdout, /Qualified updater|receipt-ready/)
      else assert.match(result.stdout, /Passed updater-channels\s+Qualified updater versions sha256=[0-9a-f]{64}\s+receipt-ready/)
    }
  })
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('incident lifecycle stays private and refuses to guess on API failure', () => {
  const dir = mkdtempSync(join(tmpdir(), 'report-'))
  try {
    writeFileSync(join(dir, 'probe.txt'), 'probe result')
    function run(outcome, existing) {
      const result = spawnSync('bash', ['-c', `
        gh() {
          [[ " $* " == *" --repo 694410194/mino-deploy "* ]] || exit 11
          echo "$1 $2" >&2
          if [[ "$1 $2" == 'issue list' ]]; then
            [[ "$EXISTING" != offline ]] || return 9
            echo "$EXISTING"
          fi
        }
        source scripts/uptime-report.sh
      `], { encoding: 'utf8', env: { ...process.env, GH_TOKEN: 'test', RUNNER_TEMP: dir, CHECK_OUTCOME: outcome, EXISTING: existing } })
      assert.equal(result.status, existing === 'offline' ? 9 : outcome === 'invalid' ? 2 : 0, result.stderr)
      return result.stderr.trim().replaceAll('\r', '')
    }
    assert.equal(run('success',''), 'issue list')
    assert.equal(run('success','12'), 'issue list\nissue close')
    assert.equal(run('failure','12'), 'issue list\nissue comment')
    assert.equal(run('failure',''), 'issue list\nlabel list\nlabel create\nissue create')
    assert.equal(run('failure','offline'), 'issue list')
    assert.equal(run('invalid',''), '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

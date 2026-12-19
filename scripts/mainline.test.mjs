import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dispatch, verifyDesktop } from './mainline.mjs'

const sha = 'a'.repeat(40)
const other = '2'.repeat(40)
const resolve = key => ['plugins','service'].includes(key) ? other : sha
test('only the complete reviewed desktop and plugin pair may start a build', () => {
  verifyDesktop(sha, other, resolve)
  assert.throws(() => verifyDesktop(sha, sha, resolve), /mainline/)
  assert.throws(() => verifyDesktop(other, other, resolve), /mainline/)
  assert.throws(() => verifyDesktop(sha, other, () => { throw Error('offline') }), /offline/)
})
const run = {
  id: 68, head_branch: 'master', path: '.github/workflows/tav-build.yml',
  event: 'workflow_dispatch', display_title: 'tav ' + sha + ' release=false request=manual',
}

for (const [product, workflow, inputs] of [
  ['tav', 'tav-build', { ref: sha, release: false, packages: false, source_branch: 'refs/heads/main', request_id: 'watch-' + sha }],
  ['agent', 'agent-build', { source_sha: sha, plugins_sha: other, packages: false }],
  ['deploy', 'deploy-quality', { source_sha: sha }],
  ['registration', 'tav-registration-quality', { api_sha: sha, service_sha: other }],
]) {
  test(product + ' sends only the approved SHA inputs and requires the actual run ID', () => {
    const result = dispatch(product, resolve, (path, body) => {
      if (!body) return { workflow_runs: [] }
      assert.equal(path, workflow + '.yml/dispatches')
      assert.deepEqual(body, { ref: 'master', return_run_details: true, inputs })
      return { workflow_run_id: 123 }
    })
    assert.deepEqual(result, { id: 123, state: 'dispatched' })
  })
}
test('manual, in-flight and failed checks suppress repeated work', () => {
  for (const state of ['queued','in_progress','failure','success']) {
    const result = dispatch('tav', resolve, (path, body) => {
      assert.equal(body, undefined)
      return { workflow_runs: [{ ...run, status: state, conclusion: state === 'failure' ? state : null }] }
    })
    assert.deepEqual(result, { id: 68, state })
  }
})
test('wrong ref, unrelated workflow and changed plugin revision cannot mask work', () => {
  const prior = [
    { ...run, head_branch: 'test' }, { ...run, event: 'pull_request' },
    { ...run, path: '.github/workflows/other.yml' }, { ...run, display_title: 'tav ' + other + ' release=false' },
    { ...run, path: '.github/workflows/agent-build.yml', display_title: 'agent ' + sha + ' plugins=' + sha + ' packages=true' },
  ]
  for (const product of ['agent', 'tav']) {
    assert.equal(dispatch(product, resolve, (_, body) => body ? { workflow_run_id: 1 } : { workflow_runs: prior }).id, 1)
  }
})
test('missing access, invalid commits, malformed history and empty receipts fail closed', () => {
  const fail = () => { throw Error('offline') }
  assert.throws(() => dispatch('unknown', fail, fail), /Unknown product/)
  assert.throws(() => dispatch('deploy', fail, fail), /offline/)
  assert.throws(() => dispatch('registration', () => 'main', fail), /Invalid remote/)
  assert.throws(() => dispatch('agent', resolve, fail), /offline/)
  assert.throws(() => dispatch('tav', resolve, () => ({})), /history/)
  for (const id of [undefined, 0, -1, '123', 1.5]) {
    assert.throws(() => dispatch('agent', resolve, (_, body) => body ? { workflow_run_id: id } : { workflow_runs: [] }), /receipt/)
  }
})

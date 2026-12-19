// Mainline discovery is read-only. Never check out or execute product code in the dispatcher.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const repository = '694410194/mino-build'
const sources = {
  tav: ['mino-tav', 'main', 'TAV_BUILD_SSH_KEY'],
  agent: ['mino-agent', 'master', 'MAC_BUILD_SSH_KEY'],
  plugins: ['mino-plugins', 'main'],
  deploy: ['mino-deploy', 'main', 'DEPLOY_QUALITY_SSH_KEY'],
  api: ['mino-api', 'mino-prompt-cache-main', 'MINO_API_QUALITY_SSH_KEY'],
  service: ['mino-service', 'master', 'MINO_SERVICE_QUALITY_SSH_KEY'],
}

const plans = {
  tav: {
    workflow: 'tav-build.yml', keys: ['tav'],
    title: ([sha]) => 'tav ' + sha + ' release=',
    inputs: ([ref]) => ({ ref, release: false, packages: false, source_branch: 'refs/heads/main', request_id: 'watch-' + ref }),
  },
  agent: {
    workflow: 'agent-build.yml', keys: ['agent', 'plugins'],
    title: ([sha, plugins]) => 'agent ' + sha + ' plugins=' + plugins + ' packages=',
    inputs: ([source_sha, plugins_sha]) => ({ source_sha, plugins_sha, packages: false }),
  },
  deploy: {
    workflow: 'deploy-quality.yml', keys: ['deploy'],
    title: ([sha]) => 'deploy quality ' + sha,
    inputs: ([source_sha]) => ({ source_sha }),
  },
  registration: {
    workflow: 'tav-registration-quality.yml', keys: ['api', 'service'],
    title: ([api, service]) => 'Tav registration API ' + api + ' / service ' + service,
    inputs: ([api_sha, service_sha]) => ({ api_sha, service_sha }),
  },
}

function tip(key) {
  const [repo, branch, secret] = sources[key]
  const ref = 'refs/heads/' + branch
  const dir = mkdtempSync(join(tmpdir(), 'source-'))
  try {
    const env = { PATH: process.env.PATH, GIT_TERMINAL_PROMPT: '0' }
    if (secret) {
      if (!process.env[secret] || !process.env.MAC_BUILD_KNOWN_HOSTS) throw Error('Missing deploy key or pinned hosts for ' + repo)
      writeFileSync(join(dir, 'key'), process.env[secret].trim() + '\n', { mode: 0o600 })
      writeFileSync(join(dir, 'hosts'), process.env.MAC_BUILD_KNOWN_HOSTS.trim() + '\n', { mode: 0o600 })
      env.GIT_SSH_COMMAND = 'ssh -F /dev/null -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=./hosts -i ./key'
    }
    const url = (secret ? 'git@github.com:' : 'https://github.com/') + '694410194/' + repo + '.git'
    const [sha, actual] = execFileSync('git', ['ls-remote', '--exit-code', '--refs', url, ref], {
      cwd: dir, env, encoding: 'utf8', timeout: 45000, stdio: ['ignore', 'pipe', 'pipe'],
    }).trim().split(/\s+/)
    if (actual !== ref) throw Error('Wrong source ref')
    return sha
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function api(path, payload) {
  const args = ['api', '-H', 'X-GitHub-Api-Version: 2026-03-10', 'repos/' + repository + '/actions/workflows/' + path]
  if (payload) args.push('-X', 'POST', '--input', '-')
  return JSON.parse(execFileSync('gh', args, {
    input: payload && JSON.stringify(payload), encoding: 'utf8', timeout: 45000,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, GH_TOKEN: process.env.GH_TOKEN },
  }))
}

function reviewedHeads(product, resolve) {
  if (!Object.hasOwn(plans, product)) throw Error('Unknown product')
  const heads = plans[product].keys.map(resolve)
  if (!heads.every(value => /^[a-f0-9]{40}$/.test(value))) throw Error('Invalid remote commit')
  return heads
}

export function verifyDesktop(source, plugins, resolve = tip) {
  const [current, dependencies] = reviewedHeads('agent', resolve)
  if (source !== current || plugins !== dependencies) throw Error('Desktop or plugin revision differs from reviewed mainline')
}

export function dispatch(product, resolve = tip, request = api) {
  const heads = reviewedHeads(product, resolve)
  const plan = plans[product]
  const { workflow } = plan
  const prefix = plan.title(heads)
  const { workflow_runs: runs } = request(workflow + '/runs?branch=master&event=workflow_dispatch&per_page=30')
  if (!Array.isArray(runs)) throw Error('Missing run history')
  // A failed build needs investigation, not an unattended retry every interval.
  const prior = runs.find(run => run.head_branch === 'master' && run.event === 'workflow_dispatch'
    && run.path === '.github/workflows/' + workflow && run.display_title.startsWith(prefix))
  if (prior) {
    if (!Number.isSafeInteger(prior.id) || prior.id <= 0 || !prior.status) throw Error('Invalid prior run')
    return { id: prior.id, state: prior.conclusion ?? prior.status }
  }
  const { workflow_run_id: id } = request(workflow + '/dispatches', {
    ref: 'master', return_run_details: true, inputs: plan.inputs(heads),
  })
  if (!Number.isSafeInteger(id) || id <= 0) throw Error('Missing dispatch receipt')
  return { id, state: 'dispatched' }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'verify-desktop') {
    verifyDesktop(process.env.SOURCE_SHA, process.env.PLUGINS_SHA)
    process.exit(0)
  }
  if (process.argv.length !== 2) throw Error('Unknown command')
  for (const key of Object.keys(plans)) {
    try {
      const { id, state } = dispatch(key)
      console.log(key, state, 'https://github.com/' + repository + '/actions/runs/' + id)
    } catch (error) {
      const reason = error.cmd ? 'command failed, exit ' + error.status :
        error instanceof SyntaxError ? 'invalid API response' : error.message.split('\n')[0]
      console.error('::error::' + key + ' discovery or dispatch failed: ' + reason)
      process.exitCode = 1
    }
  }
}

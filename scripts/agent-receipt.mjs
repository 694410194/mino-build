import { createHash } from 'node:crypto'
import { createReadStream, lstatSync, mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export async function receipt({ root, target, version, load, source, plugins, build }) {
  if (!['mac-arm64', 'win-x64'].includes(target) || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) throw Error('Invalid target or version')
  if (![source, plugins, build].every(value => /^[a-f0-9]{40}$/.test(value))) throw Error('Invalid revision')
  const windows = target === 'win-x64'
  const base = `mino-${version}-${target}-unsigned`
  const payload = base + (windows ? '.exe' : '.zip')
  const feed = windows ? 'stable.yml' : 'stable-mac.yml'
  const files = [payload, payload + '.blockmap', feed]
  if (!windows) files.push(base + '.dmg')
  const artifacts = []
  for (const name of files) {
    const path = join(root, name)
    const info = lstatSync(path)
    if (!info.isFile() || !info.size) throw Error('Missing regular artifact: ' + name)
    const digest = createHash('sha512')
    for await (const chunk of createReadStream(path)) digest.update(chunk)
    artifacts.push({ name, size: info.size, sha512: digest.digest('base64') })
  }
  const manifest = load(readFileSync(join(root, feed), 'utf8'))
  const item = manifest.files?.find(file => file.url === payload)
  if (manifest.version !== version || !item || item.size !== artifacts[0].size || item.sha512 !== artifacts[0].sha512 ||
    (manifest.path != null && manifest.path !== payload) || (manifest.sha512 != null && manifest.sha512 !== item.sha512)) {
    throw Error('Update feed does not identify the generated package')
  }
  return { source, plugins, build, version, target, artifacts }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { TARGET: target, SOURCE_SHA: source, PLUGINS_SHA: plugins, GITHUB_SHA: build } = process.env
  const root = join('src/apps/desktop/.desktop-build/targets', target, 'unsigned-artifacts')
  const require = createRequire(resolve('src/package.json'))
  const { load } = require('js-yaml')
  const { version } = require('./package.json')
  const proof = await receipt({ root, target, version, load, source, plugins, build })
  if (target === 'mac-arm64') {
    const zip = join(root, proof.artifacts[0].name)
    const config = load(execFileSync('unzip', ['-p', zip, 'Mino.app/Contents/Resources/app-update.yml'], { encoding: 'utf8' }))
    if (config.url !== 'https://download.mino.baby/dsh-desk/feeds/mac-arm64/') throw Error('Unexpected macOS update origin')
  }
  mkdirSync('delivery')
  for (const { name } of proof.artifacts) copyFileSync(join(root, name), join('delivery', name))
  writeFileSync('delivery/receipt.json', JSON.stringify(proof, null, 2) + '\n')
}

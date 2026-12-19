import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { receipt } from './agent-receipt.mjs'

for (const target of ['win-x64', 'mac-arm64']) {
  test(target + ' verifies package bytes, revision and feed before staging', async t => {
    const root = mkdtempSync(join(tmpdir(), 'receipt-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const mac = target === 'mac-arm64'
    const base = 'mino-1.0.0-' + target + '-unsigned'
    const url = base + (mac ? '.zip' : '.exe')
    const sha512 = createHash('sha512').update('good').digest('base64')
    const feed = join(root, mac ? 'stable-mac.yml' : 'stable.yml')
    const manifest = { version: '1.0.0', path: url, files: [{ url, size: 4, sha512 }] }
    for (const file of [url, url + '.blockmap', base + '.dmg', 'private.log']) writeFileSync(join(root, file), 'good')
    const options = { root, target, version: manifest.version, load: JSON.parse, source: 'a'.repeat(40), plugins: 'b'.repeat(40), build: 'c'.repeat(40) }
    await assert.rejects(receipt(options), { code: 'ENOENT' })
    writeFileSync(feed, JSON.stringify(manifest))
    const proof = await receipt(options)
    assert.equal(proof.artifacts.length, mac ? 4 : 3)
    assert(!proof.artifacts.some(item => item.name === 'private.log'))
    await assert.rejects(receipt({ ...options, source: 'master' }), /revision/)
    await assert.rejects(receipt({ ...options, load: () => { throw Error('parser failed') } }), /parser failed/)
    writeFileSync(feed, JSON.stringify({ ...manifest, path: 'unrelated' }))
    await assert.rejects(receipt(options), /feed/)
    writeFileSync(feed, JSON.stringify(manifest))
    writeFileSync(join(root, url), 'evil')
    await assert.rejects(receipt(options), /feed/)
  })
}

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { serveFile } from '../apps/server/src/static-files.ts'

// The game server serves the built page itself (so one web port is all a host needs): a folder of files, with
// index.html at /, the hashed assets kept by the browser, and nothing outside the folder.

async function withPage(run: (base: string, root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'factory-page-'))
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>Factory</title>')
  writeFileSync(join(root, 'assets', 'index-abc123.js'), 'console.log(1)')
  writeFileSync(join(root, 'assets', 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  writeFileSync(join(tmpdir(), 'factory-outside.txt'), 'secret')
  const server: Server = createServer((request, response) => {
    void serveFile(root, request, response, (request.url ?? '/').split('?')[0]).then((sent) => {
      if (!sent) response.writeHead(404).end('Not found')
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, root)
  } finally {
    server.close()
    rmSync(root, { recursive: true, force: true })
  }
}

test('the page is served from its folder: index.html at /, the assets with their types, kept by the browser', async () => {
  await withPage(async (base) => {
    const page = await fetch(`${base}/`)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /^text\/html/)
    assert.equal(page.headers.get('cache-control'), 'no-cache', 'asked for afresh')
    assert.match(await page.text(), /Factory/)
    const script = await fetch(`${base}/assets/index-abc123.js?v=1`)
    assert.equal(script.status, 200)
    assert.match(script.headers.get('content-type') ?? '', /^text\/javascript/)
    assert.match(script.headers.get('cache-control') ?? '', /immutable/, 'a hashed asset is kept')
    assert.equal((await fetch(`${base}/assets/icon.png`)).headers.get('content-type'), 'image/png')
    const head = await fetch(`${base}/`, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(await head.text(), '')
  })
})

test('nothing else is served: not a file that is not there, a folder, a POST, or anything outside the folder', async () => {
  await withPage(async (base) => {
    assert.equal((await fetch(`${base}/missing.js`)).status, 404)
    assert.equal((await fetch(`${base}/assets`)).status, 404)
    assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 404)
    for (const sneaky of ['/../factory-outside.txt', '/%2e%2e/factory-outside.txt', '/assets/..%2f..%2ffactory-outside.txt', '/%00'])
      assert.equal((await fetch(`${base}${sneaky}`)).status, 404, sneaky)
  })
})

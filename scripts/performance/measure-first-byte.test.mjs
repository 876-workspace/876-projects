import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { percentile, summarise, workerState } from './measure-first-byte.mjs'

const SCRIPT = fileURLToPath(
  new URL('./measure-first-byte.mjs', import.meta.url)
)

const sample = (firstByte, serverTiming) => ({
  status: 200,
  serverTiming,
  connect: 10,
  firstByte,
  total: firstByte + 5,
})

describe('percentile', () => {
  it('takes the nearest rank from a fixed list', () => {
    const values = [500, 100, 400, 200, 300, 1000, 600, 900, 700, 800]

    assert.equal(percentile(values, 0), 100)
    assert.equal(percentile(values, 50), 500)
    assert.equal(percentile(values, 75), 800)
    assert.equal(percentile(values, 95), 1000)
    assert.equal(percentile([], 50), null)
  })
})

describe('worker state', () => {
  it('reads the Worker entry among others', () => {
    assert.equal(workerState('worker;desc="cold"'), 'cold')
    assert.equal(workerState('cfEdge;dur=2, worker;desc="warm-12"'), 'warm')
    assert.equal(workerState('cfEdge;dur=2'), 'unknown')
    assert.equal(workerState(undefined), 'unknown')
  })

  it('reports the share of cold answers', () => {
    const summary = summarise([
      sample(900, 'worker;desc="cold"'),
      sample(100, 'worker;desc="warm-2"'),
      sample(120, 'worker;desc="warm-3"'),
      sample(130, 'worker;desc="warm-4"'),
      sample(140),
      { error: 'ECONNRESET' },
      { ...sample(5), status: 503 },
    ])

    assert.deepEqual(summary.worker, {
      cold: 1,
      warm: 3,
      unknown: 1,
      coldShare: 0.25,
    })
    assert.equal(summary.failed, 2)
    assert.deepEqual(summary.statuses, { 200: 5, 503: 1 })
    assert.equal(summary.times.firstByte.min, 100)
  })

  it('reports the state as unknown without the header', () => {
    assert.equal(summarise([sample(100)]).worker.coldShare, null)
  })
})

describe('script', () => {
  const run = promisify(execFile)

  async function measure(status, extra = []) {
    const seen = []
    const server = createServer((request, response) => {
      seen.push(request.headers)
      response.writeHead(status, { 'server-timing': 'worker;desc="cold"' })
      response.end('ok')
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${server.address().port}/page`

    try {
      const args = [SCRIPT, url, '--count', '2', '--gap', '0', ...extra]
      const result = await run(process.execPath, args).catch((error) => error)
      return { ...result, seen }
    } finally {
      server.close()
    }
  }

  it('sends the cookie from the file and never prints it', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'first-byte-'))
    const file = path.join(directory, 'cookie')
    await writeFile(file, 'Cookie: session=not-a-real-value\n')

    try {
      const { code, stdout, stderr, seen } = await measure(200, [
        '--cookie-file',
        file,
      ])

      assert.equal(code, undefined)
      assert.equal(seen.length, 2)
      assert.equal(seen[0].cookie, 'session=not-a-real-value')
      assert.equal(seen[0]['cache-control'], 'no-cache')
      assert.match(stdout, /Cold answers: 100%/)
      assert.doesNotMatch(stdout + stderr, /not-a-real-value/)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('exits 1 when more than a tenth of requests fail', async () => {
    const { code, stdout } = await measure(500)

    assert.equal(code, 1)
    assert.match(stdout, /failed: 2/)
  })
})

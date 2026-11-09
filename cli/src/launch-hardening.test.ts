import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from './env.js'
import {
  DEFAULT_STARTUP_TIMEOUT_MS,
  defaultSpawn,
  exitCause,
  OUTPUT_TAIL_CHARS,
} from './launch.js'
import { probeProjectsMcp } from './daemon/preflight.js'
import { redactSecrets } from './daemon/redact.js'

const host = { pathDirs: [], pathSeparator: ':' } as unknown as HostEnvironment
let dir: string
beforeEach(async () => {
  vi.stubEnv('EIGHT76_SKIP_MCP_START_PROBE', '')
  dir = await mkdtemp(join(tmpdir(), '876-probe-'))
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(dir, { recursive: true, force: true })
})

async function script(
  body: string
): Promise<{ command: string; args: string[] }> {
  const file = join(dir, 'server.mjs')
  await writeFile(file, body)
  return { command: process.execPath, args: [file] }
}

describe('startup timeout default', () => {
  it('is one named constant of at least the observed-working 240s', () => {
    expect(DEFAULT_STARTUP_TIMEOUT_MS).toBeGreaterThanOrEqual(240_000)
  })
})

describe('probeProjectsMcp', () => {
  it('passes when the server answers initialize', async () => {
    const launch = await script(
      `process.stdin.once('data',()=>{console.log(JSON.stringify({jsonrpc:'2.0',id:1,result:{}}));setInterval(()=>{},1000)})`
    )
    expect(await probeProjectsMcp(host, { launch, timeoutMs: 5000 })).toBeNull()
  })

  it('names the error when the server crashes on start', async () => {
    const launch = await script(
      `console.error('ERR_MODULE_NOT_FOUND: cli/package.json');process.exit(1)`
    )
    const error = await probeProjectsMcp(host, { launch, timeoutMs: 5000 })
    expect(error).toContain('exited before answering')
    expect(error).toContain('ERR_MODULE_NOT_FOUND')
  })

  it('times out a hung server within the bound and kills it', async () => {
    const launch = await script(
      `console.error(process.pid);setInterval(()=>{},1000)`
    )
    const started = Date.now()
    const error = await probeProjectsMcp(host, { launch, timeoutMs: 400 })
    expect(Date.now() - started).toBeLessThan(3000)
    expect(error).toContain(
      'did not answer the initialize handshake within 400ms'
    )
    const pid = Number(/\n?(\d+)$/.exec(error!)?.[1])
    await new Promise((r) => setTimeout(r, 200))
    expect(() => process.kill(pid, 0)).toThrow()
  })

  it('reports a missing executable', async () => {
    const error = await probeProjectsMcp(host, {
      launch: { command: join(dir, 'nope'), args: [] },
      timeoutMs: 2000,
    })
    expect(error).toContain('failed to start')
  })
})

describe('worker exit diagnostics', () => {
  it('redacts known secrets and token patterns', () => {
    const text = redactSecrets(
      'auth Bearer abcdefghijklmnop and PROJECTS_DELEGATION_TOKEN=s3cretvalue1 raw s3cretvalue1',
      ['s3cretvalue1']
    )
    expect(text).not.toContain('s3cretvalue1')
    expect(text).not.toContain('abcdefghijklmnop')
  })

  it('bounds the tail and names the exit cause', () => {
    const cause = exitCause(
      {
        exitCode: 3,
        signal: null,
        timedOut: false,
        outputTail: 'x'.repeat(OUTPUT_TAIL_CHARS * 3) + 'END tok=hidden123',
      },
      undefined,
      ['hidden123']
    )
    expect(cause).toContain('exit code 3')
    expect(cause).toContain('END')
    expect(cause).not.toContain('hidden123')
    expect(cause.length).toBeLessThan(OUTPUT_TAIL_CHARS + 100)
  })

  it('defaultSpawn captures a bounded tail when asked', async () => {
    const result = await defaultSpawn(
      [process.execPath, '-e', "console.error('boom-line')"],
      { env: { PATH: process.env.PATH ?? '' }, captureOutput: true }
    )
    expect(result.exitCode).toBe(0)
    expect(result.outputTail).toContain('boom-line')
  })
})

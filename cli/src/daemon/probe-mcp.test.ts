import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { probeProjectsMcp } from './preflight.js'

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

import { execFile } from 'node:child_process'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'

const execute = promisify(execFile)
const directories: string[] = []
async function directory() { const dir = await mkdtemp(join(tmpdir(), 'eight76-shim-')); directories.push(dir); return dir }
afterEach(async () => { await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
const shim = resolve(import.meta.dirname, '../../scripts/heavy.mjs')

describe('heavy script shim', () => {
  it('runs directly when eight76 is absent and preserves argument boundaries', async () => {
    const dir = await directory()
    const result = await execute(process.execPath, [shim, 'test', 'projects:test', '--', process.execPath, '-e', 'console.log(process.argv[1])', 'a b'], {
      env: { PATH: dir },
    })
    expect(result.stdout.trim()).toBe('a b')
  })
  it('uses eight76 when present and does not retry a rejected admission directly', async () => {
    const dir = await directory()
    const binary = join(dir, 'eight76')
    await writeFile(binary, '#!/bin/sh\nprintf "%s\\n" "$@"\nexit 75\n')
    await chmod(binary, 0o700)
    const result = await execute(process.execPath, [shim, 'test', 'projects:test', '--', process.execPath, '-e', 'console.log("must not run")'], { env: { PATH: dir } }).catch((error) => error)
    expect(result.code).toBe(75)
    expect(result.stdout.split('\n').slice(0, 6)).toEqual(['heavy', '--class', 'test', '--key', 'projects:test', '--'])
    expect(result.stdout).not.toContain('\nmust not run\n')
  })
  it('avoids nested admission inside an already admitted root script', async () => {
    const dir = await directory()
    const binary = join(dir, 'eight76')
    await writeFile(binary, '#!/bin/sh\nexit 99\n')
    await chmod(binary, 0o700)
    const result = await execute(process.execPath, [shim, 'test', 'projects:test', '--', process.execPath, '-e', 'console.log("nested")'], {
      env: { PATH: dir, EIGHT76_HEAVY_ACTIVE: '1' },
    })
    expect(result.stdout.trim()).toBe('nested')
  })
})

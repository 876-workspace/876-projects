import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  detectScopeSupport,
  managedCommandWithExitFile,
  scopedWorkerCommand,
  workerScopeUnit,
} from './processes.js'

describe('offline exit files', () => {
  it.skipIf(process.platform !== 'linux').each([
    [['true'], 0],
    [['sh', '-c', 'exit 3'], 3],
    [['sh', '-c', 'kill -KILL $$'], 137],
  ])('records the status of %j', async (command, code) => {
    const dir = await mkdtemp(join(tmpdir(), 'worker-exit-'))
    try {
      const file = join(dir, 'exit file')
      const [program, ...args] = managedCommandWithExitFile(command, file)
      expect(spawnSync(program!, args).status).toBe(code)
      expect(await readFile(file, 'utf8')).toBe(`${code}\n`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('worker scopes', () => {
  it('uses the system manager for root and the user manager otherwise', () => {
    const exists = (path: string) =>
      ['/run/systemd/system', '/run/user/1000/systemd'].includes(path)
    expect(detectScopeSupport({}, 'linux', 0, exists)).toBe('system')
    expect(
      detectScopeSupport(
        { XDG_RUNTIME_DIR: '/run/user/1000' },
        'linux',
        1000,
        exists
      )
    ).toBe('user')
    // SSH often leaves XDG_RUNTIME_DIR unset; /run/user/<uid>/systemd is enough.
    expect(detectScopeSupport({}, 'linux', 1000, exists)).toBe('user')
    expect(detectScopeSupport({}, 'linux', 1000, () => false)).toBeNull()
    expect(detectScopeSupport({}, 'darwin', 0, exists)).toBeNull()
  })

  it('wraps a worker in its own scope, named after the execution', () => {
    expect(scopedWorkerCommand(['node', 'a'], 'agex_1', 'system')).toEqual([
      'systemd-run',
      '--scope',
      '--quiet',
      '--collect',
      '--unit=eight76-worker-agex_1',
      '-p',
      'OOMPolicy=continue',
      '--',
      'node',
      'a',
    ])
    expect(scopedWorkerCommand(['node'], 'a/b c', 'user')).toContain('--user')
    expect(scopedWorkerCommand(['node'], 'a/b c', 'user')).toContain(
      '--unit=eight76-worker-a-b-c'
    )
  })

  it('caps the scope memory and keeps the worker when the kernel kills one of its builds (PROJ-216)', () => {
    const command = scopedWorkerCommand(['node', 'a'], 'agex_1', 'system', {
      memoryMaxMb: 4161.7,
    })
    expect(
      command.slice(
        command.indexOf('--unit=eight76-worker-agex_1') + 1,
        command.indexOf('--')
      )
    ).toEqual(['-p', 'OOMPolicy=continue', '-p', 'MemoryMax=4161M'])
    expect(
      scopedWorkerCommand(['node'], 'agex_1', 'system', {
        memoryMaxMb: null,
      }).join(' ')
    ).not.toContain('MemoryMax')
  })

  it('names the scope unit the way systemd-run gets it', () => {
    expect(workerScopeUnit('a/b c')).toBe('eight76-worker-a-b-c')
  })

  it('leaves the command alone where no manager can give a scope', () => {
    expect(scopedWorkerCommand(['node', 'a'], 'agex_1', null)).toEqual([
      'node',
      'a',
    ])
  })
})

import { describe, expect, it } from 'vitest'

import {
  detectScopeSupport,
  scopedWorkerCommand,
  workerScopeUnit,
} from './processes.js'

describe('worker scopes', () => {
  it('uses the system manager for root and the user manager otherwise', () => {
    const exists = (path: string) =>
      ['/run/systemd/system', '/run/user/1000/systemd'].includes(path)
    expect(detectScopeSupport({}, 'linux', 0, exists)).toBe('system')
    expect(
      detectScopeSupport({ XDG_RUNTIME_DIR: '/run/user/1000' }, 'linux', 1000, exists)
    ).toBe('user')
    expect(detectScopeSupport({}, 'linux', 1000, exists)).toBeNull()
    expect(detectScopeSupport({}, 'darwin', 0, exists)).toBeNull()
  })

  it('wraps a worker in its own scope, named after the execution', () => {
    expect(scopedWorkerCommand(['node', 'a'], 'agex_1', 'system')).toEqual([
      'systemd-run', '--scope', '--quiet', '--collect', '--unit=eight76-worker-agex_1',
      '-p', 'OOMPolicy=continue', '--', 'node', 'a',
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
    expect(command.slice(command.indexOf('--unit=eight76-worker-agex_1') + 1, command.indexOf('--'))).toEqual([
      '-p', 'OOMPolicy=continue', '-p', 'MemoryMax=4161M',
    ])
    expect(
      scopedWorkerCommand(['node'], 'agex_1', 'system', { memoryMaxMb: null }).join(' ')
    ).not.toContain('MemoryMax')
  })

  it('names the scope unit the way systemd-run gets it', () => {
    expect(workerScopeUnit('a/b c')).toBe('eight76-worker-a-b-c')
  })

  it('leaves the command alone where no manager can give a scope', () => {
    expect(scopedWorkerCommand(['node', 'a'], 'agex_1', null)).toEqual(['node', 'a'])
  })
})

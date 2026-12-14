import { expect, it } from 'vitest'
import {
  detectScopeSupport,
  insideSystemdScope,
  userScopeRuntimeDir,
} from './scope.js'

it('recovers the current user manager without an SSH-provided runtime environment', () => {
  const exists = (candidate: string) => candidate === '/run/user/1234/systemd'
  expect(userScopeRuntimeDir({}, 1234, exists)).toBe('/run/user/1234')
  expect(detectScopeSupport({}, 'linux', 1234, exists)).toBe('user')
  expect(detectScopeSupport({}, 'linux', 1235, exists)).toBeNull()
})

it('does not accept another runtime directory without a manager', () => {
  const exists = (candidate: string) => candidate === '/run/user/1234/systemd'
  expect(
    userScopeRuntimeDir({ XDG_RUNTIME_DIR: '/tmp/missing' }, 1234, exists)
  ).toBe('/run/user/1234')
})

it('detects caller scopes on both cgroup versions and leaves other platforms unchanged', () => {
  expect(
    insideSystemdScope('linux', () => '0::/user.slice/session-24.scope')
  ).toBe(true)
  expect(
    insideSystemdScope(
      'linux',
      () => '10:memory:/slice/test.scope/subgroup\n0::/'
    )
  ).toBe(true)
  expect(
    insideSystemdScope('linux', () => '0::/system.slice/eight76.service')
  ).toBe(false)
  expect(
    insideSystemdScope('darwin', () => {
      throw new Error('must not read')
    })
  ).toBe(false)
})

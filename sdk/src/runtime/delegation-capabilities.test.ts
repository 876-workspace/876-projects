import { describe, expect, it } from 'vitest'

import {
  readRuntimeDelegationCapabilities,
  type RuntimeDelegationCapabilities,
} from './delegation-capabilities.js'

const rex = { kind: 'rex', version: '1.0.1', apiRevision: 31 } as const

describe('readRuntimeDelegationCapabilities', () => {
  it('reports nothing for a missing runtime', () => {
    for (const input of [null, undefined]) {
      const caps = readRuntimeDelegationCapabilities(input)
      expect(caps.supported).toBe(false)
      expect(caps.launch).toBe(false)
      expect(caps.maxRuntimeLimitMs).toBeNull()
    }
  })

  it('reports the process runtime with cancel, runtime limit and admission', () => {
    const caps = readRuntimeDelegationCapabilities({ kind: 'process' })
    expect(caps).toMatchObject({
      supported: true,
      cancel: true,
      maxRuntime: true,
      maxRuntimeLimitMs: 86_400_000,
      memoryCap: true,
      queueAdmission: true,
    })
    expect(caps.restartAttempts).toBe(false)
  })

  it('reports a supported Rex with cancel and maximum runtime', () => {
    expect(readRuntimeDelegationCapabilities(rex)).toMatchObject({
      supported: true,
      launch: true,
      memoryCap: true,
      restartAttempts: true,
      bindingRetry: true,
      cancel: true,
      maxRuntime: true,
      maxRuntimeLimitMs: readRuntimeDelegationCapabilities({ kind: 'process' }).maxRuntimeLimitMs,
      queueAdmission: false,
      followUpMessages: false,
    })
  })

  it.each([
    { ...rex, version: '1.1.0' },
    { ...rex, version: '2.0.0' },
    { ...rex, version: '1.0' },
    { ...rex, apiRevision: 30 },
    { kind: 'rex' },
    { ...rex, healthy: false },
  ])('reports nothing for an unsupported or unhealthy Rex %j', (probe) => {
    expect(readRuntimeDelegationCapabilities(probe).supported).toBe(false)
    expect(readRuntimeDelegationCapabilities(probe).launch).toBe(false)
  })

  it('reports nothing for an unknown runtime kind', () => {
    expect(readRuntimeDelegationCapabilities({ kind: 'tmux' }).supported).toBe(false)
  })

  it('returns a fresh record each call', () => {
    const first = readRuntimeDelegationCapabilities(rex)
    first.cancel = false
    expect(readRuntimeDelegationCapabilities(rex).cancel).toBe(true)
  })

  it('carries no version field', () => {
    const keys = Object.keys(readRuntimeDelegationCapabilities(rex))
    expect(keys.filter((key) => /version|revision/i.test(key))).toEqual([])
    const typed: RuntimeDelegationCapabilities = readRuntimeDelegationCapabilities(rex)
    expect(typed.supported).toBe(true)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'

const { deliveryMod, repository } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  repository: {
    retrieveSessionBySourceRef: vi.fn(),
    retrieveSession: vi.fn(),
    createSession: vi.fn(),
    touchSession: vi.fn(),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../harness-session.repository.js', () => repository)

import {
  completeSession,
  createOrResumeSession,
  resolveTenantSession,
  retrieveSession,
} from '../harness-session.service.js'

const CREATED_AT = 1788400000n

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'hses_1',
    tenantId: 'tnt_1',
    projectId: null,
    repositoryId: null,
    userId: null,
    harnessKey: 'opencode',
    harnessVersion: '1.0.0',
    clientName: 'opencode',
    clientVersion: '1.0.0',
    externalSessionId: null,
    sourceRef: 'opencode:session-1',
    parentSessionId: null,
    status: 'active',
    startedAt: CREATED_AT,
    endedAt: null,
    lastSeenAt: CREATED_AT,
    metadata: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  repository.retrieveSessionBySourceRef.mockResolvedValue(null)
  repository.retrieveSession.mockResolvedValue(null)
})

describe('createOrResumeSession', () => {
  it.each([
    'muse',
    'muse-code',
    'codex',
    'claude-code',
    'gemini-cli',
    'opencode',
  ])(
    'derives a stable presence identity for native %s sessions',
    async (harnessKey) => {
      repository.retrieveSessionBySourceRef.mockResolvedValue(null)
      repository.createSession.mockResolvedValue(sessionRow())
      const result = await createOrResumeSession('org_1', {
        harnessKey,
        externalSessionId: 'native_1',
      })
      expect(result.error).toBeNull()
      const identity = JSON.stringify(['native_1', null, null, null, null])
      const sourceRef = `${harnessKey}:${createHash('sha256').update(identity).digest('hex')}`
      expect(repository.retrieveSessionBySourceRef).toHaveBeenCalledWith(
        'tnt_1',
        sourceRef
      )
      expect(repository.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ sourceRef })
      )
    }
  )

  it('creates a session without a sourceRef', async () => {
    repository.createSession.mockResolvedValue(sessionRow({ sourceRef: null }))
    const result = await createOrResumeSession('org_1', {
      harnessKey: 'opencode',
    })
    expect(result.error).toBeNull()
    expect(result.data?.created).toBe(true)
    expect(result.data?.session.object).toBe('projects.harness-session')
    expect(repository.retrieveSessionBySourceRef).not.toHaveBeenCalled()
    expect(repository.createSession).toHaveBeenCalled()
  })

  it('resumes the existing session for a repeated sourceRef', async () => {
    repository.retrieveSessionBySourceRef.mockResolvedValue(sessionRow())
    repository.touchSession.mockResolvedValue(
      sessionRow({ harnessVersion: '1.0.1' })
    )
    const result = await createOrResumeSession('org_1', {
      harnessKey: 'opencode',
      harnessVersion: '1.0.1',
      sourceRef: 'opencode:session-1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.created).toBe(false)
    expect(result.data?.session.id).toBe('hses_1')
    expect(repository.createSession).not.toHaveBeenCalled()
    expect(repository.touchSession).toHaveBeenCalledWith(
      'hses_1',
      expect.objectContaining({ status: 'active', endedAt: null })
    )
  })

  it('rejects a reused sourceRef with different identity', async () => {
    repository.retrieveSessionBySourceRef.mockResolvedValue(sessionRow())
    const result = await createOrResumeSession('org_1', {
      harnessKey: 'claude-code',
      sourceRef: 'opencode:session-1',
    })
    expect(result.error?.code).toBe('projects/harness-session-source-conflict')
    expect(repository.touchSession).not.toHaveBeenCalled()
    expect(repository.createSession).not.toHaveBeenCalled()
  })

  it('rejects an unknown parent session', async () => {
    repository.retrieveSession.mockResolvedValue(null)
    const result = await createOrResumeSession('org_1', {
      harnessKey: 'opencode',
      parentSessionId: 'hses_missing',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.createSession).not.toHaveBeenCalled()
  })
})

describe('retrieveSession', () => {
  it('returns harness-session-not-found for an unknown session', async () => {
    const result = await retrieveSession('org_1', 'hses_missing')
    expect(result.error?.code).toBe('projects/harness-session-not-found')
  })
})

describe('completeSession', () => {
  it('completes an active session', async () => {
    repository.retrieveSession.mockResolvedValue(sessionRow())
    repository.touchSession.mockResolvedValue(
      sessionRow({ status: 'completed' })
    )
    const result = await completeSession('org_1', 'hses_1')
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('completed')
    expect(repository.touchSession).toHaveBeenCalledWith(
      'hses_1',
      expect.objectContaining({ status: 'completed' })
    )
  })

  it('returns an already-completed session unchanged', async () => {
    repository.retrieveSession.mockResolvedValue(
      sessionRow({ status: 'completed' })
    )
    const result = await completeSession('org_1', 'hses_1')
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('completed')
    expect(repository.touchSession).not.toHaveBeenCalled()
  })
})

describe('resolveTenantSession', () => {
  it('accepts an absent session reference', async () => {
    await expect(resolveTenantSession('tnt_1', null)).resolves.toBeNull()
    await expect(resolveTenantSession('tnt_1', undefined)).resolves.toBeNull()
    expect(repository.retrieveSession).not.toHaveBeenCalled()
  })

  it('accepts a session owned by the tenant', async () => {
    repository.retrieveSession.mockResolvedValue(sessionRow())
    await expect(resolveTenantSession('tnt_1', 'hses_1')).resolves.toBeNull()
  })

  it('rejects a session from another tenant', async () => {
    repository.retrieveSession.mockResolvedValue(null)
    const error = await resolveTenantSession('tnt_1', 'hses_foreign')
    expect(error).toMatchObject({
      code: 'projects/execution-session-invalid',
    })
  })
})

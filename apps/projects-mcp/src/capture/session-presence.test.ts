import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { createCaptureState } from './capture-state'
import { refreshSessionPresence } from './session-presence'
import type { CaptureHookEvent } from './types'

const resume = vi.fn()
const client = { delivery: { captureRuntime: { createOrResumeSession: resume } } } as unknown as ProjectsOperatorClient
const event: CaptureHookEvent = { harness: 'codex', event: 'tool-finish', nativeSessionId: 'native_1', timestamp: 100, metadata: {} }
const state = () => createCaptureState({ organizationId: 'org_1', harness: 'codex', nativeSessionId: 'native_1', projectsHarnessSessionId: 'hses_1', projectId: 'prj_1', sourceRef: 'codex:native_1', startedAt: 1 })
beforeEach(() => {
  resume.mockReset()
  resume.mockResolvedValue({ data: { id: 'hses_1' }, error: null })
})
describe('harness presence', () => {
  it('refreshes on real events independently from archival policy', async () => {
    const current = state()
    current.policy = null
    expect(await refreshSessionPresence(client, current, event, 'user_1', 100)).toEqual({ refreshed: true, error: null })
    expect(resume).toHaveBeenCalledWith('org_1', expect.objectContaining({ projectId: 'prj_1', harnessKey: 'codex', externalSessionId: 'native_1', sourceRef: 'codex:native_1', userId: 'user_1' }))
    expect(current.lastPresenceAt).toBe(100)
  })
  it('limits repeated hooks to one refresh per 20 seconds', async () => {
    const current = state()
    await refreshSessionPresence(client, current, event, undefined, 100)
    await refreshSessionPresence(client, current, event, undefined, 119)
    expect(resume).toHaveBeenCalledTimes(1)
    await refreshSessionPresence(client, current, event, undefined, 120)
    expect(resume).toHaveBeenCalledTimes(2)
  })
  it('does not manufacture live presence during recovery or after session end', async () => {
    const current = state()
    await refreshSessionPresence(client, current, { ...event, metadata: { recovery: true } }, undefined, 100)
    current.sessionEnded = true
    await refreshSessionPresence(client, current, event, undefined, 100)
    expect(resume).not.toHaveBeenCalled()
  })
  it('preserves child identity and lineage', async () => {
    const current = state()
    current.localAgentKey = 'child_1'
    current.parentProjectsHarnessSessionId = 'hses_parent'
    await refreshSessionPresence(client, current, event, undefined, 100)
    expect(resume).toHaveBeenCalledWith('org_1', expect.objectContaining({ externalSessionId: 'native_1:child_1', parentSessionId: 'hses_parent' }))
  })
  it('returns outages without changing the presence timestamp', async () => {
    const current = state()
    const error = { code: 'projects/unavailable', message: 'Unavailable' }
    resume.mockResolvedValue({ data: null, error })
    expect(await refreshSessionPresence(client, current, event, undefined, 100)).toEqual({ refreshed: false, error })
    expect(current.lastPresenceAt).toBeUndefined()
  })
})

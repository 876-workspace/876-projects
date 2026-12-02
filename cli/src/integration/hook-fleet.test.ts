import { buildFleetDigest, type FleetStatus } from '@876/projects'
import { describe, expect, it } from 'vitest'

import type { SessionState } from '@876/projects/agent-session-state'
import type { HookSessionApi } from './hook-client.js'
import {
  FLEET_CHECK_MS,
  FLEET_READ_TIMEOUT_MS,
  fleetDigestText,
  isRootSession,
} from './hook-run.js'

const fleet = (online: boolean): FleetStatus => ({
  object: 'fleet',
  machines: [
    {
      object: 'machine',
      id: 'm1',
      label: 'hz-main',
      role: 'agents',
      online,
      draining: false,
      snapshot: {
        availableMemoryBytes: 3 * 1024 ** 3,
        totalMemoryBytes: 8 * 1024 ** 3,
      },
    } as unknown as FleetStatus['machines'][number],
  ],
  protectedRules: [],
  suspendedRoutes: [],
  accounts: [],
})
const api = (online: () => boolean) =>
  ({
    fleetDigest: async () =>
      buildFleetDigest({ fleet: fleet(online()), claims: [], board: null }),
  }) as unknown as HookSessionApi

describe('fleet digest in hooks', () => {
  it('injects the full digest at session start and stores the cursor', async () => {
    const state = { harness: 'claude-code' } as SessionState
    let saved: SessionState['fleet']
    const text = await fleetDigestText(
      state,
      api(() => true),
      'start',
      async (c) => {
        saved = c
      }
    )
    expect(text).toContain('Fleet (revision ')
    expect(text).toContain('hz-main online')
    expect(saved?.revision).toBeTruthy()
  })

  it('says nothing while the revision has not moved, and only the change when it has', async () => {
    let online = true
    const state = { harness: 'claude-code' } as SessionState
    const save = async (c: NonNullable<SessionState['fleet']>) => {
      state.fleet = c
    }
    await fleetDigestText(
      state,
      api(() => online),
      'start',
      save,
      1_000
    )
    // Inside the check window: no read at all.
    expect(
      await fleetDigestText(
        state,
        api(() => online),
        'prompt',
        save,
        1_000 + 1000
      )
    ).toBe('')
    const later = 1_000 + FLEET_CHECK_MS + 1
    expect(
      await fleetDigestText(
        state,
        api(() => online),
        'prompt',
        save,
        later
      )
    ).toBe('')
    online = false
    const changed = await fleetDigestText(
      state,
      api(() => online),
      'prompt',
      save,
      later + FLEET_CHECK_MS + 1
    )
    expect(changed).toContain('+ hz-main offline')
    expect(changed.split('\n').length).toBeLessThanOrEqual(3)
  })

  it('stays silent for workers and when the server cannot be read', async () => {
    expect(
      isRootSession({ harness: 'x', parentNativeId: 'p' } as SessionState, {})
    ).toBe(false)
    expect(
      isRootSession({ harness: 'x' } as SessionState, {
        PROJECTS_BRIEF_ID: 'brf',
      })
    ).toBe(false)
    const none = { fleetDigest: async () => null } as unknown as HookSessionApi
    expect(
      await fleetDigestText(
        { harness: 'x' } as SessionState,
        none,
        'start',
        async () => {}
      )
    ).toBe('')
  })

  it('returns nothing within the limit when the server is slow', async () => {
    const slow = {
      fleetDigest: () => new Promise(() => {}),
    } as unknown as HookSessionApi
    const started = Date.now()
    expect(
      await fleetDigestText(
        { harness: 'x' } as SessionState,
        slow,
        'prompt',
        async () => {}
      )
    ).toBe('')
    expect(Date.now() - started).toBeLessThan(FLEET_READ_TIMEOUT_MS + 400)
  })
})

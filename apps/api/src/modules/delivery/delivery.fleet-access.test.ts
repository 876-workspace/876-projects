import { describe, expect, it } from 'vitest'
import {
  canSee,
  hiddenAccountRefs,
  redactPrivateMachine,
} from './delivery.fleet-access.js'
import { readingChanged } from './delivery.usage-history.js'

describe('fleet access', () => {
  const mine = { ownerUserId: 'u1', visibility: 'private' }
  const mineInOrg1 = {
    ownerUserId: 'u1',
    visibility: 'private',
    organizationId: 'org_1',
  }
  const otherPrivateInOrg1 = {
    ownerUserId: 'u2',
    visibility: 'private',
    organizationId: 'org_1',
  }
  const otherSharedInOrg1 = {
    ownerUserId: 'u2',
    visibility: 'organization',
    organizationId: 'org_1',
  }
  const otherOrgPrivate = {
    ownerUserId: 'u1',
    visibility: 'private',
    organizationId: 'org_2',
  }
  const otherOrgShared = {
    ownerUserId: 'u2',
    visibility: 'organization',
    organizationId: 'org_2',
  }

  it('shows a private record to its owner only in fleet mode (default and explicit)', () => {
    expect(canSee({ userId: 'u1' }, mine)).toBe(true)
    expect(canSee({ userId: 'u1' }, mine, 'fleet')).toBe(true)
    expect(canSee({ userId: 'u2' }, mine)).toBe(false)
    expect(canSee({ userId: 'u2' }, mine, 'fleet')).toBe(false)
  })

  it('shows an organization record to every member in fleet mode', () => {
    expect(
      canSee({ userId: 'u2' }, { ownerUserId: 'u1', visibility: 'organization' })
    ).toBe(true)
    expect(
      canSee(
        { userId: 'u2', organizationId: 'org_1' },
        otherSharedInOrg1,
        'fleet'
      )
    ).toBe(true)
  })

  it('shows unowned organization-enrolled records to signed-in web users as well as service credentials', () => {
    const orgDaemonRecord = { ownerUserId: null, visibility: 'private' }
    expect(canSee({ userId: 'u1' }, orgDaemonRecord)).toBe(true)
    expect(canSee({ userId: 'u2' }, orgDaemonRecord, 'fleet')).toBe(true)
    expect(canSee({ userId: null }, orgDaemonRecord, 'fleet')).toBe(true)
    expect(canSee(undefined, orgDaemonRecord, 'fleet')).toBe(true)
  })

  it('shows every item owned by an organization member in board mode, including private machines', () => {
    const viewer = { userId: 'u1', organizationId: 'org_1' }
    expect(canSee(viewer, mineInOrg1, 'board')).toBe(true)
    expect(canSee(viewer, otherSharedInOrg1, 'board')).toBe(true)
    expect(canSee(viewer, otherPrivateInOrg1, 'board')).toBe(true)
    expect(canSee({ userId: 'u2' }, mine, 'board')).toBe(true)
    expect(
      canSee(viewer, { ownerUserId: null, visibility: 'private', organizationId: 'org_1' }, 'board')
    ).toBe(true)
  })

  it('denies another organization items in both fleet and board modes', () => {
    const viewer = { userId: 'u1', organizationId: 'org_1' }
    expect(canSee(viewer, otherOrgPrivate, 'fleet')).toBe(false)
    expect(canSee(viewer, otherOrgShared, 'fleet')).toBe(false)
    expect(canSee(viewer, otherOrgPrivate, 'board')).toBe(false)
    expect(canSee(viewer, otherOrgShared, 'board')).toBe(false)
    expect(
      canSee({ userId: null, organizationId: 'org_1' }, otherOrgShared, 'board')
    ).toBe(false)
  })

  it('redacts another member private machine to machineId, generic label, private marker, and runningCount', () => {
    const redactedFromCount = redactPrivateMachine({
      machineId: 'mch_private_bob',
      runningCount: 3,
      // Extra fields that must never leak out of redaction.
      ...({
        label: 'bobs-macbook',
        observedProcesses: [{ pid: 99, harness: 'codex' }],
        requests: [{ state: 'running' }],
        accounts: [{ accountRef: 'secret_ref' }],
      } as Record<string, unknown>),
    })
    expect(redactedFromCount).toEqual({
      machineId: 'mch_private_bob',
      label: 'Private machine',
      private: true,
      runningCount: 3,
    })
    expect(Object.keys(redactedFromCount).sort()).toEqual([
      'label',
      'machineId',
      'private',
      'runningCount',
    ])

    expect(
      redactPrivateMachine({
        machineId: 'mch_from_requests',
        requests: [
          { state: 'running' },
          { state: 'starting' },
          { state: 'reserved' },
          { state: 'recovering' },
          { state: 'queued' },
          { state: 'blocked' },
          { state: 'completed' },
        ],
      })
    ).toEqual({
      machineId: 'mch_from_requests',
      label: 'Private machine',
      private: true,
      runningCount: 4,
    })

    expect(
      redactPrivateMachine({
        id: 'mch_from_agents',
        agents: [{ id: 'a1' }, { id: 'a2' }],
      })
    ).toEqual({
      machineId: 'mch_from_agents',
      label: 'Private machine',
      private: true,
      runningCount: 2,
    })
  })

  it('hides only another user private accounts while keeping unowned and unregistered account refs visible', () => {
    const accounts = [
      { accountRef: 'a', ...mine },
      { accountRef: 'b', ownerUserId: 'u2', visibility: 'private' },
      { accountRef: 'c', ownerUserId: null, visibility: 'private' },
      { accountRef: 'd', ownerUserId: 'u2', visibility: 'organization' },
    ]
    const hiddenForU1 = hiddenAccountRefs({ userId: 'u1' }, accounts)
    expect([...hiddenForU1]).toEqual(['b'])
    expect(hiddenForU1.has('unregistered_ref')).toBe(false)
    expect([...hiddenAccountRefs({ userId: null }, accounts)]).toEqual([])
  })
})

describe('readingChanged', () => {
  const base = { state: 'available', cleared: false, usedPercent: 10, resetsAt: 100n }
  it('records the first reading', () => expect(readingChanged(null, base)).toBe(true))
  it('ignores a move under a point', () =>
    expect(readingChanged(base, { ...base, usedPercent: 10.9 })).toBe(false))
  it('records a point or more', () =>
    expect(readingChanged(base, { ...base, usedPercent: 11 })).toBe(true))
  it('records a state change and a moved reset', () => {
    expect(readingChanged(base, { ...base, state: 'exhausted' })).toBe(true)
    expect(readingChanged(base, { ...base, resetsAt: 200n })).toBe(true)
  })
  it('records a percent that appears or disappears', () =>
    expect(readingChanged(base, { ...base, usedPercent: null })).toBe(true))
})

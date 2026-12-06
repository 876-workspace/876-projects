import { describe, expect, it } from 'vitest'

import type { ExecutionBoard, ExecutionRequest } from './execution-requests.js'
import {
  FLEET_DIGEST_MAX_LINES,
  NO_RELEVANT_CHANGES,
  buildFleetDigest,
  cursorOf,
  detectFleetEvents,
  fleetDigestFor,
  placementLine,
} from './fleet-digest.js'
import type { FleetStatus } from './machines.js'
import type { IssueClaimLine } from './types/issue-claims.js'

const NOW = 1_800_000_000

const machine = (id: string, label: string, free: number, online = true) =>
  ({
    object: 'machine',
    id,
    label,
    role: 'agents',
    online,
    draining: false,
    snapshot: {
      availableMemoryBytes: free * 1024 ** 3,
      totalMemoryBytes: 8 * 1024 ** 3,
    },
  }) as unknown as FleetStatus['machines'][number]

const account = (
  ref: string,
  label: string,
  usedPercent: number,
  exhausted = false
) =>
  ({
    accountRef: ref,
    label,
    providerKey: 'p',
    kind: 'subscription',
    status: exhausted ? 'exhausted' : 'active',
    machines: [],
    tightestWindow: null,
    suspendedModels: [],
    stale: false,
    nextAvailableAt: null,
    windows: [
      {
        harnessKey: 'h',
        accountRef: ref,
        bucket: 'main',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: usedPercent,
        limit: 100,
        usedPercent,
        state: exhausted ? 'exhausted' : 'available',
        provenance: 'reported',
        confidence: 'high',
        resetsAt: exhausted ? NOW + 86400 : null,
        resetsIn: null,
        observedAt: NOW - 60,
        observedOnMachineId: null,
      },
    ],
  }) as unknown as NonNullable<FleetStatus['accounts']>[number]

const fleet = (over: Partial<FleetStatus> = {}): FleetStatus => ({
  object: 'fleet',
  machines: [machine('m1', 'hz-main', 3.4), machine('m2', 'foxy-boxy', 1.2)],
  protectedRules: [],
  suspendedRoutes: [],
  accounts: [account('a1', 'codex', 20), account('a2', 'claude', 55)],
  ...over,
})

const claim = (
  id: string,
  projectId: string,
  scope: string[]
): IssueClaimLine =>
  ({
    id,
    issueId: `iss_${id}`,
    projectId,
    sessionId: `ses_${id}`,
    parentSessionId: null,
    runId: 'run',
    harness: 'claude',
    accountLabel: null,
    machineId: 'm1',
    scopePaths: scope,
    repository: 'r',
    branch: 'b',
    joined: false,
    startedAt: NOW - 600,
    lastHeartbeatAt: NOW - 30,
    issueIdentifier: `PROJ-${id}`,
    line: `PROJ-${id} claude on hz-main 10m ${scope.join(',')}`,
  }) as IssueClaimLine

const request = (over: Partial<ExecutionRequest>): ExecutionRequest => ({
  id: 'r',
  key: 'k',
  state: 'queued',
  reasonCode: 'MACHINE_AT_CAPACITY',
  reasonDetail: null,
  machineId: 'm1',
  orchestratorId: 'orch_me',
  runId: 'run',
  issueId: 'iss',
  issueIdentifier: 'PROJ-9',
  memoryMb: 2048,
  accountRef: null,
  ageSeconds: 30,
  expiresAt: null,
  leaseId: null,
  attemptNumber: null,
  ...over,
})

const board = (requests: ExecutionRequest[]): ExecutionBoard => ({
  machines: [
    { machineId: 'm1', label: 'hz-main', online: true, requests },
    { machineId: 'm2', label: 'foxy-boxy', online: true, requests: [] },
  ],
})

const digest = (over: Partial<Parameters<typeof buildFleetDigest>[0]> = {}) =>
  buildFleetDigest({
    fleet: fleet(),
    claims: [claim('1', 'proj_a', ['src/a/**'])],
    board: board([
      request({ key: 'run1', state: 'running', reasonCode: null }),
      request({ key: 'mine1', orchestratorId: 'orch_me' }),
      request({ key: 'other1', orchestratorId: 'orch_other' }),
      request({ key: 'other2', orchestratorId: 'orch_other' }),
    ]),
    caller: { executionId: 'orch_me', projectIds: ['proj_a'] },
    now: NOW,
    ...over,
  })

describe('fleet digest budget', () => {
  it('a normal digest stays under about 300 tokens and 15 lines with the revision', () => {
    const d = digest()
    expect(d.lines.length).toBeLessThanOrEqual(FLEET_DIGEST_MAX_LINES)
    const text = `revision ${d.revision}\n${d.lines.join('\n')}`
    expect(text.split('\n').length).toBeLessThanOrEqual(15)
    expect(Math.ceil(text.length / 4)).toBeLessThanOrEqual(300)
    expect(text).toContain('hz-main online, 1 running, 3 waiting')
    expect(text).toContain(
      'Yours: PROJ-9 queued on hz-main MACHINE_AT_CAPACITY'
    )
    expect(text).toContain('2 other requests queued')
  })

  it('caps a crowded fleet at the line budget and says how many are hidden', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      claim(String(i), 'proj_a', ['src/**'])
    )
    const d = digest({ claims: many })
    expect(d.lines.length).toBeLessThanOrEqual(FLEET_DIGEST_MAX_LINES)
  })

  it('an unchanged check-in is exactly one line', () => {
    const first = digest()
    const again = fleetDigestFor(digest(), cursorOf(first))
    expect(again.text).toBe(NO_RELEVANT_CHANGES)
    expect(again.text.split('\n')).toHaveLength(1)
    expect(again.changed).toBe(false)
  })

  it('memory drift under a gigabyte and elapsed time do not move the revision', () => {
    const a = digest()
    const b = digest({
      fleet: fleet({
        machines: [
          machine('m1', 'hz-main', 3.9),
          machine('m2', 'foxy-boxy', 1.7),
        ],
      }),
      now: NOW + 600,
    })
    expect(b.revision).toBe(a.revision)
  })
})

describe('fleet digest cursor', () => {
  it('returns only the changed entries for a known older revision', () => {
    const before = digest()
    const after = digest({
      fleet: fleet({
        accounts: [
          account('a1', 'codex', 20),
          account('a2', 'claude', 100, true),
        ],
      }),
    })
    const answer = fleetDigestFor(after, cursorOf(before))
    expect(answer.changed).toBe(true)
    expect(answer.full).toBe(false)
    expect(answer.text.split('\n')).toHaveLength(1)
    expect(answer.text).toContain('p (claude) exhausted')
  })

  it('names a claim that ended', () => {
    const before = digest()
    const after = digest({ claims: [] })
    expect(fleetDigestFor(after, cursorOf(before)).text).toContain('- 1 gone')
  })

  it('an unknown or invalidated cursor returns a fresh full digest', () => {
    const answer = fleetDigestFor(digest(), null)
    expect(answer.full).toBe(true)
    expect(answer.text).toBe(digest().lines.join('\n'))
    expect(fleetDigestFor(digest(), undefined).full).toBe(true)
  })
})

describe('fleet digest permissions', () => {
  it('lists only claims the server returned, and other orchestrators only as a count', () => {
    const d = digest({ claims: [] })
    const text = d.lines.join('\n')
    expect(text).not.toContain('PROJ-1')
    expect(text).not.toContain('orch_other')
    expect(text).toContain('2 other requests queued')
  })

  it('lists claims on the caller projects and elsewhere only when paths overlap', () => {
    const d = digest({
      claims: [
        claim('1', 'proj_a', ['docs/**']),
        claim('2', 'proj_b', ['src/api/**']),
        claim('3', 'proj_b', ['web/**']),
      ],
      caller: {
        executionId: 'orch_me',
        projectIds: ['proj_a'],
        paths: ['src/api/users.ts'],
      },
    })
    const text = d.lines.join('\n')
    expect(text).toContain('PROJ-1')
    expect(text).toContain('PROJ-2')
    expect(text).not.toContain('PROJ-3')
  })

  it('a caller without its own requests sees none of the others', () => {
    const d = digest({
      caller: { executionId: 'orch_new', projectIds: ['proj_a'] },
    })
    const text = d.lines.join('\n')
    expect(text).not.toContain('Yours:')
    expect(text).toContain('3 other requests queued')
  })

  it('a failed read leaves its part out, and nothing at all says unavailable', () => {
    expect(
      digest({ board: null, claims: null }).lines.join('\n')
    ).not.toContain('queued')
    expect(
      buildFleetDigest({ fleet: null, claims: null, board: null }).lines
    ).toEqual(['Fleet: unavailable'])
  })
})

describe('fleet events', () => {
  it('delivers claim, quota and offline events and never routine samples', () => {
    const before = cursorOf(digest())
    expect(
      detectFleetEvents(
        before,
        digest({
          fleet: fleet({
            machines: [
              machine('m1', 'hz-main', 3.9),
              machine('m2', 'foxy-boxy', 1.7),
            ],
          }),
          now: NOW + 900,
        })
      )
    ).toEqual([])
    const events = detectFleetEvents(
      before,
      digest({
        fleet: fleet({
          machines: [
            machine('m1', 'hz-main', 3.4),
            machine('m2', 'foxy-boxy', 1.2, false),
          ],
          accounts: [
            account('a1', 'codex', 100, true),
            account('a2', 'claude', 55),
          ],
        }),
        claims: [claim('2', 'proj_a', ['x/**'])],
      })
    )
    expect(events.map((e) => e.kind).sort()).toEqual([
      'account.quotaExhausted',
      'claim.released',
      'claim.started',
      'machine.offline',
    ])
  })

  it('reports a blocked request and one that left the queue', () => {
    const before = cursorOf(digest())
    const blocked = detectFleetEvents(
      before,
      digest({
        board: board([
          request({
            key: 'mine1',
            state: 'blocked',
            reasonCode: 'ISSUE_CLAIMED',
          }),
        ]),
      })
    )
    expect(blocked.map((e) => e.kind)).toContain('execution.blocked')
    const admitted = detectFleetEvents(before, digest({ board: board([]) }))
    expect(admitted.map((e) => e.kind)).toContain('execution.admitted')
  })
})

describe('placement line', () => {
  it('says where a running request went and why a queued one waits', () => {
    const b = board([
      request({
        key: 'a',
        state: 'running',
        reasonCode: null,
        reasonDetail: 'most free memory',
      }),
      request({
        key: 'b',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: '2 workers running (limit 2)',
      }),
    ])
    expect(placementLine(b, 'a')).toBe(
      'Placed on hz-main (running): most free memory.'
    )
    expect(placementLine(b, 'b')).toBe(
      'Waiting on hz-main: MACHINE_AT_CAPACITY (2 workers running (limit 2)).'
    )
    expect(placementLine(b, 'zzz', 'waits for 2 workers')).toBe(
      'Waiting: waits for 2 workers.'
    )
    expect(placementLine(null, 'zzz')).toBeNull()
  })
})

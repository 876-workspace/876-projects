import { describe, expect, it } from 'vitest'
import {
  OFFLINE_WARN_AFTER_SECONDS,
  ancestorsFromHolders,
  canReleaseEarly,
  decidePath,
  redactHolder,
  type PathCaller,
  type PathHolder,
} from './path-claims.js'
import { scopesOverlap } from './path-claims.js'

describe('scopesOverlap', () => {
  it('overlaps when one directory contains the other', () => {
    expect(scopesOverlap(['apps/api/**'], ['apps/api/src/a.ts'])).toBe(true)
    expect(scopesOverlap(['apps/api/src/a.ts'], ['apps/api/**'])).toBe(true)
    expect(scopesOverlap(['sdk/src/**'], ['sdk/src/**'])).toBe(true)
  })
  it('does not overlap disjoint directories', () => {
    expect(scopesOverlap(['apps/api/**'], ['sdk/**', 'cli/src/*.ts'])).toBe(
      false
    )
    expect(scopesOverlap(['apps/api/src/a/**'], ['apps/api/src/b/**'])).toBe(
      false
    )
  })
  it('treats a root wildcard as overlapping everything', () => {
    expect(scopesOverlap(['**'], ['sdk/src/a.ts'])).toBe(true)
  })
  it('lets an empty scope overlap nothing', () => {
    expect(scopesOverlap([], ['**'])).toBe(false)
    expect(scopesOverlap(['**'], [])).toBe(false)
    expect(scopesOverlap([' '], ['a/**'])).toBe(false)
  })
})

const NOW = 2_000_000
const holder = (patch: Partial<PathHolder> = {}): PathHolder => ({
  kind: 'issue',
  issueIdentifier: 'PROJ-7',
  executionId: 'ex_other',
  parentExecutionId: null,
  runId: 'run_other',
  ownerUserId: 'user_b',
  ownerName: 'Bea',
  harness: 'codex',
  accountLabel: 'codex-2',
  machineId: 'foxy-boxy',
  machineLabel: 'foxy-boxy',
  machinePrivate: false,
  checkout: null,
  repository: 'github.com/acme/repo',
  branch: 'main',
  paths: ['apps/api/**'],
  startedAt: NOW - 600,
  lastSeenAt: NOW - 10,
  ...patch,
})
const caller = (patch: Partial<PathCaller> = {}): PathCaller => ({
  userId: 'user_a',
  executionId: 'ex_me',
  ancestorExecutionIds: [],
  runId: 'run_me',
  machineId: 'hz-main',
  checkout: 'chk_me',
  hasClaim: true,
  ...patch,
})
const check = (
  holders: PathHolder[],
  options: { branch?: string | null; caller?: Partial<PathCaller>; ownScope?: string[]; path?: string } = {}
) =>
  decidePath({
    path: options.path ?? 'apps/api/src/a.ts',
    repository: 'github.com/acme/repo',
    branch: options.branch === undefined ? 'main' : options.branch,
    caller: caller(options.caller),
    holders,
    ownScope: options.ownScope ?? [],
    now: NOW,
  })

describe('decidePath', () => {
  it('allows a path nobody holds and extends the caller claim for it', () => {
    expect(check([holder({ paths: ['sdk/**'] })]).decision).toBe('extend')
    expect(check([holder({ paths: ['sdk/**'] })], { caller: { hasClaim: false } }).decision).toBe('allow')
  })
  it('allows without extending a path the caller claim already covers', () => {
    expect(check([], { ownScope: ['apps/api/**'] }).decision).toBe('allow')
  })
  it('blocks a held path on the same branch with one line naming the Issue and the choices', () => {
    const verdict = check([holder()])
    expect(verdict.decision).toBe('block')
    expect(verdict.line).toContain('PROJ-7')
    expect(verdict.line).toContain('eight76 wait --issue PROJ-7')
    expect(verdict.line).not.toContain('\n')
  })
  it('only warns for a holder on a different branch', () => {
    const verdict = check([holder({ branch: 'feature/x' })])
    expect(verdict.decision).toBe('extend')
    expect(verdict.warnings).toHaveLength(1)
    expect(verdict.line).toMatch(/^Warning:/)
  })
  it('never blocks on the caller own claim, its orchestrator, or its own checkout', () => {
    expect(check([holder({ executionId: 'ex_me' })]).decision).toBe('extend')
    expect(check([holder({ executionId: 'ex_boss' })], { caller: { ancestorExecutionIds: ['ex_boss'] } }).decision).toBe('extend')
    const mine = holder({ kind: 'uncommitted', issueIdentifier: null, executionId: null, machineId: 'hz-main', checkout: 'chk_me' })
    expect(check([mine]).decision).toBe('extend')
  })
  it('blocks on another checkout of the same machine', () => {
    const other = holder({ kind: 'uncommitted', issueIdentifier: null, executionId: null, machineId: 'hz-main', checkout: 'chk_other' })
    expect(check([other]).decision).toBe('block')
  })
  it('shows an offline machine last seen, blocks within 24 hours and only warns after', () => {
    const uncommitted = (age: number) =>
      holder({ kind: 'uncommitted', issueIdentifier: null, executionId: null, checkout: 'chk_x', lastSeenAt: NOW - age })
    const within = check([uncommitted(3 * 3600)])
    expect(within.decision).toBe('block')
    expect(within.line).toContain('last seen 3h ago')
    const after = check([uncommitted(OFFLINE_WARN_AFTER_SECONDS + 60)])
    expect(after.decision).toBe('extend')
    expect(after.warnings).toHaveLength(1)
    expect(after.line).toMatch(/^Warning:.*last seen 24h ago/)
  })
  it('does not downgrade an offline Issue claim, only uncommitted work', () => {
    expect(check([holder({ lastSeenAt: NOW - 3 * 86400 })]).decision).toBe('block')
  })
})

describe('what a teammate sees', () => {
  it('shows the Issue, holder name, repository, branch, paths and age, not account or machine', () => {
    const verdict = check([holder({ machinePrivate: true })])
    expect(verdict.holder).toMatchObject({
      issue: 'PROJ-7',
      holder: 'Bea',
      repository: 'github.com/acme/repo',
      branch: 'main',
      paths: ['apps/api/**'],
      ageSeconds: 600,
      privateMachine: true,
    })
    expect(verdict.holder).not.toHaveProperty('machine')
    expect(verdict.holder).not.toHaveProperty('account')
    expect(JSON.stringify(verdict)).not.toContain('foxy-boxy')
    expect(JSON.stringify(verdict)).not.toContain('codex-2')
    expect(verdict.line).toContain('private machine')
  })
  it('shows the machine and account to the holder own user', () => {
    const verdict = check([holder({ ownerUserId: 'user_a', ownerName: 'Ann' })])
    expect(verdict.holder).toMatchObject({ machine: 'foxy-boxy', account: 'codex-2', privateMachine: false })
  })
  it('redacts other people holders for the daemon index', () => {
    const redacted = redactHolder(holder({ machinePrivate: true }), 'user_a')
    expect(redacted).toMatchObject({ ownerUserId: null, accountLabel: null, machineId: null, harness: null, ownerName: 'Bea', machinePrivate: true })
    const own = holder({ ownerUserId: 'user_a' })
    expect(redactHolder(own, 'user_a')).toEqual(own)
  })
})

describe('canReleaseEarly', () => {
  it('allows the work owner or a project admin only', () => {
    expect(canReleaseEarly({ actorUserId: 'u1', actorIsProjectAdmin: false, holderUserId: 'u1' })).toBe(true)
    expect(canReleaseEarly({ actorUserId: 'u2', actorIsProjectAdmin: true, holderUserId: 'u1' })).toBe(true)
    expect(canReleaseEarly({ actorUserId: 'u2', actorIsProjectAdmin: false, holderUserId: 'u1' })).toBe(false)
    expect(canReleaseEarly({ actorUserId: null, actorIsProjectAdmin: false, holderUserId: null })).toBe(false)
  })
})

describe('ancestorsFromHolders', () => {
  it('follows parent links across claims', () => {
    const holders = [
      holder({ executionId: 'ex_w', parentExecutionId: 'ex_o' }),
      holder({ executionId: 'ex_o', parentExecutionId: 'ex_root' }),
    ]
    expect(ancestorsFromHolders('ex_w', holders)).toEqual(['ex_o', 'ex_root'])
    expect(ancestorsFromHolders(null, holders)).toEqual([])
    expect(
      ancestorsFromHolders('ex_a', [
        holder({ executionId: 'ex_a', parentExecutionId: 'ex_b' }),
        holder({ executionId: 'ex_b', parentExecutionId: 'ex_a' }),
      ])
    ).toEqual(['ex_b', 'ex_a'])
  })
})

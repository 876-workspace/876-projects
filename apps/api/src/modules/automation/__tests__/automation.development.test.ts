import { describe, expect, it } from 'vitest'
import {
  finalPullRequestGate,
  forwardOnlyGuard,
  isNoAction,
  precedenceRank,
  selectDevelopmentRule,
  tierAllowsTrigger,
  validateDevelopmentConditions,
  type DevelopmentEventFacts,
  type DevelopmentRuleInput,
} from '../automation.development.js'

const facts: DevelopmentEventFacts = {
  trigger: 'development.pull-request.merged',
  projectId: 'prj_1',
  teamId: 'team_1',
  repositoryId: 'repo_1',
  targetBranch: 'release/1.0',
  sourceBranch: 'proj-1-x',
  draft: false,
}
let seq = 0
const rule = (
  overrides: Partial<DevelopmentRuleInput> = {}
): DevelopmentRuleInput => ({
  id: `rule_${++seq}`,
  projectId: null,
  teamId: null,
  enabled: true,
  mode: 'active',
  priority: 0,
  createdAt: seq,
  trigger: 'development.pull-request.merged',
  developmentConditions: {},
  actions: [{ type: 'set-field' }],
  ...overrides,
})

describe('rule selection precedence', () => {
  it('orders project+exact, project+regex, team+branch, project, team, workspace', () => {
    const rules = [
      rule({ id: 'workspace' }),
      rule({ id: 'team', teamId: 'team_1' }),
      rule({ id: 'project', projectId: 'prj_1' }),
      rule({
        id: 'team-branch',
        teamId: 'team_1',
        developmentConditions: {
          targetBranch: { type: 'exact', value: 'release/1.0' },
        },
      }),
      rule({
        id: 'project-regex',
        projectId: 'prj_1',
        developmentConditions: {
          targetBranch: { type: 'regex', value: 'release/.*' },
        },
      }),
      rule({
        id: 'project-exact',
        projectId: 'prj_1',
        developmentConditions: {
          targetBranch: { type: 'exact', value: 'release/1.0' },
        },
      }),
    ]
    const order: string[] = []
    let remaining = rules
    while (remaining.length) {
      const selection = selectDevelopmentRule(remaining, facts, 'active')
      order.push(selection.selected!.id)
      remaining = remaining.filter((r) => r.id !== selection.selected!.id)
    }
    expect(order).toEqual([
      'project-exact',
      'project-regex',
      'team-branch',
      'project',
      'team',
      'workspace',
    ])
  })

  it('breaks ties by priority then age and reports candidates and a reason', () => {
    const older = rule({ id: 'older' })
    const urgent = rule({ id: 'urgent', priority: 5 })
    const selection = selectDevelopmentRule([older, urgent], facts, 'active')
    expect(selection.selected?.id).toBe('urgent')
    expect(selection.reason).toContain('workspace')
    expect(selection.candidates.map((c) => c.ruleId).sort()).toEqual([
      'older',
      'urgent',
    ])
  })

  it('ignores other scopes, disabled rules, unmet conditions and the other mode', () => {
    const selection = selectDevelopmentRule(
      [
        rule({ id: 'other-project', projectId: 'prj_2' }),
        rule({ id: 'disabled', enabled: false }),
        rule({
          id: 'miss',
          developmentConditions: {
            targetBranch: { type: 'exact', value: 'main' },
          },
        }),
        rule({ id: 'shadow', mode: 'shadow' }),
      ],
      facts,
      'active'
    )
    expect(selection.selected).toBeNull()
    expect(selection.reason).toBe('no-matching-rule')
    expect(
      selectDevelopmentRule(
        [rule({ id: 'shadow', mode: 'shadow' })],
        facts,
        'shadow'
      ).selected?.id
    ).toBe('shadow')
  })

  it('lets a no-action rule win by precedence over a lower-precedence rule', () => {
    const quiet = rule({
      id: 'quiet',
      projectId: 'prj_1',
      actions: [{ type: 'no-action' }],
    })
    const broad = rule({ id: 'broad' })
    const selected = selectDevelopmentRule(
      [broad, quiet],
      facts,
      'active'
    ).selected!
    expect(selected.id).toBe('quiet')
    expect(isNoAction(selected)).toBe(true)
  })

  it('matches draft, repository and source conditions', () => {
    const matching = rule({
      developmentConditions: {
        draft: false,
        repositoryId: 'repo_1',
        sourceBranch: { type: 'regex', value: 'proj-.*' },
      },
    })
    expect(selectDevelopmentRule([matching], facts, 'active').selected).toBe(
      matching
    )
    expect(
      selectDevelopmentRule([matching], { ...facts, draft: true }, 'active')
        .selected
    ).toBeNull()
    expect(precedenceRank(rule({ projectId: 'prj_9' }), facts)).toBeNull()
  })
})

describe('validateDevelopmentConditions', () => {
  it('rejects dangerous regexes at save and accepts exact branches', () => {
    expect(
      validateDevelopmentConditions({
        targetBranch: { type: 'regex', value: '(a+)+' },
      })
    ).toMatchObject({ ok: false, field: 'targetBranch' })
    expect(
      validateDevelopmentConditions({
        sourceBranch: { type: 'regex', value: 'feature/.*' },
      })
    ).toEqual({ ok: true })
    expect(
      validateDevelopmentConditions({
        targetBranch: { type: 'exact', value: 'main' },
      })
    ).toEqual({ ok: true })
  })
})

describe('forward-only guard', () => {
  it('moves forward only, by category order', () => {
    expect(forwardOnlyGuard('backlog', 'started')).toEqual({ ok: true })
    expect(forwardOnlyGuard('unstarted', 'completed')).toEqual({ ok: true })
    expect(forwardOnlyGuard('started', 'started').ok).toBe(false)
    expect(forwardOnlyGuard('completed', 'started').ok).toBe(false)
    expect(forwardOnlyGuard('started', 'unstarted').ok).toBe(false)
  })
  it('never moves a canceled Issue and never targets canceled', () => {
    expect(forwardOnlyGuard('canceled', 'completed')).toEqual({
      ok: false,
      reason: 'issue-canceled',
    })
    expect(forwardOnlyGuard('started', 'canceled')).toEqual({
      ok: false,
      reason: 'target-canceled',
    })
  })
})

describe('final-PR gate', () => {
  const merged = { id: 'pr_a', tier: 'closing', state: 'merged' }
  const openClosing = { id: 'pr_b', tier: 'closing', state: 'open' }
  it('blocks while another closing PR is open (A merges first)', () => {
    expect(finalPullRequestGate('pr_a', [merged, openClosing]).ok).toBe(false)
  })
  it('ignores closed-unmerged, non-closing and relation PRs', () => {
    expect(
      finalPullRequestGate('pr_a', [
        merged,
        { id: 'pr_c', tier: 'closing', state: 'closed' },
        { id: 'pr_d', tier: 'non-closing', state: 'open' },
        { id: 'pr_e', tier: 'relation', state: 'open' },
      ])
    ).toEqual({ ok: true })
  })
})

describe('tier gating', () => {
  it('lets relation never automate and non-closing never complete', () => {
    expect(
      tierAllowsTrigger('closing', 'development.pull-request.merged').ok
    ).toBe(true)
    expect(
      tierAllowsTrigger('non-closing', 'development.pull-request.merged')
    ).toEqual({ ok: false, reason: 'tier-non-closing' })
    expect(
      tierAllowsTrigger('non-closing', 'development.pull-request.opened').ok
    ).toBe(true)
    expect(
      tierAllowsTrigger('relation', 'development.pull-request.opened').ok
    ).toBe(false)
    expect(tierAllowsTrigger(null, 'development.pull-request.opened').ok).toBe(
      false
    )
  })
})

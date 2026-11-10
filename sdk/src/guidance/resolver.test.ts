import { describe, expect, it } from 'vitest'
import {
  guidanceApplicabilitySchema,
  guidanceResolveInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance.js'
import { systemGuidanceSeed } from './seed.js'
import {
  guidanceScopeRank,
  resolveGuidance,
  selectGuidanceWinner,
  targetGuidance,
  type GuidanceModelIdentity,
} from './resolver.js'
import { guidanceBodyDigest } from './digest.js'

const entries = systemGuidanceSeed.map((s, i) => ({
  artifact: {
    ...s.artifact,
    id: `g${i}`,
    status: 'published' as const,
    managedBy: 'seed' as const,
    stableRevisionId: `r${i}`,
    canaryRevisionId: null,
    createdAt: 1,
    updatedAt: 1,
  },
  revision: {
    ...s.revision,
    id: `r${i}`,
    guidanceId: `g${i}`,
    revision: 1,
    checksum: guidanceBodyDigest(s.revision.bodyMarkdown),
    source: 'seed' as const,
    createdByUserId: null,
    createdAt: 1,
  },
}))
const resolve = (
  input: Parameters<typeof guidanceResolveInputSchema.parse>[0]
) => resolveGuidance(entries, guidanceResolveInputSchema.parse(input))
describe('published guidance resolution', () => {
  it('offers current session and unit guidance without presence requirements', () => {
    const result = resolve({ harnessKey: 'codex', repoContract: 'current' })
    expect(result.required).toEqual([])
    expect(result.optional.map((g) => g.slug).sort()).toEqual([
      'projects-core',
      'projects/agent-defaults',
      'projects/cards/delegation',
      'projects/cards/finish',
      'projects/cards/planning',
      'projects/cards/where-work-goes',
      'projects/delegation',
      'projects/orchestrator-defaults',
      'projects/planning-exhibits',
      'projects/progressive-docs',
      'projects/worker-defaults',
      'projects/workflows',
    ])
    expect(result.recommended.map((g) => g.slug).sort()).toEqual([
      'harnesses/codex/goal',
      'preferences/brief-detail',
      'preferences/phase-naming',
      'preferences/titles',
      'preferences/writing-style',
      'templates/brief',
      'templates/brief-small',
      'templates/decision',
      'templates/plan',
      'templates/report-design',
      'templates/report-implementation',
      'templates/report-orchestration',
      'templates/report-plan',
      'templates/report-research',
      'templates/report-review',
      'templates/report-verification',
      'templates/runbook',
      'templates/shared-rules',
    ])
    expect(result.warnings).toEqual([])
  })
  it('draft revisions cannot be selected even when a caller requests catalog', () => {
    expect(
      resolveGuidance(
        entries.map((e) => ({
          ...e,
          artifact: { ...e.artifact, status: 'draft' },
        })),
        guidanceResolveInputSchema.parse({ mode: 'catalog' })
      ).required
    ).toEqual([])
  })
  it('returns unknown identity and stale-contract warnings without hard gates', () => {
    const result = resolve({ repoContract: 'missing', bundledCoreVersion: 0 })
    expect(result.harnessUnknown).toBe(true)
    expect(result.warnings.map((w) => w.code)).toEqual([
      'MCP_INSTRUCTIONS_STALE',
      'REPO_CONTRACT_STALE',
    ])
  })
  it('enforces UTF-8 byte bounds and card word budgets', () => {
    const input = systemGuidanceSeed[0]!.revision
    expect(
      guidanceRevisionInputSchema.safeParse({
        ...input,
        bodyMarkdown: '😀'.repeat(32769),
      }).success
    ).toBe(false)
    expect(
      guidanceRevisionInputSchema.safeParse({
        ...input,
        card: { summary: 'word '.repeat(121), rules: [] },
      }).success
    ).toBe(false)
  })
  it('returns the organization default preference with narrower scopes overriding it', () => {
    const base = entries.find((e) => e.artifact.kind === 'preference')!
    expect(base.artifact.scopeType).toBe('organization')
    const scoped = (
      id: string,
      scopeType: 'organization' | 'project',
      scopeId: string,
      organizationId: string
    ) => ({
      artifact: {
        ...base.artifact,
        id,
        scopeType,
        scopeId,
        organizationId,
        stableRevisionId: `r-${id}`,
      },
      revision: { ...base.revision, id: `r-${id}`, guidanceId: id },
    })
    const all = [
      ...entries,
      scoped('org-a', 'organization', 'org_a', 'org_a'),
      scoped('proj-a', 'project', 'proj_a', 'org_a'),
    ]
    const input = guidanceResolveInputSchema.parse({ harnessKey: 'codex' })
    const winner = (scopes: Parameters<typeof resolveGuidance>[2]) =>
      resolveGuidance(all, input, scopes)
        .recommended.filter((g) => g.slug === 'preferences/phase-naming')
        .map((g) => g.guidanceId)
    expect(winner({})).toEqual([base.artifact.id])
    expect(winner({ organizationId: 'org_b', projectId: 'proj_b' })).toEqual([
      base.artifact.id,
    ])
    expect(winner({ organizationId: 'org_a' })).toEqual(['org-a'])
    expect(winner({ organizationId: 'org_a', projectId: 'proj_a' })).toEqual([
      'proj-a',
    ])
    const def = resolveGuidance(entries, input).recommended.find(
      (g) => g.slug === 'preferences/phase-naming'
    )!
    expect(def.card.rules.join(' ')).toContain('Phase 1')
    expect(def.card.rules.join(' ')).toContain('M1')
  })
})

describe('scoped guidance resolution', () => {
  const entry = (
    id: string,
    artifact: Partial<(typeof entries)[number]['artifact']>,
    applicability: Partial<
      (typeof entries)[number]['revision']['applicability']
    > = {}
  ) => {
    const base = entries.find((e) => e.artifact.slug === 'projects-core')!
    return {
      artifact: {
        ...base.artifact,
        id,
        slug: 'rules/api',
        kind: 'rule' as const,
        stableRevisionId: `${id}_r`,
        ...artifact,
      },
      revision: {
        ...base.revision,
        id: `${id}_r`,
        guidanceId: id,
        enforcement: 'recommended' as const,
        applicability: { ...base.revision.applicability, ...applicability },
      },
    }
  }
  const orgRule = (id: string, organizationId: string, extra = {}) =>
    entry(id, {
      scopeType: 'organization',
      scopeId: organizationId,
      organizationId,
      ...extra,
    })
  const projectRule = (id: string, extra = {}) =>
    entry(id, {
      scopeType: 'project',
      scopeId: 'prj_1',
      organizationId: 'org_a',
      ...extra,
    })
  const teamRule = (id: string, teamId: string) =>
    entry(id, { scopeType: 'team', scopeId: teamId, organizationId: 'org_a' })
  const parsed = (input = {}) =>
    guidanceResolveInputSchema.parse({ repoContract: 'current', ...input })
  const ids = (
    list: Parameters<typeof resolveGuidance>[0],
    scopes: Parameters<typeof resolveGuidance>[2],
    input = {}
  ) => {
    const result = resolveGuidance(list, parsed(input), scopes)
    return [...result.required, ...result.recommended, ...result.optional]
      .filter(
        (g) => g.slug.startsWith('rules/') || g.slug.startsWith('skills/')
      )
      .map((g) => g.guidanceId)
  }
  const org = { organizationId: 'org_a' }

  it('never returns another organization’s guidance', () => {
    const list = [orgRule('b', 'org_b')]
    expect(ids(list, org)).toEqual([])
    expect(ids(list, org, { mode: 'catalog' })).toEqual([])
  })
  it('lets a project rule override an organization rule', () => {
    expect(
      ids([orgRule('o', 'org_a'), projectRule('p')], {
        ...org,
        projectId: 'prj_1',
      })
    ).toEqual(['p'])
  })
  it('lets a locked organization rule beat a project rule', () => {
    expect(
      ids(
        [
          orgRule('o', 'org_a', { slug: 'rules/privacy', locked: true }),
          projectRule('p', { slug: 'rules/privacy' }),
        ],
        { ...org, projectId: 'prj_1' }
      )
    ).toEqual(['o'])
  })
  it('applies team rules only for listed teams, lead team first', () => {
    const list = [teamRule('other', 't_other'), teamRule('lead', 't_lead')]
    expect(ids(list, org)).toEqual([])
    expect(ids(list, { ...org, teamIds: ['t_lead', 't_other'] })).toEqual([
      'lead',
    ])
  })
  it('returns a project skill with its description', () => {
    const result = resolveGuidance(
      [
        projectRule('s', {
          slug: 'skills/deploy',
          kind: 'skill',
          description: 'Deploy safely',
        }),
      ],
      parsed(),
      { ...org, projectId: 'prj_1' }
    )
    expect(result.recommended[0]).toMatchObject({
      kind: 'skill',
      description: 'Deploy safely',
    })
  })
  it('filters by path outside catalog mode', () => {
    const list = [entry('x', {}, { paths: ['apps/billing-api/**'] })]
    expect(ids(list, {}, { paths: ['apps/billing-api/src/x.ts'] })).toEqual([
      'x',
    ])
    expect(ids(list, {}, { paths: ['apps/web/a.ts'] })).toEqual([])
    expect(ids(list, {})).toEqual(['x'])
    expect(
      ids(list, {}, { paths: ['apps/web/a.ts'], mode: 'catalog' })
    ).toEqual(['x'])
  })
  it('ignores project guidance without a project', () => {
    expect(ids([projectRule('p')], org)).toEqual([])
  })
  it('keeps the seeded preference until a project overrides it', () => {
    const slug = 'preferences/phase-naming'
    const override = projectRule('pref', { slug, kind: 'preference' })
    const recommended = (scopes: Parameters<typeof resolveGuidance>[2]) =>
      resolveGuidance([...entries, override], parsed(), scopes)
        .recommended.filter((g) => g.slug === slug)
        .map((g) => g.scopeType)
    expect(recommended(org)).toEqual(['organization'])
    expect(recommended({ ...org, projectId: 'prj_1' })).toEqual(['project'])
  })
  it('exposes the rank and winner helpers', () => {
    const scopes = { ...org, teamIds: ['t1'], projectId: 'prj_1' }
    const o = orgRule('o', 'org_a').artifact
    const p = projectRule('p').artifact
    expect(guidanceScopeRank(o, scopes)).toBe(2)
    expect(guidanceScopeRank(teamRule('t', 't1').artifact, scopes)).toBe(3)
    expect(guidanceScopeRank(p, scopes)).toBe(4)
    expect(selectGuidanceWinner([o, p], scopes)?.id).toBe('p')
    expect(selectGuidanceWinner([orgRule('b', 'org_b').artifact], scopes)).toBe(
      null
    )
  })
  it('matches troubleshooting guidance by toolName and errorCode', () => {
    const troubleshooting = entry(
      'ts_1',
      { slug: 'troubleshooting/issue-create', kind: 'troubleshooting' },
      {
        tools: ['issue_create'],
        errorCodes: ['projects/invalid-request'],
      }
    )
    expect(
      resolveGuidance([troubleshooting], parsed(), org).recommended
    ).toEqual([])
    expect(
      resolveGuidance(
        [troubleshooting],
        parsed({
          toolName: 'issue_get',
          errorCode: 'projects/invalid-request',
        }),
        org
      ).recommended
    ).toEqual([])
    expect(
      resolveGuidance(
        [troubleshooting],
        parsed({
          toolName: 'issue_create',
          errorCode: 'projects/invalid-request',
        }),
        org
      ).recommended.map((g) => g.slug)
    ).toEqual(['troubleshooting/issue-create'])
  })
  it('resolves seeded troubleshooting artifacts by matching tool and error code', () => {
    expect(
      resolve({
        toolName: 'delegate',
        errorCode: 'projects/route-suspended',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/route-suspended')
    expect(
      resolve({
        toolName: 'delegate',
        errorCode: 'projects/workspace-not-installed',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/delegate-environment')
    expect(
      resolve({
        toolName: 'brief_context',
        errorCode: 'projects/brief-attempt-conflict',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/brief-attempts')
    expect(
      resolve({
        toolName: 'delegation_cancel',
        errorCode: 'projects/not-process-owner',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/process-ownership')
  })
  it('labels extension-sourced entries and never allows mandatory enforcement', () => {
    const base = entry('labs_1', { slug: 'labs/model-announce', kind: 'guide' })
    const sourced = {
      ...base,
      revision: { ...base.revision, enforcement: 'mandatory' as const },
      source: 'labs',
    }
    const result = resolveGuidance([sourced], parsed(), org)
    expect(result.required).toEqual([])
    expect(result.recommended[0]).toMatchObject({
      slug: 'labs/model-announce',
      source: 'labs',
      enforcement: 'recommended',
    })
  })
})

describe('model guidance resolution', () => {
  const G: GuidanceModelIdentity = {
    modelKey: 'gemini-3.8-flash-high',
    modelFamily: 'gemini-3.8-flash',
    modelDeveloper: 'google',
    modelGuidance: true,
  }

  const modelGuide = (
    id: string,
    slug: string,
    applicability: {
      modelDevelopers?: string[]
      modelFamilies?: string[]
      models?: string[]
      harnesses?: string[]
    } = {},
    kind: 'model-guide' | 'harness-guide' = 'model-guide'
  ) => {
    const base = entries.find((e) => e.artifact.slug === 'projects-core')!
    return {
      artifact: {
        ...base.artifact,
        id,
        slug,
        kind,
        stableRevisionId: `${id}_r`,
      },
      revision: {
        ...base.revision,
        id: `${id}_r`,
        guidanceId: id,
        enforcement: 'recommended' as const,
        applicability: { ...base.revision.applicability, ...applicability },
      },
    }
  }

  const parsed = (input = {}) =>
    guidanceResolveInputSchema.parse({ repoContract: 'current', ...input })

  it('1. A published model-guide with modelFamilies: [gemini-3.8-flash] is returned for G, with modelMatch: family', () => {
    const mg = modelGuide('mg1', 'models/gemini-flash', {
      modelFamilies: ['gemini-3.8-flash'],
    })
    const res = resolveGuidance([mg], parsed(), {}, G)
    expect(res.recommended).toHaveLength(1)
    expect(res.recommended[0]?.slug).toBe('models/gemini-flash')
    expect(res.recommended[0]?.modelMatch).toBe('family')
  })

  it('2. The same entry is not returned when modelGuidance: false', () => {
    const mg = modelGuide('mg1', 'models/gemini-flash', {
      modelFamilies: ['gemini-3.8-flash'],
    })
    const res = resolveGuidance(
      [mg],
      parsed(),
      {},
      { ...G, modelGuidance: false }
    )
    expect(res.recommended).toEqual([])
  })

  it('3. It is not returned when no identity is passed', () => {
    const mg = modelGuide('mg1', 'models/gemini-flash', {
      modelFamilies: ['gemini-3.8-flash'],
    })
    const res = resolveGuidance([mg], parsed(), {})
    expect(res.recommended).toEqual([])
  })

  it('4. It is not returned when the family differs', () => {
    const mg = modelGuide('mg1', 'models/gemini-flash', {
      modelFamilies: ['gemini-3.8-flash'],
    })
    const res = resolveGuidance(
      [mg],
      parsed(),
      {},
      { ...G, modelFamily: 'claude-3-7-sonnet' }
    )
    expect(res.recommended).toEqual([])
  })

  it('5. A model-guide with models: [gemini-3.8-flash-high] matches by key (modelMatch: model)', () => {
    const mg = modelGuide('mg2', 'models/gemini-flash-high', {
      models: ['gemini-3.8-flash-high'],
    })
    const res = resolveGuidance([mg], parsed(), {}, G)
    expect(res.recommended).toHaveLength(1)
    expect(res.recommended[0]?.modelMatch).toBe('model')
  })

  it('6. A model-guide with modelFamilies: [gemini-*] matches G (family), and one with [claude-*] does not', () => {
    const mg1 = modelGuide('mg3', 'models/gemini-wildcard', {
      modelFamilies: ['gemini-*'],
    })
    const mg2 = modelGuide('mg4', 'models/claude-wildcard', {
      modelFamilies: ['claude-*'],
    })
    const res = resolveGuidance([mg1, mg2], parsed(), {}, G)
    expect(res.recommended.map((g) => g.slug)).toEqual([
      'models/gemini-wildcard',
    ])
    expect(res.recommended[0]?.modelMatch).toBe('family')
  })

  it('7. A model-guide with modelDevelopers: [google] matches G (developer), and one with [anthropic] does not', () => {
    const mg1 = modelGuide('mg5', 'models/google', {
      modelDevelopers: ['google'],
    })
    const mg2 = modelGuide('mg6', 'models/anthropic', {
      modelDevelopers: ['anthropic'],
    })
    const res = resolveGuidance([mg1, mg2], parsed(), {}, G)
    expect(res.recommended.map((g) => g.slug)).toEqual(['models/google'])
    expect(res.recommended[0]?.modelMatch).toBe('developer')
  })

  it('8. With three guides (developer models/google, family models/gemini-flash, model models/gemini-3.8-flash-high) all matching G, all three are returned, and targetGuidance orders them developer, family, model', () => {
    const mgDev = modelGuide('mg_dev', 'models/google', {
      modelDevelopers: ['google'],
    })
    const mgFam = modelGuide('mg_fam', 'models/gemini-flash', {
      modelFamilies: ['gemini-3.8-flash'],
    })
    const mgMod = modelGuide('mg_mod', 'models/gemini-3.8-flash-high', {
      models: ['gemini-3.8-flash-high'],
    })
    const res = resolveGuidance([mgFam, mgMod, mgDev], parsed(), {}, G)
    expect(res.recommended).toHaveLength(3)
    const targeted = targetGuidance(res)
    expect(targeted.map((g) => g.slug)).toEqual([
      'models/google',
      'models/gemini-flash',
      'models/gemini-3.8-flash-high',
    ])
    expect(targeted.map((g) => g.modelMatch)).toEqual([
      'developer',
      'family',
      'model',
    ])
  })

  it('9. In mode: catalog with modelGuidance: false, model guides are absent', () => {
    const mg = modelGuide('mg1', 'models/gemini-flash', {
      modelFamilies: ['gemini-3.8-flash'],
    })
    const res = resolveGuidance(
      [mg],
      guidanceResolveInputSchema.parse({ mode: 'catalog' }),
      {},
      { ...G, modelGuidance: false }
    )
    expect(res.required).toEqual([])
    expect(res.recommended).toEqual([])
    expect(res.optional).toEqual([])
  })

  it('10. A harness-guide with harnesses: [codex] is unaffected by the model fields, and targetGuidance puts harness guides before model guides', () => {
    const hg = modelGuide(
      'hg1',
      'harness/codex',
      { harnesses: ['codex'] },
      'harness-guide'
    )
    const mg = modelGuide('mg1', 'models/google', {
      modelDevelopers: ['google'],
    })
    const res = resolveGuidance(
      [hg, mg],
      parsed({ harnessKey: 'codex' }),
      {},
      G
    )
    expect(res.recommended.map((g) => g.slug).sort()).toEqual([
      'harness/codex',
      'models/google',
    ])
    const targeted = targetGuidance(res)
    expect(targeted.map((g) => g.slug)).toEqual([
      'harness/codex',
      'models/google',
    ])
  })

  it('13. a family without a trailing * matches exactly, not by prefix; the most specific level wins', () => {
    const exact = modelGuide('mg7', 'models/prefixless', {
      modelFamilies: ['gemini'],
    })
    expect(resolveGuidance([exact], parsed(), {}, G).recommended).toEqual([])
    const both = modelGuide('mg8', 'models/both', {
      models: ['gemini-3.8-flash-high'],
      modelFamilies: ['gemini-*'],
      modelDevelopers: ['google'],
    })
    expect(
      resolveGuidance([both], parsed(), {}, G).recommended[0]?.modelMatch
    ).toBe('model')
  })

  it('14. catalog mode lists unmatched model guides when modelGuidance is on, without a modelMatch', () => {
    const mg = modelGuide('mg1', 'models/claude', {
      modelFamilies: ['claude-*'],
    })
    const res = resolveGuidance(
      [mg],
      guidanceResolveInputSchema.parse({ mode: 'catalog' }),
      {},
      G
    )
    expect(res.recommended).toHaveLength(1)
    expect(res.recommended[0]?.modelMatch).toBeUndefined()
  })

  it('11. guidanceResolveInputSchema accepts targets: [{ harness: agy, model: gemini-3.8-flash-high }] and rejects 11 targets', () => {
    expect(
      guidanceResolveInputSchema.safeParse({
        targets: [{ harness: 'agy', model: 'gemini-3.8-flash-high' }],
      }).success
    ).toBe(true)

    const elevenTargets = Array.from({ length: 11 }, () => ({
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }))
    expect(
      guidanceResolveInputSchema.safeParse({
        targets: elevenTargets,
      }).success
    ).toBe(false)
  })

  it('12. guidanceApplicabilitySchema.parse({}) gives modelDevelopers: [], modelFamilies: [] and models: []', () => {
    const parsedApp = guidanceApplicabilitySchema.parse({})
    expect(parsedApp.modelDevelopers).toEqual([])
    expect(parsedApp.modelFamilies).toEqual([])
    expect(parsedApp.models).toEqual([])
  })
})

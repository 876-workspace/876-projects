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
  it('teaches feature boundaries, statement kinds and interfaces', () => {
    const body = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/progressive-docs'
    )?.revision.bodyMarkdown
    expect(body).toContain('## What counts as a feature')
    expect(body).toContain(
      '## What it does, the rules it follows, how it is built'
    )
    expect(body).toContain('## Interfaces by kind of software')
  })
  it('offers current session and unit guidance with required delivery-lifecycle, planning-folder and progressive-docs artifacts', () => {
    const result = resolve({ harnessKey: 'codex', repoContract: 'current' })
    expect(result.required.map((g) => g.slug).sort()).toEqual([
      'projects/delivery-lifecycle',
      'projects/planning-folder',
      'projects/progressive-docs',
    ])
    expect(result.required.every((g) => g.scopeType === 'organization')).toBe(
      true
    )
    expect(result.optional.map((g) => g.slug).sort()).toEqual([
      'projects-core',
      'projects/agent-defaults',
      'projects/cards/delegation',
      'projects/cards/docs-loop',
      'projects/cards/finish',
      'projects/cards/planning',
      'projects/cards/where-work-goes',
      'projects/delegation',
      'projects/git-and-releases',
      'projects/index',
      'projects/orchestrator-defaults',
      'projects/planning-exhibits',
      'projects/process',
      'projects/templates',
      'projects/titles',
      'projects/work-management',
      'projects/worker-defaults',
      'projects/workflows',
      'projects/writing',
    ])
    expect(result.recommended.map((g) => g.slug).sort()).toEqual([
      'harnesses/codex/goal',
      'preferences/brief-detail',
      'preferences/phase-naming',
      'preferences/titles',
      'preferences/writing-style',
      'templates/brief',
      'templates/brief-documentation',
      'templates/brief-small',
      'templates/decision',
      'templates/plan',
      'templates/report-design',
      'templates/report-documentation',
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
        tools: ['issue.create'],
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
          toolName: 'issue.get',
          errorCode: 'projects/invalid-request',
        }),
        org
      ).recommended
    ).toEqual([])
    expect(
      resolveGuidance(
        [troubleshooting],
        parsed({
          toolName: 'issue.create',
          errorCode: 'projects/invalid-request',
        }),
        org
      ).recommended.map((g) => g.slug)
    ).toEqual(['troubleshooting/issue-create'])
  })
  it('resolves seeded troubleshooting artifacts by matching tool and error code', () => {
    expect(
      resolve({
        toolName: 'delegate.start',
        errorCode: 'projects/route-suspended',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/route-suspended')
    expect(
      resolve({
        toolName: 'delegate.start',
        errorCode: 'projects/workspace-not-installed',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/delegate-environment')
    expect(
      resolve({
        toolName: 'context.assignment',
        errorCode: 'projects/brief-attempt-conflict',
      }).recommended.map((g) => g.slug)
    ).toContain('projects/troubleshooting/brief-attempts')
    expect(
      resolve({
        toolName: 'delegate.cancel',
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
  const base = entries.find((e) => e.artifact.slug === 'projects-core')!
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
    const resBoth = resolveGuidance([both], parsed(), {}, G)
    expect(resBoth.recommended[0]?.modelMatch).toBe('model')
    expect(resBoth.recommended[0]?.matchedBy).toEqual([
      'developer',
      'family',
      'model',
    ])
  })

  it('15. developer+model match-any: matches if either matches; matchedBy lists both levels while appearing once', () => {
    // Matches by developer AND model
    const bothLevels = modelGuide('mg_both', 'models/dev-and-mod', {
      modelDevelopers: ['google'],
      models: ['gemini-3.8-flash-high'],
    })
    const res1 = resolveGuidance([bothLevels], parsed(), {}, G)
    expect(res1.recommended).toHaveLength(1)
    expect(res1.recommended[0]?.slug).toBe('models/dev-and-mod')
    expect(res1.recommended[0]?.modelMatch).toBe('model')
    expect(res1.recommended[0]?.matchedBy).toEqual(['developer', 'model'])

    // Matches by developer only (match-any)
    const devOnly = modelGuide('mg_dev_only', 'models/dev-only', {
      modelDevelopers: ['google'],
      models: ['non-matching-model'],
    })
    const res2 = resolveGuidance([devOnly], parsed(), {}, G)
    expect(res2.recommended).toHaveLength(1)
    expect(res2.recommended[0]?.modelMatch).toBe('developer')
    expect(res2.recommended[0]?.matchedBy).toEqual(['developer'])

    // Matches by model only (match-any)
    const modOnly = modelGuide('mg_mod_only', 'models/mod-only', {
      modelDevelopers: ['non-matching-dev'],
      models: ['gemini-3.8-flash-high'],
    })
    const res3 = resolveGuidance([modOnly], parsed(), {}, G)
    expect(res3.recommended).toHaveLength(1)
    expect(res3.recommended[0]?.modelMatch).toBe('model')
    expect(res3.recommended[0]?.matchedBy).toEqual(['model'])
  })

  it('16. multi-model keys: matches when identity modelKey is in models array', () => {
    const multi = modelGuide('mg_multi', 'models/multi', {
      models: ['claude-3-5-sonnet', 'gemini-3.8-flash-high', 'gpt-4o'],
    })
    const res = resolveGuidance([multi], parsed(), {}, G)
    expect(res.recommended).toHaveLength(1)
    expect(res.recommended[0]?.modelMatch).toBe('model')
    expect(res.recommended[0]?.matchedBy).toEqual(['model'])
  })

  it('17. canary vs stable revision selection: picks respective revision and falls back when canary is null', () => {
    const art = {
      ...base.artifact,
      id: 'g_channels',
      slug: 'models/channel-test',
      kind: 'model-guide' as const,
      status: 'published' as const,
      stableRevisionId: 'rev_stable',
      canaryRevisionId: 'rev_canary',
    }
    const revStable = {
      ...base.revision,
      id: 'rev_stable',
      guidanceId: 'g_channels',
      revision: 1,
      enforcement: 'recommended' as const,
      applicability: {
        ...base.revision.applicability,
        modelDevelopers: ['google'],
      },
    }
    const revCanary = {
      ...base.revision,
      id: 'rev_canary',
      guidanceId: 'g_channels',
      revision: 2,
      enforcement: 'recommended' as const,
      applicability: {
        ...base.revision.applicability,
        modelDevelopers: ['google'],
      },
    }
    const entriesWithRevs = [
      { artifact: art, revision: revStable },
      { artifact: art, revision: revCanary },
    ]

    const stableRes = resolveGuidance(
      entriesWithRevs,
      parsed({ channel: 'stable' }),
      {},
      G
    )
    expect(stableRes.recommended).toHaveLength(1)
    expect(stableRes.recommended[0]?.revisionId).toBe('rev_stable')
    expect(stableRes.recommended[0]?.revision).toBe(1)

    const canaryRes = resolveGuidance(
      entriesWithRevs,
      parsed({ channel: 'canary' }),
      {},
      G
    )
    expect(canaryRes.recommended).toHaveLength(1)
    expect(canaryRes.recommended[0]?.revisionId).toBe('rev_canary')
    expect(canaryRes.recommended[0]?.revision).toBe(2)

    // Fallback when canaryRevisionId is null
    const artNoCanary = { ...art, canaryRevisionId: null }
    const fallbackRes = resolveGuidance(
      [{ artifact: artNoCanary, revision: revStable }],
      parsed({ channel: 'canary' }),
      {},
      G
    )
    expect(fallbackRes.recommended).toHaveLength(1)
    expect(fallbackRes.recommended[0]?.revisionId).toBe('rev_stable')
  })

  it('18. draft integrity: draft revisions and retired artifacts are absent in stable and canary', () => {
    const art = {
      ...base.artifact,
      id: 'g_draft_test',
      slug: 'models/draft-test',
      kind: 'model-guide' as const,
      status: 'published' as const,
      stableRevisionId: 'rev_pub',
      canaryRevisionId: null,
    }
    const pubRev = {
      ...base.revision,
      id: 'rev_pub',
      guidanceId: 'g_draft_test',
      revision: 1,
      enforcement: 'recommended' as const,
      applicability: {
        ...base.revision.applicability,
        modelDevelopers: ['google'],
      },
    }
    const unpublishedDraftRev = {
      ...base.revision,
      id: 'rev_draft_saved',
      guidanceId: 'g_draft_test',
      revision: 2,
      enforcement: 'recommended' as const,
      applicability: {
        ...base.revision.applicability,
        modelDevelopers: ['google'],
      },
    }
    const entries = [
      { artifact: art, revision: pubRev },
      { artifact: art, revision: unpublishedDraftRev },
    ]

    const stableRes = resolveGuidance(
      entries,
      parsed({ channel: 'stable' }),
      {},
      G
    )
    expect(stableRes.recommended).toHaveLength(1)
    expect(stableRes.recommended[0]?.revisionId).toBe('rev_pub')

    const canaryRes = resolveGuidance(
      entries,
      parsed({ channel: 'canary' }),
      {},
      G
    )
    expect(canaryRes.recommended).toHaveLength(1)
    expect(canaryRes.recommended[0]?.revisionId).toBe('rev_pub')

    // Retired artifact is excluded in both channels
    const retiredArt = { ...art, status: 'retired' as const }
    expect(
      resolveGuidance(
        [{ artifact: retiredArt, revision: pubRev }],
        parsed({ channel: 'stable' }),
        {},
        G
      ).recommended
    ).toHaveLength(0)
    expect(
      resolveGuidance(
        [{ artifact: retiredArt, revision: pubRev }],
        parsed({ channel: 'canary' }),
        {},
        G
      ).recommended
    ).toHaveLength(0)
  })

  it('19. resolve result surfaces per-model identity in result.model', () => {
    const res = resolveGuidance([], parsed({ model: 'my-custom-model' }), {}, G)
    expect(res.model).toEqual({
      requested: 'my-custom-model',
      modelKey: 'gemini-3.8-flash-high',
      modelFamily: 'gemini-3.8-flash',
      modelDeveloper: 'google',
      resolved: true,
    })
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

describe('Phase 14a project/repository applicability, source metadata, and D19 stats', () => {
  const sampleBase = entries[0]!

  function makeSharedEntry(opts: {
    id: string
    slug: string
    scopeType: 'system' | 'organization' | 'team' | 'project'
    scopeId: string | null
    revision?: number
    bodyMarkdown?: string
    projects?: string[]
    repositories?: string[]
    sourceMode?: 'projects' | 'mirrored'
  }) {
    const revision = opts.revision ?? 1
    const bodyMarkdown = opts.bodyMarkdown ?? `# ${opts.slug}\nRule body.`
    const scopeKey =
      opts.scopeType === 'system'
        ? 'system'
        : `${opts.scopeType}:${opts.scopeId ?? 'org_1'}`
    return {
      artifact: {
        ...sampleBase.artifact,
        id: opts.id,
        slug: opts.slug,
        name: opts.slug,
        kind: 'rule' as const,
        ownerType:
          opts.scopeType === 'system'
            ? ('system' as const)
            : ('organization' as const),
        ownerId: opts.scopeType === 'system' ? null : 'org_1',
        scopeType: opts.scopeType,
        scopeId: opts.scopeId,
        organizationId: opts.scopeType === 'system' ? null : 'org_1',
        scopeKey,
        locked: false,
        sourceMode: opts.sourceMode ?? 'projects',
        managedBy: 'console' as const,
        stableRevisionId: `${opts.id}_rev_${revision}`,
      },
      revision: {
        ...sampleBase.revision,
        id: `${opts.id}_rev_${revision}`,
        guidanceId: opts.id,
        revision,
        bodyMarkdown,
        checksum: guidanceBodyDigest(bodyMarkdown),
        applicability: guidanceApplicabilitySchema.parse({
          projects: opts.projects ?? [],
          repositories: opts.repositories ?? [],
        }),
        enforcement: 'recommended' as const,
        source: 'console' as const,
      },
    }
  }

  it('filters organization and team rules by projects and repositories using AND semantics, while system ignores them', () => {
    const orgByProj = makeSharedEntry({
      id: 'g_org_proj',
      slug: 'rules/org-proj',
      scopeType: 'organization',
      scopeId: 'org_1',
      revision: 3,
      projects: ['proj_a', 'proj_b'],
    })
    const orgByRepo = makeSharedEntry({
      id: 'g_org_repo',
      slug: 'rules/org-repo',
      scopeType: 'organization',
      scopeId: 'org_1',
      repositories: ['repo_1'],
    })
    const orgByBoth = makeSharedEntry({
      id: 'g_org_both',
      slug: 'rules/org-both',
      scopeType: 'organization',
      scopeId: 'org_1',
      projects: ['proj_a'],
      repositories: ['repo_1'],
    })
    const teamByProj = makeSharedEntry({
      id: 'g_team_proj',
      slug: 'rules/team-proj',
      scopeType: 'team',
      scopeId: 'team_1',
      projects: ['proj_a'],
    })
    const sysWithLists = makeSharedEntry({
      id: 'g_sys',
      slug: 'rules/sys-ignores',
      scopeType: 'system',
      scopeId: null,
      projects: ['proj_only_other'],
      repositories: ['repo_only_other'],
    })
    const projLocal = makeSharedEntry({
      id: 'g_proj_local',
      slug: 'rules/proj-local',
      scopeType: 'project',
      scopeId: 'proj_a',
      revision: 2,
    })

    const all = [
      orgByProj,
      orgByRepo,
      orgByBoth,
      teamByProj,
      sysWithLists,
      projLocal,
    ]
    const req = guidanceResolveInputSchema.parse({})

    const resA1 = resolveGuidance(all, req, {
      organizationId: 'org_1',
      projectId: 'proj_a',
      teamIds: ['team_1'],
      repositoryId: 'repo_1',
    })
    expect(resA1.recommended.map((g) => g.slug).sort()).toEqual([
      'rules/org-both',
      'rules/org-proj',
      'rules/org-repo',
      'rules/proj-local',
      'rules/sys-ignores',
      'rules/team-proj',
    ])

    // Without repositoryId, orgByRepo and orgByBoth must be excluded
    const resANoRepo = resolveGuidance(all, req, {
      organizationId: 'org_1',
      projectId: 'proj_a',
      teamIds: ['team_1'],
    })
    expect(resANoRepo.recommended.map((g) => g.slug).sort()).toEqual([
      'rules/org-proj',
      'rules/proj-local',
      'rules/sys-ignores',
      'rules/team-proj',
    ])

    // On proj_b + repo_1 + team_1, orgByBoth and teamByProj must be excluded
    const resB1 = resolveGuidance(all, req, {
      organizationId: 'org_1',
      projectId: 'proj_b',
      teamIds: ['team_1'],
      repositoryId: 'repo_1',
    })
    expect(resB1.recommended.map((g) => g.slug).sort()).toEqual([
      'rules/org-proj',
      'rules/org-repo',
      'rules/sys-ignores',
    ])

    // On proj_c (not in orgByProj) with wrong repo, only sysWithLists matches
    const resC = resolveGuidance(all, req, {
      organizationId: 'org_1',
      projectId: 'proj_c',
      teamIds: ['team_1'],
      repositoryId: 'repo_other',
    })
    expect(resC.recommended.map((g) => g.slug)).toEqual(['rules/sys-ignores'])
  })

  it('attaches source provenance, D19 item stats, large flag, and aggregated total stats', () => {
    const shortOrgRule = makeSharedEntry({
      id: 'g_short',
      slug: 'rules/short',
      scopeType: 'organization',
      scopeId: 'org_1',
      revision: 4,
      bodyMarkdown: 'one\ntwo\nthree',
    })
    const largeOrgRule = makeSharedEntry({
      id: 'g_large',
      slug: 'rules/large',
      scopeType: 'organization',
      scopeId: 'org_1',
      revision: 2,
      bodyMarkdown: 'l1\nl2\nl3\nl4',
    })
    const localProjRule = makeSharedEntry({
      id: 'g_local',
      slug: 'rules/local',
      scopeType: 'project',
      scopeId: 'proj_1',
      revision: 1,
      bodyMarkdown: 'hello',
    })

    const res = resolveGuidance(
      [shortOrgRule, largeOrgRule, localProjRule],
      guidanceResolveInputSchema.parse({}),
      { organizationId: 'org_1', projectId: 'proj_1' },
      undefined,
      { ruleSizeWarningLines: 3 }
    )

    const bySlug = new Map(res.recommended.map((g) => [g.slug, g]))
    expect(bySlug.get('rules/short')?.source).toEqual({
      scope: 'organization',
      shared: true,
      revision: 4,
    })
    expect(bySlug.get('rules/short')?.large).toBe(false)
    expect(bySlug.get('rules/short')?.stats).toEqual({
      lines: 3,
      bytes: 13,
      tokensEstimate: 4,
    })

    expect(bySlug.get('rules/large')?.large).toBe(true)
    expect(bySlug.get('rules/large')?.stats).toEqual({
      lines: 4,
      bytes: 11,
      tokensEstimate: 3,
    })

    expect(bySlug.get('rules/local')?.source).toEqual({
      scope: 'project',
      shared: false,
      revision: 1,
    })
    expect(bySlug.get('rules/local')?.stats).toEqual({
      lines: 1,
      bytes: 5,
      tokensEstimate: 2,
    })

    // Totals match sum of returned items (13 + 11 + 5 = 29 bytes, 3 + 4 + 1 = 8 lines, ceil(29/4) = 8)
    expect(res.stats).toEqual({
      lines: 8,
      bytes: 29,
      tokensEstimate: 8,
    })
  })

  it('ensures an organization-locked guide wins over a project-scope guide and clears REPO_CONTRACT_STALE when repoContract is current', () => {
    const lockedOrg = {
      id: 'g_org_locked',
      slug: 'projects/planning-folder',
      scopeType: 'organization' as const,
      scopeId: 'org_1',
      organizationId: 'org_1',
      locked: true,
    }
    const projectGuide = {
      id: 'g_proj_override',
      slug: 'projects/planning-folder',
      scopeType: 'project' as const,
      scopeId: 'prj_1',
      organizationId: 'org_1',
      locked: false,
    }
    const winner = selectGuidanceWinner([projectGuide, lockedOrg], {
      organizationId: 'org_1',
      projectId: 'prj_1',
    })
    expect(winner?.id).toBe('g_org_locked')

    const validContract = resolve({ repoContract: 'current' })
    expect(validContract.warnings.map((w) => w.code)).not.toContain(
      'REPO_CONTRACT_STALE'
    )

    const staleContract = resolve({ repoContract: 'stale' })
    expect(staleContract.warnings).toContainEqual({
      code: 'REPO_CONTRACT_STALE',
      message: 'Repository contract is stale; run eight76 doctor.',
    })
  })
})

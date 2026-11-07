import { describe, expect, it } from 'vitest'
import {
  guidanceResolveInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance.js'
import { systemGuidanceSeed } from './seed.js'
import { resolveGuidance } from './resolver.js'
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
      'projects/cards/delegation',
      'projects/cards/finish',
      'projects/cards/planning',
      'projects/cards/where-work-goes',
      'projects/planning-exhibits',
      'projects/progressive-docs',
      'projects/workflows',
    ])
    expect(result.recommended.map((g) => g.slug)).toEqual([
      'preferences/phase-naming',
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
      slug: string,
      scopeType: 'organization' | 'project',
      scopeId: string
    ) => ({
      artifact: {
        ...base.artifact,
        id: slug,
        slug,
        scopeType,
        scopeId,
        stableRevisionId: `r-${slug}`,
      },
      revision: { ...base.revision, id: `r-${slug}`, guidanceId: slug },
    })
    const all = [
      ...entries,
      scoped('preferences/phase-naming/org-a', 'organization', 'org_a'),
      scoped('preferences/phase-naming/proj-a', 'project', 'proj_a'),
    ]
    const input = guidanceResolveInputSchema.parse({ harnessKey: 'codex' })
    const slugs = (scopes: Parameters<typeof resolveGuidance>[2]) =>
      resolveGuidance(all, input, scopes)
        .recommended.filter((g) => g.kind === 'preference')
        .map((g) => g.slug)
    expect(slugs({})).toEqual(['preferences/phase-naming'])
    expect(slugs({ organizationId: 'org_b', projectId: 'proj_b' })).toEqual([
      'preferences/phase-naming',
    ])
    expect(slugs({ organizationId: 'org_a' })).toEqual([
      'preferences/phase-naming/org-a',
    ])
    expect(slugs({ organizationId: 'org_a', projectId: 'proj_a' })).toEqual([
      'preferences/phase-naming/proj-a',
    ])
    const def = resolveGuidance(entries, input).recommended.find(
      (g) => g.kind === 'preference'
    )!
    expect(def.card.rules.join(' ')).toContain('Phase 1')
    expect(def.card.rules.join(' ')).toContain('M1')
  })
})

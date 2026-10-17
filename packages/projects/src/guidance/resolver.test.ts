import { describe, expect, it } from 'vitest'
import {
  guidanceResolveInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance'
import { systemGuidanceSeed } from './seed'
import { resolveGuidance } from './resolver'
import { guidanceBodyDigest } from './digest'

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
  it('selects exact direct workflow and active harness without orchestration', () => {
    const result = resolve({ harnessKey: 'codex', repoContract: 'current' })
    expect(result.required.map((g) => g.slug)).toEqual([
      'projects-core',
      'projects-harness-codex',
      'projects-implementation',
      'projects-live-presence',
      'projects-tasks',
    ])
    expect(result.recommended.map((g) => g.slug)).toEqual([
      'docs-progressive-maintenance',
      'projects-development-links',
    ])
    expect(result.warnings).toEqual([])
    expect(
      result.required.reduce(
        (n, g) => n + g.card.summary.split(/\s+/).length,
        0
      )
    ).toBeLessThanOrEqual(600)
  })
  it('planning never loads implementation-only workflows', () => {
    expect(
      resolve({ workIntent: 'planning' }).required.map((g) => g.slug)
    ).toEqual(['projects-core', 'projects-planning'])
  })
  it('worker topology and recovery select bounded supplemental workflows', () => {
    const slugs = resolve({
      role: 'worker',
      executionPattern: 'parallel',
      recovery: true,
    }).required.map((g) => g.slug)
    expect(slugs).toContain('projects-worker')
    expect(slugs).toContain('projects-orchestration')
    expect(slugs).toContain('projects-resume-recovery')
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
        bodyMarkdown: '😀'.repeat(8193),
      }).success
    ).toBe(false)
    expect(
      guidanceRevisionInputSchema.safeParse({
        ...input,
        card: { summary: 'word '.repeat(121), rules: [] },
      }).success
    ).toBe(false)
  })
})

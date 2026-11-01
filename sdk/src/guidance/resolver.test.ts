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

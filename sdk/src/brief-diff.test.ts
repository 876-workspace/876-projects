import { describe, expect, it } from 'vitest'
import { diffBriefRevisions, formatBriefDiffMarkdown } from './brief-diff.js'

describe('diffBriefRevisions', () => {
  it('computes field and line differences between revisions', () => {
    const diff = diffBriefRevisions(
      {
        revision: 1,
        title: 'Old title',
        objective: 'Old objective',
        bodyMarkdown: 'Line 1\nOld line\nLine 3',
        scopePaths: ['apps/api/**', 'sdk/src/**'],
        forbiddenPaths: ['apps/billing/**'],
      },
      {
        revision: 2,
        title: 'New title',
        objective: 'New objective',
        bodyMarkdown: 'Line 1\nNew line\nLine 3',
        scopePaths: ['apps/api/**', 'src/features/**'],
        forbiddenPaths: ['apps/billing/**', 'prisma/migrations/**'],
      }
    )

    expect(diff.fieldsChanged).toEqual([
      'title',
      'objective',
      'scopePaths',
      'forbiddenPaths',
      'bodyMarkdown',
    ])
    expect(diff.title).toEqual({ from: 'Old title', to: 'New title' })
    expect(diff.scopePaths).toEqual({
      added: ['src/features/**'],
      removed: ['sdk/src/**'],
    })
    expect(diff.forbiddenPaths).toEqual({
      added: ['prisma/migrations/**'],
      removed: [],
    })
    expect(diff.bodyLines).toEqual([
      { type: 'same', text: 'Line 1' },
      { type: 'removed', text: 'Old line' },
      { type: 'added', text: 'New line' },
      { type: 'same', text: 'Line 3' },
    ])
    expect(diff.summary).toContain('r1 -> r2:')
    expect(diff.summary).toContain('+1 / -1 lines')

    const formatted = formatBriefDiffMarkdown(diff)
    expect(formatted).toContain('- Old line')
    expect(formatted).toContain('+ New line')
  })

  it('reports no differences when revisions match', () => {
    const rev = {
      revision: 1,
      title: 'Same',
      objective: null,
      bodyMarkdown: 'Unchanged',
      scopePaths: ['a.ts'],
      forbiddenPaths: [],
    }
    const diff = diffBriefRevisions(rev, { ...rev, revision: 2 })
    expect(diff.fieldsChanged).toEqual([])
    expect(diff.summary).toBe('r1 -> r2: no content differences.')
  })
})

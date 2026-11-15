import { describe, expect, it } from 'vitest'

import { computeLineDiff } from './line-diff'
import {
  computeRepositoryTotals,
  formatAppliesTo,
  summarizeRepositoryStatuses,
} from './shared-rules-utils'
import type { ProjectRuleItem, RepositoryRuleStatus } from './types'

describe('computeLineDiff', () => {
  it('computes unchanged, removed, and added lines in order', () => {
    const diff = computeLineDiff(
      ['line 1', 'line 2', 'line 3'].join('\n'),
      ['line 1', 'line 2 edited', 'line 3', 'line 4'].join('\n')
    )

    expect(diff).toEqual([
      { type: 'unchanged', text: 'line 1', oldLineNumber: 1, newLineNumber: 1 },
      { type: 'removed', text: 'line 2', oldLineNumber: 2, newLineNumber: null },
      {
        type: 'added',
        text: 'line 2 edited',
        oldLineNumber: null,
        newLineNumber: 2,
      },
      { type: 'unchanged', text: 'line 3', oldLineNumber: 3, newLineNumber: 3 },
      { type: 'added', text: 'line 4', oldLineNumber: null, newLineNumber: 4 },
    ])
  })
})

describe('shared-rules-utils', () => {
  it('formats Applies to values', () => {
    expect(formatAppliesTo([], [])).toBe('All Projects')
    expect(formatAppliesTo(['prj_1'], [])).toBe('1 Project')
    expect(formatAppliesTo(['prj_1', 'prj_2'], [])).toBe('2 Projects')
    expect(formatAppliesTo([], ['repo_1', 'repo_2', 'repo_3'])).toBe(
      '3 repositories'
    )
    expect(formatAppliesTo(['prj_1'], ['repo_1'])).toBe(
      '1 Project, 1 repository'
    )
  })

  it('summarizes repository verification states', () => {
    expect(summarizeRepositoryStatuses([]).label).toBe('Not checked')

    const inSync: RepositoryRuleStatus[] = [
      {
        repositoryId: 'repo_1',
        repositoryName: '876-api',
        state: 'in-sync',
        expectedMarkdown: 'a',
        observedMarkdown: 'a',
        revisionNumber: 2,
      },
    ]
    expect(summarizeRepositoryStatuses(inSync)).toMatchObject({
      label: 'In sync',
      tone: 'positive',
      actionable: [],
    })

    const mixed: RepositoryRuleStatus[] = [
      ...inSync,
      {
        repositoryId: 'repo_2',
        repositoryName: '876-web',
        state: 'edited',
        expectedMarkdown: 'a',
        observedMarkdown: 'b',
        revisionNumber: 2,
      },
      {
        repositoryId: 'repo_3',
        repositoryName: '876-cli',
        state: 'behind',
        expectedMarkdown: 'a',
        observedMarkdown: 'old',
        revisionNumber: 1,
      },
    ]
    const summary = summarizeRepositoryStatuses(mixed)
    expect(summary.label).toBe('1 edited, 1 behind')
    expect(summary.actionable).toHaveLength(2)
  })

  it('computes per-repository token and large-line totals (I30)', () => {
    const rules: ProjectRuleItem[] = [
      {
        id: 'g_1',
        slug: 'org-wide',
        title: 'Org rule',
        kind: 'rule',
        source: 'organization',
        sourceDetail: null,
        revisionNumber: 1,
        stats: { lines: 250, bytes: 8000, tokensEstimate: 2000 },
        large: false,
        canPromote: false,
        repositoryIds: [],
      },
      {
        id: 'g_2',
        slug: 'web-only',
        title: 'Web rule',
        kind: 'rule',
        source: 'project',
        sourceDetail: null,
        revisionNumber: 2,
        stats: { lines: 200, bytes: 6000, tokensEstimate: 1500 },
        large: false,
        canPromote: false,
        repositoryIds: ['repo_web'],
      },
    ]

    const totals = computeRepositoryTotals(
      rules,
      [
        { id: 'repo_web', name: '876-web' },
        { id: 'repo_api', name: '876-api' },
      ],
      400
    )

    expect(totals).toEqual([
      {
        repositoryId: 'repo_web',
        repositoryName: '876-web',
        ruleCount: 2,
        tokensEstimate: 3500,
        lines: 450,
        large: true,
      },
      {
        repositoryId: 'repo_api',
        repositoryName: '876-api',
        ruleCount: 1,
        tokensEstimate: 2000,
        lines: 250,
        large: false,
      },
    ])
  })
})

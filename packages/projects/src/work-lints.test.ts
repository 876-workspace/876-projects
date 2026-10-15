import { describe, expect, it } from 'vitest'
import { lintIssue, lintMilestone, lintTaskList } from './work-lints'

describe('task lints', () => {
  it('flags bookkeeping tasks but keeps them advisory', () => {
    const lints = lintTaskList([
      { title: 'Verify Live presence' },
      { title: 'Sync Projects task list' },
      { title: 'Map Muse events' },
    ])
    const codes = lints.map((lint) => lint.code)
    expect(codes).toContain('BOOKKEEPING_TASK')
    expect(lints.every((lint) => lint.severity === 'warning')).toBe(true)
  })

  it('overrides bookkeeping detection for tracking-system work', () => {
    const lints = lintTaskList([{ title: 'Verify Live presence' }], {
      trackingSystemWork: true,
    })
    expect(lints.map((lint) => lint.code)).not.toContain('BOOKKEEPING_TASK')
  })

  it('collapses PROJ-698-style parenthetical duplicates', () => {
    const lints = lintTaskList([
      { title: 'Materialize runtime modules...' },
      { title: 'Materialize runtime modules... (task 7)' },
    ])
    expect(lints.map((lint) => lint.code)).toContain('DUPLICATE_TASK')
  })

  it('warns on oversized and templated lists', () => {
    const large = Array.from({ length: 13 }, (_, index) => ({
      title: `Do distinct thing number ${index + 1}`,
    }))
    expect(lintTaskList(large).map((lint) => lint.code)).toContain(
      'TASK_LIST_LARGE'
    )

    const templated = lintTaskList([
      { title: 'Register the milestones sidebar issue' },
      { title: 'Register the tracking records' },
      { title: 'Register the verification evidence' },
    ])
    expect(templated.map((lint) => lint.code)).toContain('TEMPLATED_TASKS')
  })

  it('flags permission prose and side requests in titles', () => {
    const lints = lintTaskList([
      { title: 'Merge the PR — blocked on approval' },
      { title: 'Answer whether handoff support is configured' },
    ])
    const codes = lints.map((lint) => lint.code)
    expect(codes).toContain('PERMISSION_IN_TITLE')
    expect(codes).toContain('SIDE_REQUEST')
  })
})

describe('issue lints', () => {
  it('warns on bundled, phase-like, and jargon titles', () => {
    expect(
      lintIssue({
        title:
          'Interim Live recovery, lineage observation fix, and telemetry baselines',
      }).map((lint) => lint.code)
    ).toContain('TITLE_BUNDLES_RESULTS')

    expect(
      lintIssue({ title: 'Phase 2 runtime work' }).map((lint) => lint.code)
    ).toContain('TITLE_LOOKS_LIKE_PHASE')

    expect(
      lintIssue({ title: 'Runtime reconciler with v1 lease retirement' }).map(
        (lint) => lint.code
      )
    ).toContain('TITLE_INTERNAL_JARGON')
  })

  it('preserves user-supplied titles without title warnings', () => {
    expect(
      lintIssue({ title: 'Phase 2 runtime work', userSuppliedTitle: true })
    ).toEqual([])
  })

  it('flags restated descriptions and embedded procedure', () => {
    expect(
      lintIssue({
        title: 'Milestones sidebar is hidden for entitled organizations',
        description: 'Milestones sidebar is hidden for entitled organizations',
      }).map((lint) => lint.code)
    ).toContain('DESCRIPTION_RESTATES_TITLE')

    expect(
      lintIssue({
        title: 'Collect Claude Code activity automatically',
        description: 'Step 1: map the event classes. Then run the adapter.',
      }).map((lint) => lint.code)
    ).toContain('DESCRIPTION_CONTAINS_PROCEDURE')
  })
})

describe('milestone lints', () => {
  it('warns on phase names and single-issue milestones', () => {
    const codes = lintMilestone({
      name: 'Phase 2',
      contributingIssueCount: 1,
    }).map((lint) => lint.code)
    expect(codes).toContain('MILESTONE_LOOKS_LIKE_PHASE')
    expect(codes).toContain('MILESTONE_SINGLE_ISSUE')
  })

  it('accepts outcome milestones with multiple issues', () => {
    expect(
      lintMilestone({
        name: 'Live View reports trustworthy agent activity',
        contributingIssueCount: 3,
      })
    ).toEqual([])
  })
})

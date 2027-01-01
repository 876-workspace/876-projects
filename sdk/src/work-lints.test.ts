import { describe, expect, it } from 'vitest'
import {
  RECORD_HEADINGS,
  checkRecordWrite,
  lintIssue,
  lintIssueSummary,
  lintBriefStructure,
  lintGoal,
  lintComment,
  lintUngroupedIssues,
  lintTaskList,
  validateSemanticTasks,
} from './work-lints.js'

describe('semantic Task validation', () => {
  it.each([
    'Implement phase 1: authorization foundation',
    'Implement Phase 2: guide cards',
    'Implement phase 3 — native todo mirror',
    'Implement Phase II — authorization',
    'Phase 4: Live activity',
    'Stage 2 - wire native snapshots',
    'Step 3: add server gates',
    'Wave 1: contracts',
    'Pass 1: inspect current behavior',
  ])('rejects %s in every visible field', (title) => {
    for (const field of ['title', 'activeForm', 'content']) {
      expect(
        validateSemanticTasks([
          { title: 'Add authorization gates', [field]: title },
        ])
      ).toEqual([
        expect.objectContaining({
          code: 'TASK_STRUCTURAL_WRAPPER',
          itemIndex: 0,
        }),
      ])
    }
  })

  it.each([
    'Implement authorization gates for Run creation',
    'Mirror native todo snapshots into stable Projects Tasks',
    'Add server-side Task title validation',
    'Support deployment phase transitions',
    'Render checkout stage progress',
    'Fix step-up authentication state',
    'Add multi-pass parser diagnostics',
  ])('accepts domain language: %s', (title) => {
    expect(validateSemanticTasks([{ title }])).toEqual([])
  })

  it('validates present-continuous wrappers and reports every offending index', () => {
    expect(
      validateSemanticTasks([
        {
          title: 'Add authorization gates',
          activeForm: 'Implementing phase 1: gates',
        },
        { title: 'Phase 2: mirror' },
      ]).map(({ itemIndex }) => itemIndex)
    ).toEqual([0, 1])
  })
})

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
      { title: 'Register the goals sidebar issue' },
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
  it.each([
    { title: 'Report' },
    { title: 'Production release report', userSuppliedTitle: true },
    {
      title: 'Release results',
      description: 'What I did: deployed successfully.',
    },
  ])('steers run reports to the delivery record: $title', (input) => {
    expect(lintIssue(input)).toEqual([
      {
        code: 'ISSUE_LOOKS_LIKE_RUN_REPORT',
        severity: 'warning',
        message:
          'If this describes agent work already performed, use the execution.report workflow (execution=session id, bodyMarkdown, status="final", result) to attach the report to its Execution and Run, never a new Issue. An independently actionable reporting feature or bug can remain an Issue.',
      },
    ])
  })

  it('does not warn for ordinary work or partial word matches', () => {
    expect(lintIssue({ title: 'Fix reporter timeout' })).toEqual([])
  })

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
        title: 'Goals sidebar is hidden for entitled organizations',
        description: 'Goals sidebar is hidden for entitled organizations',
      }).map((lint) => lint.code)
    ).toContain('DESCRIPTION_RESTATES_TITLE')

    expect(
      lintIssue({
        title: 'Collect Claude Code activity automatically',
        description: 'Step 1: map the event classes. Then run the adapter.',
      }).map((lint) => lint.code)
    ).toContain('DESCRIPTION_CONTAINS_PROCEDURE')
  })

  it('flags overly long, code-heavy, meta-pointer and title-echo Issue summaries', () => {
    expect(
      lintIssue({
        title: 'Non-canonical API error envelopes',
        summary:
          '25+ proxy API routes under `/api/products`, `/api/modules`, `/api/features`, `/api/apps/[appId]/provisioning`, `/api/sessions/[id]` return `{ error: string }` instead of `{ data: null, error }`.',
      }).map((lint) => lint.code)
    ).toEqual(expect.arrayContaining(['SUMMARY_TOO_LONG', 'SUMMARY_CONTAINS_CODE']))

    expect(
      lintIssueSummary('Every module has docs', 'Phase 12 of plans/billing-docs.').map(
        (lint) => lint.code
      )
    ).toContain('SUMMARY_META_POINTER')

    expect(
      lintIssueSummary(
        'AI cost totals per Issue, Goal and Project',
        'Adds AI cost totals per Issue, Goal and Project.'
      ).map((lint) => lint.code)
    ).toContain('SUMMARY_RESTATES_TITLE')

    expect(
      lintIssue({
        title: 'AI cost totals per Project',
        summary:
          'Rolls up agent token spend and API-equivalent cost onto each Issue, Goal and Project.',
      })
    ).toEqual([])
  })

  it('flags Briefs missing Target design or Tests to write and non-canonical headings', () => {
    const findings = lintBriefStructure(
      '## Objective\nFix billing.\n\n## Done when\nTests pass.\n'
    ).map((lint) => lint.code)
    expect(findings).toEqual(
      expect.arrayContaining([
        'BRIEF_MISSING_TARGET_DESIGN',
        'BRIEF_MISSING_TESTS',
        'NON_CANONICAL_HEADING',
      ])
    )

    expect(
      lintBriefStructure(
        '## Objective\nFix billing.\n\n## Target design\nExact types.\n\n## Tests to write\n- billing.test.ts\n\n## Acceptance criteria\n- Checks pass.\n'
      )
    ).toEqual([])
  })
})

describe('goal lints', () => {
  it('warns on phase names and single-issue goals', () => {
    const codes = lintGoal({
      name: 'Phase 2',
      contributingIssueCount: 1,
    }).map((lint) => lint.code)
    expect(codes).toContain('GOAL_LOOKS_LIKE_PHASE')
    expect(codes).toContain('GOAL_SINGLE_ISSUE')
  })

  it('accepts outcome goals with multiple issues', () => {
    expect(
      lintGoal({
        name: 'Live View reports trustworthy agent activity',
        contributingIssueCount: 3,
      })
    ).toEqual([])
  })
})

describe('comment and grouping lints', () => {
  const codes = (body: string) => lintComment({ body }).map((l) => l.code)

  it.each([
    ['## Added scope\n- handle retries', 'COMMENT_LOOKS_LIKE_NEW_SCOPE'],
    ['**New tasks**\n- a', 'COMMENT_LOOKS_LIKE_NEW_SCOPE'],
    [
      'New tasks needed:\n1. Add API\n2. Add UI\n3. Add docs',
      'COMMENT_LOOKS_LIKE_NEW_SCOPE',
    ],
    ['Progress: wired the handler', 'PROGRESS_IN_COMMENT'],
    ['## Next steps\n- ship', 'PROGRESS_IN_COMMENT'],
    ['- [x] a\n- [ ] b\n- [x] c', 'PROGRESS_IN_COMMENT'],
    ['## Summary\nok\n## Verification\npass', 'REPORT_IN_COMMENT'],
    ['## Summary\nok\n## Changed files\n- a.ts', 'REPORT_IN_COMMENT'],
  ])('flags %j', (body, code) => {
    expect(codes(body)).toContain(code)
  })

  it.each([
    'Looks good, thanks!',
    'I think the progress bar component is the culprit here.',
    'Can you add scope to the next steps discussion?',
    '## Summary\nJust a short heading with the findings.',
    'Steps to reproduce:\n1. Open page\n2. Click\n3. Crash',
    '- [x] one done',
    'The summary and verification of this are in the PR.',
  ])('does not flag ordinary comment %j', (body) => {
    expect(codes(body)).toEqual([])
  })

  it('warns on ungrouped issues only at the threshold', () => {
    expect(lintUngroupedIssues({ ungroupedCount: 2 })).toEqual([])
    expect(lintUngroupedIssues({ ungroupedCount: 3 })[0]?.code).toBe(
      'ISSUES_WITHOUT_GROUPING'
    )
  })
})

describe('checkRecordWrite', () => {
  const long = 'word '.repeat(61)
  const goal = '## Summary\na\n\n### success measures\nb\n\n## Out of scope\nc'
  const objective = `## Objective\n${long}\n\n## Requirements\n- One.`
  const noGoal = 'Link its Goal (goal), or add a line "No Goal: <why>".'

  it.each([
    ['goal', 'create', { description: goal }, ['summary']],
    ['goal', 'update', { summary: ' ' }, ['summary']],
    ['goal', 'create', { summary: 's' }, ['"## Summary", "## Success measures", "## Out of scope"']],
    ['goal', 'update', { description: goal.replace('## Out of scope', '**Out of scope**') }, ['"## Out of scope"']],
    ['issue', 'create', { description: 'Short.' }, ['summary']],
    ['issue', 'create', { summary: 's', goal: 'g', description: long }, ['"## Objective"']],
    ['issue', 'create', { summary: 's', goal: 'g', type: 'Task', description: long }, ['"## Objective"']],
    ['issue', 'create', { summary: 's', type: 'feature' }, ['"## Problem or use case", "## Proposed capability"']],
    ['issue', 'update', { type: 'feature', description: '## Problem or use case\na' }, ['"## Proposed capability"']],
    ['issue', 'create', { summary: 's', type: 'bug', description: '## Steps to reproduce\na' }, ['"## Expected behaviour", "## Actual behaviour"']],
    ['issue', 'create', { summary: 's', typeKey: 'bug', description: 'Short.' }, ['"## Steps to reproduce", "## Expected behaviour", "## Actual behaviour"']],
    ['issue', 'update', { type: 'bug', description: '#### Steps to reproduce\na' }, ['"## Steps to reproduce"']],
    ['issue', 'create', { summary: 's', description: objective }, [noGoal]],
    ['issue', 'create', { summary: 's', description: `${objective}\n\nNo Goal:` }, [noGoal]],
    ['issue', 'create', { summary: 's', description: `${objective}\n\nNo Goal: single defect` }, [noGoal]],
    ['issue', 'create', { type: 'refactor', description: long }, ['summary', noGoal]],
  ])('refuses %s %s %j', (resource, action, input, expected) => {
    const problems = checkRecordWrite(resource, action, input)
    expect(problems).toHaveLength(expected.length)
    expected.forEach((text, index) => expect(problems[index]).toContain(text))
  })

  it.each([
    ['goal', 'update', { status: 'completed' }],
    ['issue', 'create', { summary: 's', goal: 'g', description: objective }],
    ['issue', 'create', { summary: 's', description: `${objective}\r\nNo Goal: single defect of the hooks.\r\n` }],
    ['issue', 'create', { summary: 's', description: 'a'.repeat(300) }],
    ['issue', 'create', { summary: 's', goal: 'g', type: 'refactor', description: long }],
    ['issue', 'create', { summary: 's', goal: 'g', type: 'own-type', description: long }],
    ['issue', 'update', { description: long }],
    ['issue', 'create', { summary: 's', type: 'task', typeKey: 'bug', description: 'Short.' }],
    ['issue', 'update', { type: 'bug' }],
    ['brief', 'create', {}],
    ['issue', 'delete', {}],
  ])('accepts %s %s %j', (resource, action, input) => {
    expect(checkRecordWrite(resource, action, input)).toEqual([])
  })

  it('accepts every example as a create', () => {
    for (const [kind, { example }] of Object.entries(RECORD_HEADINGS)) {
      const [resource, type] = kind.split(':')
      expect(
        checkRecordWrite(resource!, 'create', {
          summary: 's',
          description: example,
          ...(type ? { type } : {}),
        }),
        kind
      ).toEqual([])
    }
  })
})

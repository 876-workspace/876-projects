import { describe, expect, it } from 'vitest'
import { checkRecordWriting } from './work-lints.js'

describe('record writing', () => {
  it.each([
    ['description', 'P10: migrations, backfill, ...', 'DESCRIPTION_LABEL_CODE'],
    [
      'description',
      'P4, brief `briefs/P4-console.md`. Codex Sol high, systemd unit storage-P4.',
      'DESCRIPTION_LABEL_CODE',
    ],
    ['title', 'M1 CRUD completeness', 'TITLE_LABEL_CODE'],
    ['title', 'Invoices G3', 'TITLE_LABEL_CODE'],
    ['title', 'Deploy R-A', 'TITLE_LABEL_CODE'],
    ['title', 'Storage Wave 4', 'TITLE_LABEL_CODE'],
    ['title', 'Storage STO-11', 'TITLE_LABEL_CODE'],
    ['title', 'Storage STO-11.', 'TITLE_LABEL_CODE'],
    ['title', 'Storage [audit]', 'TITLE_LABEL_CODE'],
    ['title', 'Audit: customers CRUD', 'TITLE_LABEL_CODE'],
    ['title', 'Storage Gap: quota warnings', 'TITLE_LABEL_CODE'],
    [
      'description',
      '**P10:** Backfill existing organizations.',
      'DESCRIPTION_LABEL_CODE',
    ],
    ['description', 'Run with Codex Sol high.', 'RECORD_RUN_DETAIL'],
    ['description', 'Run Sonnet at high effort.', 'RECORD_RUN_DETAIL'],
    [
      'description',
      'Codex Sol high, systemd unit storage-P4.',
      'RECORD_RUN_DETAIL',
    ],
    ['description', 'model: gpt-6.2', 'RECORD_RUN_DETAIL'],
    ['description', 'Start the systemd unit storage-P4.', 'RECORD_RUN_DETAIL'],
    ['description', 'See `briefs/04-console.md`.', 'DESCRIPTION_FILE_POINTER'],
    [
      'description',
      '[Brief](briefs/04-console.md)',
      'DESCRIPTION_FILE_POINTER',
    ],
    ['description', '- `briefs/04-console.md`', 'DESCRIPTION_FILE_POINTER'],
  ] as const)('rejects %s %s', (field, text, code) => {
    expect(checkRecordWriting('issue', { [field]: text })).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        field,
        message: expect.stringMatching(`^${code}:`),
      })
    )
  })

  it.each([
    'Per-app sign-in rules',
    'Console security screens',
    'Sign-in policy settings',
    'Completed workers keep stalled status',
    'Invoice payment reminders',
    'Customer list filters by balance',
    'Billing client split into typed modules',
    'How other invoicing apps handle recurring billing',
    'Webhook signing guide',
    'Journeys for app sign-in policies',
    'Rotate the Resend API key',
    'Write the engineering writing standards',
    'Engineering writing standards written',
    'Where record templates live',
    'Handle TLS-1.3 storage connections',
    'Resource create, edit and delete coverage',
    'Customer create, edit and archive',
    '876 Invoice first release',
    'Remaining Requests module work',
    'Failing portal post page tests',
    'Document templates and personalization',
  ])('accepts handbook title %s', (title) => {
    expect(checkRecordWriting('issue', { title })).toEqual([])
  })

  it.each([
    'Storage entitlements deployed and verified',
    'Storage enforcement works',
    'Storage rules match the code',
    'Commercial state audited',
    'Requests are complete',
    'Portal post pages tests pass',
  ])('warns without blocking on %s', (title) => {
    expect(checkRecordWriting('issue', { title })).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: expect.stringContaining('TITLE_OUTCOME_CLAIM'),
      }),
    ])
  })

  it('keeps contextual links and priorities in prose, and run settings in Briefs', () => {
    expect(
      checkRecordWriting('issue', {
        description:
          'Address high priority storage issues from STO-11 in `billing.service.ts`. See `briefs/04-console.md` for context.',
      })
    ).toEqual([])
    expect(checkRecordWriting('goal', { summary: 'Use Opus.' })).toEqual([
      expect.objectContaining({ severity: 'warning', field: 'summary' }),
    ])
    expect(
      checkRecordWriting('issue', { title: 'Codex usage readings are wrong' })
    ).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: expect.stringContaining('RECORD_MODEL_MENTION'),
      }),
    ])
    expect(
      checkRecordWriting('issue', {
        description: 'Sol rises over the dashboard.',
      })
    ).toEqual([])
    expect(
      checkRecordWriting('brief', {
        title: 'Phase 1: Schema',
        description:
          'Run with Codex Sol, high effort, in the systemd unit storage-P4.',
      })
    ).toEqual([])
  })

  it('does not flag observed agents in evidence sections or quotes', () => {
    const report = [
      '## Issue',
      'The live view shows orchestrators as idle.',
      '',
      '## Actual behaviour (2026-12-20)',
      'Two orchestrators ran on Opus 5.5 high and Codex Sol xhigh.',
      '',
      '## Environment',
      'harness: claude on powerhouse',
      '',
      '## Expected behaviour',
      'Each orchestrator shows as working.',
      '',
      '> Observed: Sonnet at high effort stayed idle.',
      '',
      '```',
      'model: gpt-6.2',
      '```',
      'The `Gemini Neon low` worker never reported.',
    ].join('\n')
    expect(checkRecordWriting('issue', { description: report })).toEqual([])
  })

  it('names the section a run detail was found in', () => {
    const findings = checkRecordWriting('issue', {
      description: [
        '## Actual behaviour',
        'Opus high was used.',
        '',
        '## Acceptance criteria',
        '- Run with Codex Sol high.',
      ].join('\n'),
    })
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'error',
        message: expect.stringContaining(
          'RECORD_RUN_DETAIL: move "Codex Sol high" from the "Acceptance criteria" section to run settings'
        ),
      }),
    ])
    expect(
      checkRecordWriting('issue', { description: 'Run Sonnet at high effort.' })[0]
        ?.message
    ).toContain('from the description')
    expect(
      checkRecordWriting('issue', { title: 'Run Opus high on the import' })[0]
        ?.message
    ).toContain('from the title')
  })
})

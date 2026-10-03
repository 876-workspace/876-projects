import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GITHUB_ISSUE_PUBLICATION_POLICY,
  buildFormalIssueDraft,
  recommendGitHubPublication,
  formalIssueDocumentSchema,
  formalBugDocumentSchema,
  formalIssueTitleSchema,
  renderFormalIssueDocument,
  resolveGitHubIssueType,
  selectFormalAcceptanceCriteria,
} from './formal-issue'

describe('formal issue standard', () => {
  it('builds a reviewed projection without copying internal description', () => {
    const issue = {
      title: 'Add exports',
      description: 'Worker report: internal customer details',
    }
    const draft = buildFormalIssueDraft(issue, {
      type: 'feature',
      summary: 'Export invoices.',
    })
    expect(renderFormalIssueDocument(draft)).toBe(
      '## Summary\n\nExport invoices.'
    )
    expect(issue.description).toBe('Worker report: internal customer details')
    expect(
      buildFormalIssueDraft(
        issue,
        { type: 'task', objective: 'Export invoices.' },
        'Support exports'
      ).title
    ).toBe('Support exports')
  })

  it('recommends using explicit criteria separately from type or creation', () => {
    const formal = {
      durableObjective: true,
      repositoryDiscoverable: true,
      independentOfRun: true,
      usefulExternalDiscussion: true,
      implementationDetailOnly: false,
    }
    expect(recommendGitHubPublication(formal)).toEqual({
      recommendation: 'publish',
      reasons: [
        'Durable problem, capability or substantial technical objective',
        'Work belongs in repository issue discovery',
        'Work stands independently of an implementation run',
        'Discussion is useful outside the current session',
      ],
    })
    expect(
      recommendGitHubPublication({ ...formal, implementationDetailOnly: true })
        .recommendation
    ).toBe('keep-internal')
    expect(
      recommendGitHubPublication({ ...formal, independentOfRun: false })
        .recommendation
    ).toBe('needs-review')
  })

  it.each([
    '-----BEGIN PRIVATE KEY-----',
    'ghp_abcdefghijklmnopqrstuvwxyz',
    'github_pat_abcdefghijklmnopqrstuvwxyz',
    'sk_live_abcdefghijklmnop',
    '<!-- 876-projects-publication: extpub_abcdefgh -->',
  ])('rejects known credential or marker content', (summary) => {
    expect(
      formalIssueDocumentSchema.safeParse({
        type: 'feature',
        title: 'Add exports',
        summary,
      }).success
    ).toBe(false)
  })

  it('renders a complete feature in canonical order', () => {
    const document = formalIssueDocumentSchema.parse({
      type: 'feature',
      title: 'Add customer-specific price lists',
      summary: 'Apply customer pricing.',
      problem: 'One price cannot serve every customer.',
      desiredBehavior: 'Select customer pricing.',
      requirements: ['Support assigned lists'],
      scope: ['New invoices'],
      outOfScope: ['Historical invoices'],
      acceptanceCriteria: ['Assigned prices apply'],
      additionalContext: '[Design](https://example.com)',
    })
    expect(renderFormalIssueDocument(document)).toBe(
      '## Summary\n\nApply customer pricing.\n\n## Problem\n\nOne price cannot serve every customer.\n\n' +
        '## Desired behavior\n\nSelect customer pricing.\n\n## Requirements\n\n- Support assigned lists\n\n' +
        '## Scope\n\n- New invoices\n\n## Out of scope\n\n- Historical invoices\n\n' +
        '## Acceptance criteria\n\n- [ ] Assigned prices apply\n\n## Additional context\n\n[Design](https://example.com)'
    )
  })

  it('renders bug diagnostics with optional reproduction', () => {
    const document = formalBugDocumentSchema.parse({
      type: 'bug',
      title: 'Invoice totals omit discounts',
      summary: 'Totals are incorrect.',
      affectedArea: 'Books',
      currentBehavior: 'Discounts are ignored.',
      expectedBehavior: 'Discounts reduce totals.',
      reproductionSteps: ['Create invoice', 'Apply discount'],
      impact: 'Customers overpay.',
      acceptanceCriteria: ['Discounts reduce totals'],
    })
    expect(renderFormalIssueDocument(document)).toBe(
      '## Summary\n\nTotals are incorrect.\n\n## Affected area\n\nBooks\n\n' +
        '## Current behavior\n\nDiscounts are ignored.\n\n## Expected behavior\n\nDiscounts reduce totals.\n\n' +
        '## Steps to reproduce\n\n1. Create invoice\n2. Apply discount\n\n## Impact\n\nCustomers overpay.\n\n' +
        '## Acceptance criteria\n\n- [ ] Discounts reduce totals'
    )
    expect(
      renderFormalIssueDocument({ ...document, reproductionSteps: [] })
    ).not.toContain('Steps to reproduce')
  })

  it('renders a task without user-story syntax or duplicate summary', () => {
    const document = formalIssueDocumentSchema.parse({
      type: 'task',
      title: 'Migrate service authentication',
      objective: 'Replace legacy secrets.',
      context: 'Legacy credentials expire.',
      scope: ['Projects API'],
      completionCriteria: ['Clients authenticate with service tokens'],
      references: ['ADR 12'],
    })
    expect(renderFormalIssueDocument(document)).toBe(
      '## Objective\n\nReplace legacy secrets.\n\n## Context\n\nLegacy credentials expire.\n\n' +
        '## Scope\n\n- Projects API\n\n## Completion criteria\n\n- [ ] Clients authenticate with service tokens\n\n' +
        '## References\n\n- ADR 12'
    )
  })

  it('omits absent sections and empty arrays; retains Markdown context', () => {
    const document = formalIssueDocumentSchema.parse({
      type: 'feature',
      title: 'Support exports',
      summary: '**Export** invoices.',
      requirements: ['Keep ordering\nIncluding variants'],
    })
    expect(renderFormalIssueDocument(document)).toBe(
      '## Summary\n\n**Export** invoices.\n\n## Requirements\n\n- Keep ordering\n  Including variants'
    )
  })

  it.each([
    '[BUG] Incorrect total',
    '[FEATURE] Add exports',
    '[TASK] Migrate',
    'SHOP-83 Add prices',
    'Title\nInjected',
  ])('rejects unsuitable title %s', (title) => {
    expect(formalIssueTitleSchema.safeParse(title).success).toBe(false)
  })

  it('validates required fields and excludes arbitrary Delivery properties', () => {
    expect(
      formalIssueDocumentSchema.safeParse({
        type: 'bug',
        title: 'Wrong total',
        summary: 'Incorrect',
      }).success
    ).toBe(false)
    expect(
      formalIssueDocumentSchema.safeParse({
        type: 'feature',
        title: 'Add exports',
        summary: 'Export',
        implementationPlan: 'secret',
      }).success
    ).toBe(false)
    expect(
      formalIssueDocumentSchema.safeParse({
        type: 'feature',
        title: 'Add exports',
        summary: 'Export',
        scope: [''],
      }).success
    ).toBe(false)
  })

  it('rejects security-sensitive publication', () => {
    const document = formalIssueDocumentSchema.parse({
      type: 'task',
      title: 'Rotate credentials',
      objective: 'Investigate incident.',
      securitySensitive: true,
    })
    expect(() => renderFormalIssueDocument(document)).toThrow(
      'Security-sensitive'
    )
  })

  it('appends a validated opaque publication marker', () => {
    const document = formalIssueDocumentSchema.parse({
      type: 'task',
      title: 'Migrate auth',
      objective: 'Replace auth.',
    })
    expect(renderFormalIssueDocument(document, 'extpub_abcdefgh')).toBe(
      '## Objective\n\nReplace auth.\n\n<!-- 876-projects-publication: extpub_abcdefgh; schema=1 -->'
    )
    expect(() => renderFormalIssueDocument(document, 'extpub_x -->')).toThrow()
  })

  it('uses explicit type mappings and requires selection for unmapped custom types', () => {
    expect(resolveGitHubIssueType('story', { story: 'Feature' })).toBe(
      'Feature'
    )
    expect(resolveGitHubIssueType('custom', {})).toBeNull()
    expect(resolveGitHubIssueType('custom', {}, 'Task')).toBe('Task')
    expect(resolveGitHubIssueType('Feature', {})).toBeNull()
    expect(resolveGitHubIssueType('toString', {})).toBeNull()
    expect(DEFAULT_GITHUB_ISSUE_PUBLICATION_POLICY).toBe('suggest')
  })

  it('keeps verification out of formal acceptance criteria', () => {
    expect(
      selectFormalAcceptanceCriteria([
        { kind: 'product', text: 'Assigned prices apply' },
        { kind: 'behavior', text: 'Finalized invoices remain unchanged' },
        { kind: 'technical', text: 'API supports cursor pagination' },
        { kind: 'verification', text: 'pnpm test passes' },
      ])
    ).toEqual([
      'Assigned prices apply',
      'Finalized invoices remain unchanged',
      'API supports cursor pagination',
    ])
  })
})

import { describe, expect, it } from 'vitest'

import {
  cloneProjectBodySchema,
  createIssueTemplateBodySchema,
  createTemplateBodySchema,
  instantiateTemplateBodySchema,
  issueTemplateDefinitionSchema,
  previewTemplateBodySchema,
  saveAsTemplateBodySchema,
  templateDefinitionSchema,
  updateTemplateBodySchema,
  updateIssueTemplateBodySchema,
} from '../templates.schemas.js'

const MINIMAL_DEFINITION = { schemaVersion: 1 } as const

describe('issueTemplateDefinitionSchema', () => {
  it('accepts defaults and twenty direct sub-issue blueprints', () => {
    const definition = {
      schemaVersion: 1,
      defaults: { titlePrefix: '[Bug]', stateKey: 'todo', priority: 'high' },
      subIssues: Array.from({ length: 20 }, (_, i) => ({ title: `Step ${i}` })),
    }
    expect(issueTemplateDefinitionSchema.parse(definition)).toEqual(definition)
  })

  it('rejects more than twenty sub-issues', () => {
    expect(issueTemplateDefinitionSchema.safeParse({
      schemaVersion: 1,
      defaults: {},
      subIssues: Array.from({ length: 21 }, () => ({ title: 'Step' })),
    }).success).toBe(false)
  })

  it('rejects invalid state keys and unsupported schema versions', () => {
    expect(issueTemplateDefinitionSchema.safeParse({
      schemaVersion: 1, defaults: { stateKey: 'Not a state' },
    }).success).toBe(false)
    expect(issueTemplateDefinitionSchema.safeParse({
      schemaVersion: 2, defaults: {},
    }).success).toBe(false)
  })
})

describe('Issue template request schemas', () => {
  it('accepts tenant and Team scopes and preserves defaults', () => {
    const definition = { schemaVersion: 1, defaults: { estimate: 3, labelIds: ['label_1'] } }
    expect(createIssueTemplateBodySchema.parse({ name: 'Bug', definition }))
      .toEqual({ name: 'Bug', definition })
    expect(createIssueTemplateBodySchema.parse({ name: 'Bug', teamId: 'team_1', definition }).teamId)
      .toBe('team_1')
  })

  it('rejects blank Team IDs, unknown fields, and empty updates', () => {
    const definition = { schemaVersion: 1, defaults: {} }
    expect(createIssueTemplateBodySchema.safeParse({ name: 'Bug', teamId: ' ', definition }).success).toBe(false)
    expect(createIssueTemplateBodySchema.safeParse({ name: 'Bug', definition, unknown: true }).success).toBe(false)
    expect(updateIssueTemplateBodySchema.safeParse({}).success).toBe(false)
    expect(updateIssueTemplateBodySchema.safeParse({ teamId: 'team_1' }).success).toBe(false)
  })
})

describe('templateDefinitionSchema', () => {
  it('accepts a minimal definition', () => {
    expect(templateDefinitionSchema.safeParse(MINIMAL_DEFINITION).success).toBe(
      true
    )
  })

  it('rejects an unknown schema version', () => {
    expect(
      templateDefinitionSchema.safeParse({ schemaVersion: 2 }).success
    ).toBe(false)
  })

  it('rejects non-kebab work item type keys', () => {
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        workItems: [
          { ref: 'a', title: 'A', typeKey: 'NotAKebab', stateKey: 'todo' },
        ],
      }).success
    ).toBe(false)
  })

  it('rejects unknown priorities', () => {
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        workItems: [
          {
            ref: 'a',
            title: 'A',
            typeKey: 'task',
            stateKey: 'todo',
            priority: 'whenever',
          },
        ],
      }).success
    ).toBe(false)
  })

  it('requires exactly one of amountMinor or hours on budgets', () => {
    const scope = { scope: 'project', thresholdPercent: 80 } as const
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        budgetDefaults: [{ ...scope }],
      }).success
    ).toBe(false)
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        budgetDefaults: [{ ...scope, amountMinor: 10, hours: 2 }],
      }).success
    ).toBe(false)
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        budgetDefaults: [{ ...scope, hours: 2 }],
      }).success
    ).toBe(true)
  })

  it('requires goalRef exactly for goal budgets', () => {
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        budgetDefaults: [{ scope: 'goal', hours: 2 }],
      }).success
    ).toBe(false)
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        budgetDefaults: [{ scope: 'project', hours: 2, goalRef: 'goal-a' }],
      }).success
    ).toBe(false)
  })

  it('requires fixedFeeAmount for fixed-fee billing', () => {
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        project: { billingMethod: 'fixed-fee' },
      }).success
    ).toBe(false)
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        project: { billingMethod: 'fixed-fee', fixedFeeAmount: 1000 },
      }).success
    ).toBe(true)
  })

  it('accepts updateCadence, labels, pinnedResources, and defaultSavedViews while preserving v1 compatibility', () => {
    const parsed = templateDefinitionSchema.safeParse({
      schemaVersion: 1,
      project: {
        updateCadence: 'biweekly',
        labels: ['platform', 'q4'],
        pinnedResources: [
          {
            kind: 'external-link',
            url: 'https://docs.example.com/runbook',
            title: 'Runbook',
          },
        ],
        defaultSavedViews: [
          {
            name: 'Active blockers',
            description: 'Blocked issues',
            subjectType: 'issue',
            display: { layout: 'board' },
          },
        ],
      },
    })
    expect(parsed.success).toBe(true)
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        project: { updateCadence: 'hourly' },
      }).success
    ).toBe(false)
  })
})

describe('template pinned resources and saved views', () => {
  const withPin = (url: string) => ({
    schemaVersion: 1,
    project: { pinnedResources: [{ url }] },
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'ftp://example.com/file',
    'https://user:pw@example.com/private',
    'not a url',
  ])('rejects pinned resource URL %s', (url) => {
    expect(templateDefinitionSchema.safeParse(withPin(url)).success).toBe(false)
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        pinnedResources: [{ url }],
      }).success
    ).toBe(false)
  })

  it('rejects a credentialed pin in a create-template body', () => {
    expect(
      createTemplateBodySchema.safeParse({
        key: 'pack',
        name: 'Pack',
        definition: withPin('https://user:pw@host.example/x'),
      }).success
    ).toBe(false)
  })

  it('accepts a plain https pinned resource', () => {
    expect(
      templateDefinitionSchema.safeParse(withPin('https://example.com/a'))
        .success
    ).toBe(true)
  })

  it('rejects saved view filters that the live saved-view schema rejects', () => {
    for (const filters of [
      'not-filters',
      { v: 1, root: { kind: 'bogus' } },
      { v: 99 },
    ])
      expect(
        templateDefinitionSchema.safeParse({
          schemaVersion: 1,
          defaultSavedViews: [{ name: 'Bad', subjectType: 'issue', filters }],
        }).success
      ).toBe(false)
  })

  it('rejects saved view display that the live saved-view schema rejects', () => {
    expect(
      templateDefinitionSchema.safeParse({
        schemaVersion: 1,
        project: {
          defaultSavedViews: [
            { name: 'Bad', display: { layout: 'not-a-layout' } },
          ],
        },
      }).success
    ).toBe(false)
  })
})

describe('template request schemas', () => {
  it('creates a template with key, name, and definition', () => {
    const parsed = createTemplateBodySchema.safeParse({
      key: 'sprint-pack',
      name: 'Sprint pack',
      definition: MINIMAL_DEFINITION,
    })
    expect(parsed.success).toBe(true)
  })

  it('rejects template updates with no fields', () => {
    expect(updateTemplateBodySchema.safeParse({}).success).toBe(false)
  })

  it('requires a start date for preview and instantiate', () => {
    expect(
      previewTemplateBodySchema.safeParse({ startDate: 100 }).success
    ).toBe(true)
    expect(
      instantiateTemplateBodySchema.safeParse({ name: 'X', startDate: 100 })
        .success
    ).toBe(true)
    expect(instantiateTemplateBodySchema.safeParse({ name: 'X' }).success).toBe(
      false
    )
  })

  it('allows clones without a start date and templates without a name', () => {
    expect(
      cloneProjectBodySchema.safeParse({ name: 'Copy', startDate: null })
        .success
    ).toBe(true)
    expect(
      saveAsTemplateBodySchema.safeParse({ key: 'copy-pack' }).success
    ).toBe(true)
  })
})

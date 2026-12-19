import { describe, expect, it } from 'vitest'

import { requiredChangeLines } from './docs-unit-tools.js'

describe('requiredChangeLines (D09, D10)', () => {
  it('lists each change with its publication and reason, and unrelated gaps as a count', () => {
    const lines = requiredChangeLines({
      depth: 'standard',
      gate: 'contracts',
      profile: null,
      repoWrites: false,
      covered: [],
      missing: [],
      templates: {},
      completionBlocked: true,
      requiredChanges: [
        {
          entityKey: 'sdk-method:packages/sdk/issues.create',
          kind: 'sdk-method',
          unitKind: 'sdk-method',
          action: 'update',
          publication: {
            kind: 'sdk-reference',
            slug: 'sdk-reference',
            exists: true,
          },
          pageKey: 'sdk/issues/create',
          missingFields: ['returns'],
          template: '',
          reason: 'issues.create changed in packages/sdk/src/issues.ts.',
          satisfied: false,
        },
        {
          entityKey: 'type:packages/sdk/IssueCreateInput',
          kind: 'type',
          unitKind: 'type',
          action: 'create',
          publication: {
            kind: 'sdk-reference',
            slug: 'sdk-reference',
            exists: false,
          },
          pageKey: null,
          missingFields: [],
          template: '',
          reason: 'issues.create uses IssueCreateInput, which has no page.',
          satisfied: true,
        },
      ],
      unrelatedGaps: {
        count: 12,
        items: [
          {
            entityKey: 'sdk-method:packages/sdk/goals.list',
            kind: 'sdk-method',
            state: 'missing',
          },
        ],
      },
    })
    expect(lines).toEqual([
      'Required documentation: 2 changes; completion is blocked until each has a draft.',
      'update sdk-method:packages/sdk/issues.create in sdk-reference; missing returns\n  issues.create changed in packages/sdk/src/issues.ts.',
      'create type:packages/sdk/IssueCreateInput in sdk-reference (not provisioned yet; docs.write provisions it) [draft saved]\n  issues.create uses IssueCreateInput, which has no page.',
      'Unrelated gaps (do not block this change): 12, for example sdk-method:packages/sdk/goals.list.',
    ])
  })
})

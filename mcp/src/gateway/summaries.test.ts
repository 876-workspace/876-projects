import { describe, expect, it } from 'vitest'

import { operationSummary, resourceSummary } from './summaries.js'

describe('summaries', () => {
  it('takes the first sentence without legacy tool names', () => {
    expect(
      operationSummary(
        {
          id: 'issue.get',
          description:
            'Retrieve one Issue by key. Use issue.update to change it.',
        },
        ['issue.get', 'issue.update']
      )
    ).toBe('Retrieve one Issue by key')
    expect(
      operationSummary(
        {
          id: 'x.get',
          description: 'x_get: Load the thing, then call x_list for more.',
        },
        ['x_get', 'x_list']
      )
    ).not.toContain('x_get')
  })

  it('caps a summary at 110 characters', () => {
    const summary = operationSummary(
      { id: 'a.b', description: `${'word '.repeat(60)}end.` },
      []
    )
    expect(summary.length).toBeLessThanOrEqual(110)
    expect(summary.endsWith('…')).toBe(true)
  })

  it('leaves a TODO when nothing meaningful remains', () => {
    expect(operationSummary({ id: 'a.b', description: 'a_b.' }, ['a_b'])).toBe(
      'TODO(guidance): summary for a.b'
    )
  })

  it('has a summary for each documented resource and a TODO for an unknown one', () => {
    expect(resourceSummary('run_step')).toBe('A phase of a Run')
    expect(resourceSummary('workflow')).toBe(
      'Multi-step operations you run with projects_workflow'
    )
    expect(resourceSummary('nothing')).toBe('TODO(guidance): resource summary')
  })
})

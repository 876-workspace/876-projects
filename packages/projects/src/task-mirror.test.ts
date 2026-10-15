import { describe, expect, it } from 'vitest'
import {
  reconcileTodoSnapshot,
  stripParentheticalSuffix,
  todoTitlesMatch,
} from './task-mirror'

describe('native todo mirror identity', () => {
  it('strips harness-added parenthetical suffixes', () => {
    expect(
      stripParentheticalSuffix('Materialize runtime modules... (task 7)')
    ).toBe('Materialize runtime modules...')
  })

  it('matches renamed items by normalized title and activeForm', () => {
    expect(
      todoTitlesMatch(
        'Materialize runtime modules...',
        'Materialize runtime modules... (task 7)'
      )
    ).toBe(true)
    expect(
      todoTitlesMatch(
        'Map Muse events',
        'Map Muse tool events into runtime events'
      )
    ).toBe(false)
    expect(
      todoTitlesMatch(
        'Map Muse events',
        'Write the invoice template',
        'Mapping Muse events',
        'Mapping Muse events'
      )
    ).toBe(true)
  })

  it('reconciles snapshots without duplicating renamed items', () => {
    const result = reconcileTodoSnapshot(
      [
        {
          title: 'Materialize runtime modules... (task 7)',
          status: 'in-progress',
        },
        { title: 'Add observer tests', status: 'pending' },
      ],
      [
        {
          taskId: 'task_1',
          externalTaskId: 'ext_1',
          title: 'Materialize runtime modules...',
        },
      ]
    )

    expect(result.decisions.get(0)).toMatchObject({
      kind: 'matched',
      taskId: 'task_1',
    })
    expect(result.decisions.get(1)).toEqual({ kind: 'create' })
    expect(result.removed).toEqual([])
  })

  it('marks missing items removed instead of deleting history', () => {
    const result = reconcileTodoSnapshot(
      [{ title: 'Add observer tests', status: 'pending' }],
      [
        {
          taskId: 'task_1',
          externalTaskId: 'ext_1',
          title: 'Materialize runtime modules...',
        },
      ]
    )

    expect(result.removed).toEqual([
      {
        taskId: 'task_1',
        externalTaskId: 'ext_1',
        title: 'Materialize runtime modules...',
      },
    ])
  })

  it('prefers stable native IDs when the harness exposes them', () => {
    const result = reconcileTodoSnapshot(
      [
        {
          nativeId: 'ext_9',
          title: 'Completely reworded item',
          status: 'pending',
        },
      ],
      [{ taskId: 'task_9', externalTaskId: 'ext_9', title: 'Original wording' }]
    )

    expect(result.decisions.get(0)).toMatchObject({
      kind: 'matched',
      taskId: 'task_9',
    })
  })

  it('keeps numeric and short sibling distinctions', () => {
    expect(
      todoTitlesMatch('Phase 1 authorization', 'Phase 2 authorization')
    ).toBe(false)
    expect(todoTitlesMatch('Add API tests', 'Add UI tests')).toBe(false)
    expect(todoTitlesMatch('Add runtime tests', 'Add UI tests')).toBe(false)
  })

  it('creates a new identity when fuzzy candidates are ambiguous', () => {
    const result = reconcileTodoSnapshot(
      [{ title: 'Add runtime API authorization tests', status: 'pending' }],
      [
        {
          taskId: 'a',
          externalTaskId: 'a',
          title: 'Add runtime API authorization regression tests',
        },
        {
          taskId: 'b',
          externalTaskId: 'b',
          title: 'Add runtime API authorization integration tests',
        },
      ]
    )
    expect(result.decisions.get(0)).toEqual({ kind: 'create' })
  })
})

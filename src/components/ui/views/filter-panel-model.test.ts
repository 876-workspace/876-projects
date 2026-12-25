import { VIEW_FILTER_LIMITS, type ResourceViewField } from '@876/projects/views'
import { describe, expect, it } from 'vitest'

import {
  ROOT_ID,
  addConditionAfter,
  addConditionTo,
  addGroupTo,
  canAddGroup,
  countConditions,
  draftErrors,
  fromDraft,
  groupDepth,
  moveWithinGroup,
  removeNode,
  toDraft,
  updateCondition,
} from './filter-panel-model'
import { testCustomerViews } from './test-fixtures'

const fieldsById = testCustomerViews.fieldsById as Record<
  string,
  ResourceViewField
>
const name = fieldsById.name!

describe('filter panel model', () => {
  it('round-trips a filter through the draft and drops empty groups', () => {
    const filter = {
      logic: 'and' as const,
      conditions: [
        { field: 'name', operator: 'contains' as const, value: 'a' },
        {
          logic: 'or' as const,
          conditions: [
            { field: 'email', operator: 'contains' as const, value: 'b' },
          ],
        },
      ],
    }
    expect(fromDraft(toDraft(filter))).toEqual(filter)
    expect(fromDraft(toDraft(undefined))).toBeUndefined()
  })

  it('adds a row after another row and at the end of a group', () => {
    let root = addConditionTo(toDraft(undefined), ROOT_ID, name)
    const first = root.children[0]!.id
    root = addConditionAfter(root, first, name)
    root = addConditionTo(root, ROOT_ID, name)
    expect(root.children).toHaveLength(3)
    expect(root.children[0]!.id).toBe(first)
  })

  it('runs a new row only once someone has changed it', () => {
    const added = addConditionTo(toDraft(undefined), ROOT_ID, name)
    expect(fromDraft(added)).toBeUndefined()
    expect(draftErrors(added, fieldsById).size).toBe(0)
    const chosen = updateCondition(added, added.children[0]!.id, {
      field: 'name',
      operator: 'contains',
      value: 'a',
    })
    expect(fromDraft(chosen)?.conditions).toHaveLength(1)
  })

  it('nests groups to depth 3 and no further', () => {
    let root = addConditionTo(toDraft(undefined), ROOT_ID, name)
    expect(canAddGroup(root, ROOT_ID)).toBe(true)
    root = addGroupTo(root, ROOT_ID, name)
    const second = root.children.find((child) => child.kind === 'group')!
    expect(groupDepth(root, second.id)).toBe(2)
    expect(canAddGroup(root, second.id)).toBe(true)
    root = addGroupTo(root, second.id, name)
    const third = (
      root.children.find((child) => child.kind === 'group') as typeof root
    ).children.find((child) => child.kind === 'group')!
    expect(groupDepth(root, third.id)).toBe(VIEW_FILTER_LIMITS.maxDepth)
    expect(canAddGroup(root, third.id)).toBe(false)
    expect(addGroupTo(root, third.id, name)).toBe(root)
  })

  it('stops adding rows at the condition limit', () => {
    let root = toDraft(undefined)
    for (let i = 0; i < VIEW_FILTER_LIMITS.maxConditions + 5; i += 1) {
      root = addConditionTo(root, ROOT_ID, name)
    }
    expect(countConditions(root)).toBe(VIEW_FILTER_LIMITS.maxConditions)
  })

  it('removes a row and the group it empties', () => {
    let root = addConditionTo(toDraft(undefined), ROOT_ID, name)
    root = addGroupTo(root, ROOT_ID, name)
    const group = root.children.find((child) => child.kind === 'group') as
      typeof root | undefined
    const only = group!.children[0]!.id
    root = removeNode(root, only)
    expect(root.children.some((child) => child.kind === 'group')).toBe(false)
  })

  it('moves a row within its group only', () => {
    let root = addConditionTo(toDraft(undefined), ROOT_ID, name)
    root = addConditionTo(root, ROOT_ID, name)
    const [a, b] = root.children.map((child) => child.id)
    root = moveWithinGroup(root, a!, 1)
    expect(root.children.map((child) => child.id)).toEqual([b, a])
    expect(moveWithinGroup(root, a!, 9).children.at(-1)!.id).toBe(a)
  })

  it('reports an error for an invalid row and none for a valid one', () => {
    let root = toDraft({
      logic: 'and',
      conditions: [{ field: 'name', operator: 'contains', value: 'a' }],
    })
    expect(draftErrors(root, fieldsById).size).toBe(0)
    root = toDraft({
      logic: 'and',
      conditions: [{ field: 'name', operator: 'contains', value: '' }],
    })
    expect(draftErrors(root, fieldsById).size).toBe(1)
  })
})

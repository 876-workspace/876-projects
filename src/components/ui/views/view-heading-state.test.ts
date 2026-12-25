import { describe, expect, it } from 'vitest'

import { deriveHeadingState } from './view-heading-state'

type Controller = Parameters<typeof deriveHeadingState>[0]

const filter = {
  operator: 'and',
  conditions: [{ field: 'status', operator: 'is', value: 'paid' }],
} as unknown as NonNullable<Controller['activeFilter']>

const standard = {
  activeFilter: undefined,
  activeSavedView: null,
  isModified: false,
  conflict: false,
  viewEditor: null,
  unavailableViewRef: null,
} as unknown as Controller

const saved = (canEdit: boolean) =>
  ({
    ...standard,
    activeSavedView: { id: 'v1', name: 'Mine', canEdit, ownerName: 'Ana' },
  }) as unknown as Controller

describe('deriveHeadingState', () => {
  it('offers nothing beside the title on a standard view', () => {
    for (const available of [true, false]) {
      const state = deriveHeadingState(standard, available)
      expect(state.kind).toBe('standard')
      expect(state.commitActions).toEqual([])
    }
  })

  it('offers Save as view and Clear on a filtered standard view', () => {
    const state = deriveHeadingState({ ...standard, activeFilter: filter })
    expect(state.kind).toBe('standard-filtered')
    expect(state.conditionCount).toBe(1)
    expect(state.commitActions).toEqual(['save-as-view', 'clear'])
  })

  it('offers Save and Discard on a changed view the person can edit', () => {
    const state = deriveHeadingState({ ...saved(true), isModified: true })
    expect(state.kind).toBe('modified')
    expect(state.commitActions).toEqual(['save-changes', 'discard'])
    expect(state.sharedBy).toBeNull()
  })

  it('offers Save as new and Discard on a changed view shared with them', () => {
    const state = deriveHeadingState({ ...saved(false), isModified: true })
    expect(state.kind).toBe('modified-readonly')
    expect(state.commitActions).toEqual(['save-as-new', 'discard'])
    expect(state.sharedBy).toBe('Ana')
  })

  it('offers Reload latest and Save as new after a conflict', () => {
    const state = deriveHeadingState({
      ...saved(true),
      isModified: true,
      conflict: true,
    })
    expect(state.commitActions).toEqual(['reload-latest', 'save-as-new'])
  })

  it('has no commit actions in edit mode', () => {
    const state = deriveHeadingState({
      ...saved(true),
      isModified: true,
      viewEditor: { mode: 'edit' } as Controller['viewEditor'],
    })
    expect(state.kind).toBe('editing')
    expect(state.commitActions).toEqual([])
  })
})

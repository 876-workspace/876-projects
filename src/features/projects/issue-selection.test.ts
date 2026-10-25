import { describe, expect, it } from 'vitest'

import {
  createIssueSelectionState,
  issueSelectionReducer,
  type IssueSelectionState,
} from './issue-selection.js'

const IDS = ['issue_1', 'issue_2', 'issue_3', 'issue_4']

function selected(state: IssueSelectionState): string[] {
  return [...state.selectedIds].sort()
}

describe('issueSelectionReducer', () => {
  it('toggles an issue on and off and tracks the anchor', () => {
    const first = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_2',
    })
    expect(selected(first)).toEqual(['issue_2'])
    expect(first.anchorId).toBe('issue_2')
    expect(first.highlightedId).toBe('issue_2')

    const second = issueSelectionReducer(first, {
      type: 'toggle',
      id: 'issue_2',
    })
    expect(selected(second)).toEqual([])
    expect(second.anchorId).toBe('issue_2')
  })

  it('selects a range in the forward direction from the anchor', () => {
    const anchored = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_1',
    })
    const ranged = issueSelectionReducer(anchored, {
      type: 'select-range',
      toId: 'issue_3',
      orderedIds: IDS,
    })

    expect(selected(ranged)).toEqual(['issue_1', 'issue_2', 'issue_3'])
    expect(ranged.anchorId).toBe('issue_1')
    expect(ranged.highlightedId).toBe('issue_3')
  })

  it('selects a range in the backward direction from the anchor', () => {
    const anchored = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_4',
    })
    const ranged = issueSelectionReducer(anchored, {
      type: 'select-range',
      toId: 'issue_2',
      orderedIds: IDS,
    })

    expect(selected(ranged)).toEqual(['issue_2', 'issue_3', 'issue_4'])
    expect(ranged.anchorId).toBe('issue_4')
  })

  it('replaces earlier non-contiguous selection with the range', () => {
    const first = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_1',
    })
    const second = issueSelectionReducer(first, {
      type: 'toggle',
      id: 'issue_4',
    })
    const ranged = issueSelectionReducer(second, {
      type: 'select-range',
      toId: 'issue_2',
      orderedIds: IDS,
    })

    expect(selected(ranged)).toEqual(['issue_2', 'issue_3', 'issue_4'])
    expect(ranged.anchorId).toBe('issue_4')
  })

  it('selects only the endpoint when no anchor is present', () => {
    const ranged = issueSelectionReducer(createIssueSelectionState(), {
      type: 'select-range',
      toId: 'issue_3',
      orderedIds: IDS,
    })

    expect(selected(ranged)).toEqual(['issue_3'])
    expect(ranged.anchorId).toBe('issue_3')
  })

  it('uses the highlighted row as the anchor when none was set', () => {
    const highlighted = issueSelectionReducer(createIssueSelectionState(), {
      type: 'highlight',
      id: 'issue_2',
    })
    const ranged = issueSelectionReducer(highlighted, {
      type: 'select-range',
      toId: 'issue_3',
      orderedIds: IDS,
    })

    expect(selected(ranged)).toEqual(['issue_2', 'issue_3'])
    expect(ranged.anchorId).toBe('issue_2')
  })

  it('selects all visible issues', () => {
    const state = issueSelectionReducer(createIssueSelectionState(), {
      type: 'select-all',
      orderedIds: IDS,
    })

    expect(selected(state)).toEqual(IDS)
    expect(state.anchorId).toBe('issue_1')
    expect(state.highlightedId).toBe('issue_1')
  })

  it('clears every selection field', () => {
    const selectedState = issueSelectionReducer(createIssueSelectionState(), {
      type: 'select-all',
      orderedIds: IDS,
    })
    const cleared = issueSelectionReducer(selectedState, { type: 'clear' })

    expect(selected(cleared)).toEqual([])
    expect(cleared.anchorId).toBeNull()
    expect(cleared.highlightedId).toBeNull()
  })

  it('prunes ids that left the visible result set', () => {
    const selectedState = issueSelectionReducer(createIssueSelectionState(), {
      type: 'select-all',
      orderedIds: IDS,
    })
    const pruned = issueSelectionReducer(selectedState, {
      type: 'prune',
      orderedIds: ['issue_2', 'issue_4'],
    })

    expect(selected(pruned)).toEqual(['issue_2', 'issue_4'])
    expect(pruned.anchorId).toBeNull()
  })

  it('drops the anchor and highlight when they leave the visible set', () => {
    const anchored = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_1',
    })
    const pruned = issueSelectionReducer(anchored, {
      type: 'prune',
      orderedIds: ['issue_2', 'issue_3'],
    })

    expect(selected(pruned)).toEqual([])
    expect(pruned.anchorId).toBeNull()
    expect(pruned.highlightedId).toBeNull()
  })

  it('keeps state identity when pruning changes nothing', () => {
    const selectedState = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_2',
    })
    const pruned = issueSelectionReducer(selectedState, {
      type: 'prune',
      orderedIds: IDS,
    })

    expect(pruned).toBe(selectedState)
  })

  it('updates the highlighted row without touching the selection', () => {
    const selectedState = issueSelectionReducer(createIssueSelectionState(), {
      type: 'toggle',
      id: 'issue_1',
    })
    const highlighted = issueSelectionReducer(selectedState, {
      type: 'highlight',
      id: 'issue_3',
    })

    expect(selected(highlighted)).toEqual(['issue_1'])
    expect(highlighted.highlightedId).toBe('issue_3')
  })
})

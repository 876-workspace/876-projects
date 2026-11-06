import { describe, expect, it } from 'vitest'

import { groupLabels, toggleLabelSelection } from './label-groups.js'

const labels = [
  { id: 'bug', name: 'bug' },
  { id: 'g', name: 'Size', isGroup: true },
  { id: 's', name: 'small', parentId: 'g' },
  { id: 'l', name: 'large', parentId: 'g' },
]

describe('label groups', () => {
  it('sections groups with their children', () => {
    const r = groupLabels(labels)
    expect(r.ungrouped.map((l) => l.id)).toEqual(['bug'])
    expect(r.groups[0]?.children.map((l) => l.id)).toEqual(['s', 'l'])
  })

  it('replaces the sibling within a group', () => {
    expect(toggleLabelSelection(labels, ['bug', 's'], 'l')).toEqual(['bug', 'l'])
  })

  it('deselects a selected label and never applies a group', () => {
    expect(toggleLabelSelection(labels, ['s'], 's')).toEqual([])
    expect(toggleLabelSelection(labels, ['s'], 'g')).toEqual(['s'])
  })
})

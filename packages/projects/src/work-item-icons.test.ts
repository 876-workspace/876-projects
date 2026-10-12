import { describe, expect, it } from 'vitest'

import { WORK_KINDS } from './types'
import { WORK_ITEM_ICON_REGISTRY, resolveWorkItemIcon } from './work-item-icons'

describe('resolveWorkItemIcon', () => {
  it('gives structural types their own icon', () => {
    expect(resolveWorkItemIcon({ typeKey: 'bug' })?.emoji).toBe('🐛')
    expect(resolveWorkItemIcon({ typeKey: 'feature' })?.emoji).toBe('✨')
    expect(resolveWorkItemIcon({ typeKey: 'epic' })?.emoji).toBe('🗺️')
  })

  it('prefers the type icon over any work kind', () => {
    expect(
      resolveWorkItemIcon({ typeKey: 'bug', workKind: 'cleanup' })?.emoji
    ).toBe('🐛')
    expect(
      resolveWorkItemIcon({ typeKey: 'feature', workKind: 'design' })?.emoji
    ).toBe('✨')
  })

  it('resolves every work kind for tasks and subtasks', () => {
    for (const workKind of WORK_KINDS) {
      const icon = resolveWorkItemIcon({ typeKey: 'task', workKind })
      expect(icon).toBe(WORK_ITEM_ICON_REGISTRY[workKind])
      expect(resolveWorkItemIcon({ typeKey: 'subtask', workKind })).toBe(icon)
    }
  })

  it('returns null when nothing meaningful classifies the item', () => {
    expect(resolveWorkItemIcon({ typeKey: 'task', workKind: null })).toBeNull()
    expect(resolveWorkItemIcon({ typeKey: 'task' })).toBeNull()
    expect(resolveWorkItemIcon({})).toBeNull()
    expect(
      resolveWorkItemIcon({ typeKey: 'custom-type', workKind: null })
    ).toBeNull()
  })

  it('returns null for unknown values instead of guessing', () => {
    expect(
      resolveWorkItemIcon({ typeKey: 'task', workKind: 'something-new' })
    ).toBeNull()
  })

  it.each(['constructor', '__proto__', 'toString', 'bug', 'feature', 'epic'])(
    'rejects %s as a work kind',
    (workKind) => {
      expect(resolveWorkItemIcon({ typeKey: 'task', workKind })).toBeNull()
    }
  )

  it('exposes a label and description for every registry entry', () => {
    for (const entry of Object.values(WORK_ITEM_ICON_REGISTRY)) {
      expect(entry.emoji.length).toBeGreaterThan(0)
      expect(entry.label.length).toBeGreaterThan(0)
      expect(entry.description.length).toBeGreaterThan(0)
    }
  })
})

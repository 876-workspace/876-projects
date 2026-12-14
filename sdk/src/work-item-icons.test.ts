import { describe, expect, it } from 'vitest'

import { WORK_KINDS } from './types.js'
import { WORK_ITEM_ICON_REGISTRY, resolveWorkItemIcon } from './work-item-icons.js'

describe('resolveWorkItemIcon', () => {
  it('gives structural types their own icon', () => {
    expect(resolveWorkItemIcon({ typeKey: 'bug' })?.key).toBe('bug')
    expect(resolveWorkItemIcon({ typeKey: 'feature' })?.key).toBe('feature')
    expect(resolveWorkItemIcon({ typeKey: 'goal' })).toBeNull()
  })

  it('prefers the type icon over any work kind', () => {
    expect(
      resolveWorkItemIcon({ typeKey: 'bug', workKind: 'cleanup' })?.key
    ).toBe('bug')
    expect(
      resolveWorkItemIcon({ typeKey: 'feature', workKind: 'design' })?.key
    ).toBe('feature')
  })

  it('resolves every work kind for tasks and subtasks', () => {
    for (const workKind of WORK_KINDS) {
      const icon = resolveWorkItemIcon({ typeKey: 'task', workKind })
      expect(icon).toBe(WORK_ITEM_ICON_REGISTRY[workKind])
      expect(resolveWorkItemIcon({ typeKey: 'subtask', workKind })).toBe(icon)
    }
  })

  it('returns null when nothing meaningful classifies the item', () => {
    expect(resolveWorkItemIcon({ typeKey: 'task', workKind: null })?.key).toBe('task')
    expect(resolveWorkItemIcon({ typeKey: 'subtask' })?.key).toBe('subtask')
    expect(resolveWorkItemIcon({})).toBeNull()
    expect(
      resolveWorkItemIcon({ typeKey: 'custom-type', workKind: null })
    ).toBeNull()
  })

  it('returns null for unknown values instead of guessing', () => {
    expect(resolveWorkItemIcon({ typeKey: 'custom-type', typeName: 'Support case' })).toMatchObject({
      key: 'custom',
      label: 'Support case',
    })
    expect(resolveWorkItemIcon({ workKind: 'something-new' })).toBeNull()
  })

  it.each(['constructor', '__proto__', 'toString', 'bug', 'feature', 'goal'])(
    'rejects %s as a work kind',
    (workKind) => {
      expect(resolveWorkItemIcon({ workKind })).toBeNull()
    }
  )

  it('exposes a label and description for every registry entry', () => {
    for (const entry of Object.values(WORK_ITEM_ICON_REGISTRY)) {
      expect(entry.key.length).toBeGreaterThan(0)
      expect(entry.label.length).toBeGreaterThan(0)
      expect(entry.description.length).toBeGreaterThan(0)
    }
  })
})

/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest'

import {
  SHORTCUTS,
  createShortcutMatcher,
  findShortcutConflicts,
  isShortcutSuppressed,
  shortcutLabel,
} from './registry'

describe('shortcut registry', () => {
  it('has no duplicate or shadowed bindings', () => {
    expect(findShortcutConflicts()).toEqual([])
    expect(new Set(SHORTCUTS.map((s) => s.keys.join(' '))).size).toBe(
      SHORTCUTS.length
    )
  })

  it('detects a duplicate binding and a shadowing prefix', () => {
    const [create] = SHORTCUTS
    expect(
      findShortcutConflicts([create, { ...create, id: 'search' }])
    ).toHaveLength(1)
    expect(
      findShortcutConflicts([
        { ...create, id: 'go-inbox', keys: ['g'] },
        { ...create, id: 'go-triage', keys: ['g', 't'] },
      ])
    ).toHaveLength(1)
  })

  it('labels bindings for the menu and help sheet', () => {
    expect(shortcutLabel('go-triage')).toBe('G then T')
    expect(shortcutLabel('create-issue')).toBe('C')
    expect(shortcutLabel('back')).toBe('Esc')
  })

  it('matches G-then sequences and times out', () => {
    const matcher = createShortcutMatcher()
    expect(matcher.feed('g', 0)).toBeNull()
    expect(matcher.feed('i', 100)).toBe('go-inbox')
    expect(matcher.feed('g', 200)).toBeNull()
    expect(matcher.feed('p', 5000)).toBe('set-priority')
    expect(matcher.feed('c', 6000)).toBe('create-issue')
  })

  it('never fires from inputs, editors, modifiers or handled events', () => {
    const input = document.createElement('input')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    const button = document.createElement('button')
    document.body.append(input, editor, button)
    expect(isShortcutSuppressed({ target: input })).toBe(true)
    expect(isShortcutSuppressed({ target: editor })).toBe(true)
    expect(isShortcutSuppressed({ target: button, metaKey: true })).toBe(true)
    expect(isShortcutSuppressed({ target: button, defaultPrevented: true })).toBe(
      true
    )
    expect(isShortcutSuppressed({ target: button })).toBe(false)
  })
})

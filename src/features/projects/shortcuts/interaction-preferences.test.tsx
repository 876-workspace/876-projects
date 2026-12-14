// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_INTERACTION_PREFERENCES } from '@876/projects/preferences'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  create: vi.fn(),
  search: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/components/patterns/command-menu', () => ({
  openCommandMenu: mocks.search,
}))
vi.mock('@/lib/quick-create', () => ({ openQuickCreateIssue: mocks.create }))

import {
  InteractionPreferencesProvider,
  isCommentSendKey,
} from './interaction-preferences.js'
import { ProjectsShortcutsHost } from './shortcuts-host.js'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('disables Projects shortcut keys without changing the settings for another viewer', () => {
  const view = render(
    <InteractionPreferencesProvider
      settings={{ ...DEFAULT_INTERACTION_PREFERENCES, shortcuts: false }}
    >
      <ProjectsShortcutsHost />
    </InteractionPreferencesProvider>
  )
  fireEvent.keyDown(document.body, { key: 'c' })
  expect(mocks.create).not.toHaveBeenCalled()
  view.rerender(
    <InteractionPreferencesProvider settings={DEFAULT_INTERACTION_PREFERENCES}>
      <ProjectsShortcutsHost />
    </InteractionPreferencesProvider>
  )
  fireEvent.keyDown(document.body, { key: 'c' })
  expect(mocks.create).toHaveBeenCalledTimes(1)
})

it('never consumes normal Enter in default or modifier-only mode', () => {
  const plain = new KeyboardEvent('keydown', { key: 'Enter' })
  const command = new KeyboardEvent('keydown', { key: 'Enter', metaKey: true })
  expect(isCommentSendKey(plain, 'button')).toBe(false)
  expect(isCommentSendKey(plain, 'modifier')).toBe(false)
  expect(isCommentSendKey(command, 'modifier')).toBe(true)
  expect(isCommentSendKey(command, 'enter')).toBe(false)
})

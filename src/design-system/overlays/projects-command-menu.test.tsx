/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  isEditableTarget,
  ProjectsCommandMenu,
  type ProjectsCommandItem,
} from './projects-command-menu.js'

afterEach(cleanup)

function renderMenu(items: ProjectsCommandItem[]) {
  const onNavigate = vi.fn()
  render(<ProjectsCommandMenu items={items} onNavigate={onNavigate} />)
  return onNavigate
}

async function openPalette() {
  fireEvent.click(screen.getByRole('button', { name: /Search/ }))
  await screen.findByRole('combobox', { name: 'Search pages' })
}

describe('ProjectsCommandMenu', () => {
  it('runs an action item instead of navigating', async () => {
    const onSelect = vi.fn()
    const onNavigate = renderMenu([
      {
        group: 'Actions',
        title: 'Clear selection',
        href: '/issues',
        onSelect,
      },
    ])
    await openPalette()

    fireEvent.click(
      screen.getByRole('option', { name: 'Clear selection' })
    )

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onNavigate).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(
        screen.queryByRole('option', { name: 'Clear selection' })
      ).not.toBeInTheDocument()
    )
  })

  it('runs an action item selected with Enter', async () => {
    const onSelect = vi.fn()
    renderMenu([{ group: 'Actions', title: 'Clear selection', onSelect }])
    await openPalette()

    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })

    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('keeps navigation items navigating', async () => {
    const onNavigate = renderMenu([
      { group: 'Navigation', title: 'Issues', href: '/issues' },
    ])
    await openPalette()

    fireEvent.click(screen.getByRole('option', { name: 'Issues' }))

    expect(onNavigate).toHaveBeenCalledWith('/issues')
  })

  it('treats inputs, textareas, selects and contenteditable as editable', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true)
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true)
    expect(isEditableTarget(document.createElement('select'))).toBe(true)
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    expect(isEditableTarget(editable)).toBe(true)
    expect(isEditableTarget(document.createElement('div'))).toBe(false)
  })
})

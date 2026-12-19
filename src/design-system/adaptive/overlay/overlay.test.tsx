/** @vitest-environment jsdom */
import { createElement as createActionIcon } from 'react'
import {
  Pencil as ConsoleActionPencil,
  Trash as ConsoleActionTrash,
} from '@/components/ui/icons'


import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Link from 'next/link'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  Overlay,
  OverlayMenuItem,
  OverlayMenuSeparator,
  type OverlayIntent,
} from './overlay'

function Harness({
  intent,
  id = 'test.overlay',
  children = <p>Body text</p>,
}: {
  intent: OverlayIntent
  id?: string
  children?: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const anchor = React.useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Overlay
        id={id}
        intent={intent}
        open={open}
        onOpenChange={setOpen}
        title="Rename view"
        anchor={intent === 'menu' ? anchor : undefined}
        submit={
          intent === 'menu'
            ? undefined
            : { label: 'Save', onSelect: () => setOpen(false) }
        }
      >
        {children}
      </Overlay>
    </>
  )
}

const overlayNodes = () => document.querySelectorAll('[data-slot^="overlay"]')

beforeEach(() => {
  window.innerWidth = 1440
  window.history.replaceState({ __NA: true }, '')
})

afterEach(async () => {
  cleanup()
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
})

describe('Overlay', () => {
  it('renders nothing until it opens (O7)', () => {
    render(<Harness intent="quick-edit" />)
    expect(overlayNodes()).toHaveLength(0)
  })

  it('opens a dialog and returns focus to the opener on Escape (O2)', async () => {
    const user = userEvent.setup()
    render(<Harness intent="quick-edit" />)
    const opener = screen.getByRole('button', { name: 'Open' })
    await user.click(opener)
    const dialog = await screen.findByRole('dialog', { name: 'Rename view' })
    expect(dialog).toHaveAttribute('data-slot', 'overlay-dialog')
    await waitFor(() =>
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    )
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('closes on back (O1)', async () => {
    const user = userEvent.setup()
    render(<Harness intent="confirm" />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await screen.findByRole('alertdialog')
    act(() => window.history.back())
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
  })

  it('shows a form full screen on a phone and as a dialog from medium up', async () => {
    const user = userEvent.setup()
    window.innerWidth = 390
    const { unmount } = render(<Harness intent="form" />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(await screen.findByRole('dialog')).toHaveAttribute(
      'data-slot',
      'overlay-fullscreen'
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible()
    unmount()

    window.innerWidth = 900
    render(<Harness intent="form" />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(await screen.findByRole('dialog')).toHaveAttribute(
      'data-slot',
      'overlay-dialog'
    )
  })

  it('renders a menu with menu items and a separator', async () => {
    const user = userEvent.setup()
    render(
      <Harness intent="menu">
        <OverlayMenuItem icon={createActionIcon(ConsoleActionPencil, { 'aria-hidden': true })}>Rename</OverlayMenuItem>
        <OverlayMenuSeparator />
        <OverlayMenuItem icon={createActionIcon(ConsoleActionTrash, { 'aria-hidden': true })} destructive>
          Delete
        </OverlayMenuItem>
      </Harness>
    )
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const menu = await screen.findByRole('menu')
    expect(menu).toHaveAttribute('data-slot', 'overlay-menu')
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent)
    ).toEqual(['Rename', 'Delete'])
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute(
      'data-destructive'
    )
  })

  it('docks an inspector in the page on wide screens, with no history entry', async () => {
    const user = userEvent.setup()
    const length = window.history.length
    render(<Harness intent="inspector" />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const section = screen.getByRole('region', { name: 'Rename view' })
    expect(section).toHaveAttribute('data-slot', 'overlay-docked')
    expect(window.history.length).toBe(length)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('shows an inspector as a sheet with a grabber on a phone', async () => {
    const user = userEvent.setup()
    window.innerWidth = 390
    render(<Harness intent="inspector" />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const sheet = await screen.findByRole('dialog', { name: 'Rename view' })
    expect(sheet).toHaveAttribute('data-slot', 'overlay-sheet')
    expect(sheet.querySelector('[data-slot="overlay-grabber"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Close' })).toBeVisible()
  })

  it('closes before a link inside it navigates, leaving no overlay entry behind', async () => {
    const user = userEvent.setup()
    window.innerWidth = 390
    const push = vi.fn()
    const router = {
      push,
      prefetch: vi.fn(),
      replace: vi.fn(),
    } as unknown as React.ContextType<typeof AppRouterContext>
    render(
      <AppRouterContext.Provider value={router}>
        <Harness intent="inspector">
          <Link href="/orgs?status=active">Organizations</Link>
        </Harness>
      </AppRouterContext.Provider>
    )
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await screen.findByRole('dialog')
    const overlayState = window.history.state as Record<string, unknown>
    expect(overlayState.__overlay).toBe('test.overlay')
    await user.click(screen.getByRole('link', { name: 'Organizations' }))
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/orgs?status=active')
    )
    expect(push).toHaveBeenCalledTimes(1)
    expect(
      (window.history.state as Record<string, unknown>).__overlay
    ).toBeUndefined()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
  })
})

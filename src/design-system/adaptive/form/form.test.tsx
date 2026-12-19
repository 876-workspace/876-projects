/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useOverlayOpen } from '../overlay/use-overlay-open'
import { FormActions } from './form-actions'
import { useUnsavedChanges } from './use-unsaved-changes'

vi.mock('next/navigation', () => ({
  usePathname: () => '/fixtures/edit',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

afterEach(() => {
  cleanup()
  document.documentElement.removeAttribute('data-form-focus')
})

function Fixture({
  error,
  onLeave,
}: {
  error?: string | null
  onLeave?: () => void
}) {
  const unsaved = useUnsavedChanges()
  return (
    <form
      data-slot="adaptive-form"
      aria-label="Fixture"
      onSubmit={(event) => event.preventDefault()}
      {...unsaved.formProps}
    >
      <label htmlFor="name">Name</label>
      <input id="name" aria-invalid={error ? true : undefined} />
      <button
        type="button"
        onClick={() => unsaved.requestLeave(onLeave ?? (() => {}))}
      >
        Leave
      </button>
      <FormActions cancelHref="/fixtures" error={error} />
      {unsaved.prompt}
    </form>
  )
}

describe('FormActions', () => {
  it('renders Cancel as a link and Save as the submit button', () => {
    window.innerWidth = 1280
    render(<Fixture />)
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/fixtures'
    )
    expect(
      screen.getByRole('button', { name: 'Save changes' })
    ).toHaveAttribute('type', 'submit')
  })

  it('marks the document while a field has focus on compact, so the dock steps away', async () => {
    window.innerWidth = 390
    render(<Fixture />)
    const input = screen.getByLabelText('Name')
    act(() => input.focus())
    expect(document.documentElement).toHaveAttribute('data-form-focus', 'true')
    act(() => input.blur())
    await waitFor(() =>
      expect(document.documentElement).not.toHaveAttribute('data-form-focus')
    )
  })

  it('moves focus to the invalid field after a failed save', () => {
    window.innerWidth = 390
    const { rerender } = render(<Fixture />)
    rerender(<Fixture error="Name is required." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Name is required.')
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })
})

describe('useUnsavedChanges', () => {
  it('leaves at once when nothing changed', async () => {
    const onLeave = vi.fn()
    render(<Fixture onLeave={onLeave} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Leave' }))
    expect(onLeave).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('marks the form dirty and asks before Cancel leaves; Keep editing stays', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await user.type(screen.getByLabelText('Name'), 'Acme')
    expect(screen.getByRole('form', { name: 'Fixture' })).toHaveAttribute(
      'data-dirty',
      'true'
    )

    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Discard changes?')
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.getByLabelText('Name')).toHaveValue('Acme')
  })

  it('runs the leave once the edits are discarded', async () => {
    const user = userEvent.setup()
    const onLeave = vi.fn()
    render(<Fixture onLeave={onLeave} />)
    await user.type(screen.getByLabelText('Name'), 'Acme')
    await user.click(screen.getByRole('button', { name: 'Leave' }))
    expect(onLeave).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(onLeave).toHaveBeenCalledOnce(), {
      timeout: 2000,
    })
    expect(screen.getByRole('form', { name: 'Fixture' })).not.toHaveAttribute(
      'data-dirty'
    )
  })

  it('warns before unloading while dirty', async () => {
    render(<Fixture />)
    await userEvent.setup().type(screen.getByLabelText('Name'), 'A')
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})

describe('useOverlayOpen', () => {
  it('holds its own state when uncontrolled', () => {
    const { result } = renderHook(() => useOverlayOpen(undefined, undefined))
    expect(result.current[0]).toBe(false)
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
  })

  it('follows open and reports changes when controlled', () => {
    const onOpenChange = vi.fn()
    const { result } = renderHook(() => useOverlayOpen(false, onOpenChange))
    act(() => result.current[1](true))
    expect(onOpenChange).toHaveBeenCalledWith(true)
    expect(result.current[0]).toBe(false)
  })
})

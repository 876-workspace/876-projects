// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/client/templates', () => ({
  templatesClient: { update: mocks.update },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    back: vi.fn(),
    refresh: mocks.refresh,
  }),
}))

const { EditTemplateForm } = await import('./edit-template-form.js')

/** The form, with a way off the page beside it, as the sidebar is. */
function view() {
  render(
    <>
      <a href="/elsewhere">All templates</a>
      <EditTemplateForm
        template={{ id: 'tpl_1', name: 'Release', description: null }}
      />
    </>
  )
  return {
    user: userEvent.setup(),
    name: screen.getByLabelText(/Name/),
    save: screen.getByRole('button', { name: 'Save' }),
    leave: screen.getByRole('link', { name: 'All templates' }),
  }
}

const question = () => screen.queryByText('Discard changes?')

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('a saving form', () => {
  it('submits once for a double click', async () => {
    mocks.update.mockReturnValue(new Promise(() => {}))
    const { user, save } = view()

    await user.dblClick(save)

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(save).toHaveAttribute('aria-busy', 'true')
  })

  it('gives the button back and keeps the input when the save fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'projects/x', message: 'No.' },
    })
    const { user, name, save, leave } = view()

    await user.type(name, ' notes')
    await user.click(save)

    await screen.findByRole('alert')
    expect(save).not.toHaveAttribute('aria-busy')
    expect(save).toBeEnabled()
    expect(name).toHaveValue('Release notes')
    // Still unsaved, so leaving still asks.
    await user.click(leave)
    expect(await screen.findByText('Discard changes?')).toBeInTheDocument()
  })

  it('does not ask on the way out after a save', async () => {
    mocks.update.mockResolvedValue({ data: { id: 'tpl_1' }, error: null })
    const { user, name, save, leave } = view()

    await user.type(name, ' notes')
    await user.click(save)
    await waitFor(() => expect(mocks.push).toHaveBeenCalled())
    await user.click(leave)

    expect(question()).not.toBeInTheDocument()
  })
})

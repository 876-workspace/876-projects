import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { MarkdownEditor } from './markdown-editor.js'

function renderEditor(props?: Partial<ComponentProps<typeof MarkdownEditor>>) {
  return render(
    <MarkdownEditor value="Draft" onValueChange={vi.fn()} {...props} />
  )
}

describe('MarkdownEditor visual contract', () => {

  it('switches the active mode to Preview and hides formatting actions', () => {
    renderEditor()

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(
      screen.getByRole('group', { name: 'Markdown editor' })
    ).toHaveAttribute('data-mode', 'preview')
    expect(screen.getByRole('button', { name: 'Preview' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      screen.queryByRole('button', { name: 'Bold' })
    ).not.toBeInTheDocument()
  })

  it('disables mode controls, formatting actions, and the textarea together', () => {
    renderEditor({ disabled: true })

    expect(screen.getByRole('button', { name: 'Write' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled()
    expect(screen.getByRole('textbox')).toBeDisabled()
  })
})

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ImageDialog, LinkDialog, ManualReferenceDialog } from './dialogs.js'

describe('LinkDialog', () => {
  it('applies allowed urls and rejects unsafe ones', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(
      <LinkDialog
        initial=""
        onApply={onApply}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />
    )
    const input = screen.getByLabelText('Link URL')
    await user.clear(input)
    await user.type(input, 'javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('not allowed')

    await user.clear(input)
    await user.type(input, 'https://example.com/docs')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith('https://example.com/docs')
  })

  it('removes the existing link', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(
      <LinkDialog
        initial="https://example.com"
        onApply={vi.fn()}
        onRemove={onRemove}
        onClose={vi.fn()}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Remove link' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})

describe('ImageDialog', () => {
  it('requires alt text and an allowed media url', async () => {
    const user = userEvent.setup()
    const onInsert = vi.fn()
    render(<ImageDialog onInsert={onInsert} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Insert' })).toBeDisabled()

    await user.type(screen.getByLabelText('Alt text *'), 'Diagram')
    await user.type(screen.getByLabelText('Image URL'), 'javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(onInsert).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Image URL'))
    await user.type(
      screen.getByLabelText('Image URL'),
      'https://example.com/a.png'
    )
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(onInsert).toHaveBeenCalledWith({
      src: 'https://example.com/a.png',
      alt: 'Diagram',
    })
  })
})

describe('ManualReferenceDialog', () => {
  it('requires a target id and fallback title', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(
      <ManualReferenceDialog
        title="Insert reference"
        onApply={onApply}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
    await user.type(screen.getByLabelText('Target ID *'), 'iss_9')
    await user.type(screen.getByLabelText('Fallback title *'), 'Login bug')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onApply).toHaveBeenCalledWith({
      targetType: 'issue',
      targetId: 'iss_9',
      title: 'Login bug',
    })
  })
})

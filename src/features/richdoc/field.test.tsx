// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { RichDoc } from '@876/projects/richdoc'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  RichDocField,
  richDocFieldIsEmpty,
  type RichDocFieldValue,
} from './field.js'

if (typeof document.elementFromPoint !== 'function') {
  document.elementFromPoint = () => null
}
if (typeof Range !== 'undefined') {
  Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect ??= () => new DOMRect()
}

const RICH: RichDoc = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Rich body' }] },
    },
  ],
} as RichDoc

function setup(
  props?: Partial<Parameters<typeof RichDocField>[0]>,
  initial?: { format?: 'markdown' | 'richdoc'; markdown?: string }
) {
  const onChange = vi.fn()
  const utils = render(
    <RichDocField
      id="body"
      label="Body"
      initialFormat={initial?.format ?? 'markdown'}
      markdown={initial?.markdown ?? '# Title\n\nHello\n'}
      richdoc={initial?.format === 'richdoc' ? RICH : null}
      members={[]}
      onChange={onChange}
      {...props}
    />
  )
  return { onChange, ...utils }
}

describe('RichDocField', () => {
  it('edits Markdown in place without loading the editor', () => {
    const { onChange } = setup()
    expect(document.querySelector('.ProseMirror')).toBeNull()
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: '# Title\n\nEdited\n' },
    })
    expect(onChange).toHaveBeenLastCalledWith({
      contentFormat: 'markdown',
      body: '# Title\n\nEdited\n',
    })
  })

  it('converts Markdown to rich only on explicit action', async () => {
    // Exercise conversion separately from cold module compilation in Vitest.
    await import('./editor.js')
    const user = userEvent.setup()
    const { onChange } = setup()
    expect(onChange).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', { name: 'Convert to rich document' })
    )
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const value = onChange.mock.calls[0]?.[0] as RichDocFieldValue
    expect(value.contentFormat).toBe('richdoc')
    expect(await screen.findByLabelText('Body')).toBeInTheDocument()
    expect(document.querySelector('.ProseMirror')).not.toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Convert to rich document' })
    ).toBeNull()
  })

  it('refuses comment conversions outside the compact subset', async () => {
    const user = userEvent.setup()
    const { onChange } = setup({ profile: 'comment' })
    await user.click(
      screen.getByRole('button', { name: 'Convert to rich document' })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(/do not support/)
    expect(onChange).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'Convert to rich document' })
    ).toBeInTheDocument()
  })

  it('discloses conversion approximations', async () => {
    const user = userEvent.setup()
    setup(undefined, {
      markdown: '---\ntitle: Dropped\n---\n\nBody\n',
    })
    await user.click(
      screen.getByRole('button', { name: 'Convert to rich document' })
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      /markdown\/unsupported-block/
    )
  })

  it('discards in-session rich edits back to the Markdown source', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(undefined, { markdown: '# Keep\n' })
    await user.click(
      screen.getByRole('button', { name: 'Convert to rich document' })
    )
    await screen.findByRole('button', { name: 'Discard rich edits' })
    onChange.mockClear()
    await user.click(screen.getByRole('button', { name: 'Discard rich edits' }))
    expect(screen.getByLabelText('Body')).toHaveValue('# Keep\n')
    expect(onChange).toHaveBeenCalledWith({
      contentFormat: 'markdown',
      body: '# Keep\n',
    })
  })

  it('opens stored rich documents in the editor with a Markdown fallback', async () => {
    const user = userEvent.setup()
    setup(undefined, { format: 'richdoc', markdown: 'Rich body\n' })
    expect(await screen.findByLabelText('Body')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Discard rich edits' })
    ).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Markdown fallback' }))
    const fallback = screen.getByLabelText('Body Markdown fallback')
    expect(fallback).toHaveValue('Rich body\n')
    expect(fallback).toHaveAttribute('readonly')
  })

  it('emits rich edits as canonical content', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(undefined, {
      format: 'richdoc',
      markdown: 'Rich body\n',
    })
    const editor = (await screen.findByLabelText('Body')) as HTMLElement
    await user.click(editor)
    await user.type(editor, '!')
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([value]) => {
          const serialized = JSON.stringify(value)
          return (
            (value as RichDocFieldValue).contentFormat === 'richdoc' &&
            serialized.includes('Rich body') &&
            serialized.includes('!')
          )
        })
      ).toBe(true)
    )
  })

  it('reports emptiness per format', () => {
    expect(
      richDocFieldIsEmpty({ contentFormat: 'markdown', body: '  \n' })
    ).toBe(true)
    expect(richDocFieldIsEmpty({ contentFormat: 'markdown', body: 'x' })).toBe(
      false
    )
    expect(
      richDocFieldIsEmpty({ contentFormat: 'richdoc', content: RICH })
    ).toBe(false)
  })
})

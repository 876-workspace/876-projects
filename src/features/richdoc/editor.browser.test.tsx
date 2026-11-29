import type { RichDoc } from '@876/projects/richdoc'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'

import { RichDocEditor } from './editor.js'

function emptyDoc(): RichDoc {
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: [{ id: 'blk_p1', type: 'paragraph', data: { content: [] } }],
  } as RichDoc
}

function proseMirror(): HTMLElement {
  return document.querySelector('.ProseMirror') as HTMLElement
}

describe('RichDocEditor in Chromium', () => {
  it('types contiguous text at the real caret with stable block ids', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<RichDocEditor value={emptyDoc()} onChange={onChange} />)
    const editor = proseMirror()
    await user.click(editor)
    await user.type(editor, 'hello world')
    expect(onChange).toHaveBeenCalled()
    const calls = onChange.mock.calls.map(([value]) => value as RichDoc)
    const first = calls[0]!.blocks.map((block) => block.id)
    for (const call of calls) {
      expect(call.blocks.map((block) => block.id)).toEqual(first)
    }
    const last = calls[calls.length - 1]!
    expect(JSON.stringify(last.blocks[0])).toContain('hello world')
  })

  it('picks slash entries with the keyboard', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<RichDocEditor value={emptyDoc()} onChange={onChange} />)
    const editor = proseMirror()
    await user.click(editor)
    await user.type(editor, '/table')
    expect(
      await screen.findByRole('listbox', { name: 'Insert block' })
    ).toBeInTheDocument()
    await user.keyboard('{Enter}')
    const tables = onChange.mock.calls.filter(([value]) =>
      (value as RichDoc).blocks.some((block) => block.type === 'table')
    )
    expect(tables.length).toBeGreaterThan(0)
  })

  it('picks mentions with the keyboard', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <RichDocEditor
        value={emptyDoc()}
        onChange={onChange}
        members={[{ userId: 'user_1', label: 'Ada' }]}
      />
    )
    const editor = proseMirror()
    await user.click(editor)
    await user.type(editor, '@ad')
    expect(
      await screen.findByRole('listbox', { name: 'Mention member' })
    ).toBeInTheDocument()
    await user.keyboard('{Enter}')
    const mentions = onChange.mock.calls.filter(([value]) =>
      JSON.stringify((value as RichDoc).blocks).includes('user_1')
    )
    expect(mentions.length).toBeGreaterThan(0)
  })

  it('undoes and redoes content changes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<RichDocEditor value={emptyDoc()} onChange={onChange} />)
    const editor = proseMirror()
    await user.click(editor)
    await user.type(editor, 'abc')
    expect(onChange).toHaveBeenCalled()
    await user.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    const undone = onChange.mock.calls[
      onChange.mock.calls.length - 1
    ]?.[0] as RichDoc
    expect(JSON.stringify(undone.blocks)).not.toContain('abc')
    await user.keyboard('{ControlOrMeta>}{Shift>}z{/Shift}{/ControlOrMeta}')
    const redone = onChange.mock.calls[
      onChange.mock.calls.length - 1
    ]?.[0] as RichDoc
    expect(JSON.stringify(redone.blocks)).toContain('abc')
  })

  it('toggles bold with the keyboard shortcut', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<RichDocEditor value={emptyDoc()} onChange={onChange} />)
    const editor = proseMirror()
    await user.click(editor)
    await user.keyboard('{ControlOrMeta>}b{/ControlOrMeta}')
    await user.type(editor, '!')
    const last = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as
      RichDoc | undefined
    expect(last).toBeDefined()
    const content = (
      last!.blocks[0]?.data as {
        content: { text: string; marks?: unknown[] }[]
      }
    ).content
    expect(content.find((node) => node.text.includes('!'))?.marks).toEqual([
      { type: 'bold' },
    ])
  })
})

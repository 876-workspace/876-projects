// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  createRichDocSpikeDoc,
  createSequentialId,
  type RichDoc,
} from '@876/projects/richdoc'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { RichDocEditor } from './editor.js'

// jsdom has no hit testing; ProseMirror tolerates a null result and keeps
// keyboard-placed selections, which is what these tests drive.
if (typeof document.elementFromPoint !== 'function') {
  document.elementFromPoint = () => null
}

// jsdom Range lacks the layout APIs ProseMirror calls during click and focus
// handling; without these, selection is never established and typing goes
// nowhere.
if (typeof Range !== 'undefined') {
  Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect ??= () => new DOMRect()
}

function emptyDoc(): RichDoc {
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: [{ id: 'blk_p1', type: 'paragraph', data: { content: [] } }],
  } as RichDoc
}

function setup(value?: RichDoc, props?: Record<string, unknown>) {
  const onChange = vi.fn()
  const doc =
    value ??
    ({
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Hello' }] },
        },
      ],
    } as RichDoc)
  const utils = render(
    <RichDocEditor value={doc} onChange={onChange} {...props} />
  )
  return { onChange, doc, ...utils }
}

function editorElement(): HTMLElement {
  return document.querySelector('.ProseMirror') as HTMLElement
}

/** Both responsive toolbars match in jsdom (CSS hiding is inert); the
 * desktop toolbar renders first. */
function toolButton(name: string): HTMLElement {
  const buttons = screen.getAllByRole('button', { name })
  const first = buttons[0]
  if (!first) throw new Error(`missing toolbar button ${name}`)
  return first
}

async function focusEditor(user: ReturnType<typeof userEvent.setup>) {
  const el = editorElement()
  await user.click(el)
  return el
}

describe('RichDocEditor', () => {
  it('retains canonical block attrs through an actual editor edit', async () => {
    const user = userEvent.setup()
    const doc = emptyDoc()
    doc.blocks[0]!.attrs = { alignment: 'center', collapsed: true }
    const { onChange } = setup(doc)
    await focusEditor(user)
    await user.type(editorElement(), 'Kept')
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const last = onChange.mock.calls.at(-1)?.[0] as RichDoc
    expect(last.blocks[0]?.attrs).toEqual(doc.blocks[0]!.attrs)
  })

  it('mounts initial content with formatting controls', () => {
    setup()
    expect(editorElement()).toHaveTextContent('Hello')
    expect(toolButton('Bold')).toBeInTheDocument()
    expect(toolButton('Insert block')).toBeInTheDocument()
  })

  it('emits stable ids across keystrokes', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(emptyDoc())
    const el = await focusEditor(user)
    await user.type(el, 'hello')
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const calls = onChange.mock.calls.map(([doc]) => doc as RichDoc)
    expect(calls.length).toBeGreaterThan(1)
    const first = calls[0]!.blocks.map((block) => block.id)
    for (const call of calls.slice(1)) {
      expect(call.blocks.map((block) => block.id)).toEqual(first)
    }
    expect(first[0]).toBe('blk_p1')
    const last = calls[calls.length - 1]!
    expect(JSON.stringify(last.blocks[0])).toContain('hello')
  })

  it('toggles bold for subsequently typed text', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(emptyDoc())
    await focusEditor(user)
    await user.click(toolButton('Bold'))
    await user.type(editorElement(), '!')
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const last = onChange.mock.calls[
      onChange.mock.calls.length - 1
    ]?.[0] as RichDoc
    const content = (
      last.blocks[0]?.data as { content: { text: string; marks?: unknown[] }[] }
    ).content
    const bold = content.find((node) => node.text.includes('!'))
    expect(bold?.marks).toEqual([{ type: 'bold' }])
  })

  it('opens the slash menu and inserts the picked block', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(emptyDoc())
    const el = await focusEditor(user)
    await user.type(el, '/table')
    expect(
      await screen.findByRole('listbox', { name: 'Insert block' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Table/ }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          (doc as RichDoc).blocks.some((block) => block.type === 'table')
        )
      ).toBe(true)
    )
  })

  it('constrains the comment profile to compact blocks', async () => {
    const user = userEvent.setup()
    setup(emptyDoc(), { profile: 'comment' })
    expect(
      screen.queryByRole('button', { name: 'Heading 1' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Table' })
    ).not.toBeInTheDocument()
    expect(toolButton('Bold')).toBeInTheDocument()
    expect(toolButton('Mention member')).toBeInTheDocument()
    const el = await focusEditor(user)
    await user.type(el, '/artifact')
    expect(
      await screen.findByRole('listbox', { name: 'Insert block' })
    ).toBeInTheDocument()
    expect(screen.getByText(/No blocks match/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.type(el, '/quote')
    await user.click(screen.getByRole('button', { name: /Quote/ }))
  })

  it('picks slash entries with the keyboard', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(emptyDoc())
    const el = await focusEditor(user)
    await user.type(el, '/table')
    expect(
      await screen.findByRole('listbox', { name: 'Insert block' })
    ).toBeInTheDocument()
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          (doc as RichDoc).blocks.some((block) => block.type === 'table')
        )
      ).toBe(true)
    )
  })

  it('inserts an interactive artifact through the picker dialog', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(emptyDoc(), {
      artifactSource: {
        listArtifacts: async () => [
          {
            id: 'art_first0001',
            title: 'First viz',
            description: 'First description',
            currentVersion: 2,
          },
        ],
        resolveArtifact: async () => ({ available: true }),
      },
    })
    const el = await focusEditor(user)
    await user.type(el, '/artifact')
    expect(
      await screen.findByRole('listbox', { name: 'Insert block' })
    ).toBeInTheDocument()
    await user.click(await screen.findByRole('option', { name: /Interactive/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Insert artifact' })
    ).toBeInTheDocument()
    await screen.findByRole('option', { name: 'First viz (v2)' })
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          (doc as RichDoc).blocks.some(
            (block) =>
              block.type === 'interactive-html' &&
              (block.data as { artifactId?: string }).artifactId ===
                'art_first0001' &&
              (block.data as { artifactVersion?: number }).artifactVersion === 2
          )
        )
      ).toBe(true)
    )
  })

  it('gives mention selection priority over the host comment send key', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    setup(emptyDoc(), {
      profile: 'comment',
      members: [{ userId: 'usr_1', label: 'Alice Tester' }],
      onSendKey: (event: KeyboardEvent) => {
        if (event.key !== 'Enter') return false
        send()
        return true
      },
    })
    const editor = await focusEditor(user)
    await user.type(editor, '@Alice')
    expect(await screen.findByText('Alice Tester')).toBeVisible()
    await user.keyboard('{Enter}')
    expect(send).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('inserts mentions from the member popup', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(emptyDoc(), {
      members: [{ userId: 'user_1', label: 'Ada' }],
    })
    const el = await focusEditor(user)
    await user.type(el, '@ad')
    expect(
      await screen.findByRole('listbox', { name: 'Mention member' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Ada' }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          JSON.stringify((doc as RichDoc).blocks).includes('user_1')
        )
      ).toBe(true)
    )
  })

  it('inserts images through the dialog with validation', async () => {
    const user = userEvent.setup()
    const { onChange } = setup()
    await focusEditor(user)
    await user.click(toolButton('Image'))
    expect(
      screen.getByRole('dialog', { name: 'Insert image' })
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText('Alt text *'), 'Diagram')
    await user.type(
      screen.getByLabelText('Image URL'),
      'https://example.com/a.png'
    )
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          (doc as RichDoc).blocks.some((block) => block.type === 'image')
        )
      ).toBe(true)
    )
  })

  it('falls back to the manual reference dialog without a picker', async () => {
    const user = userEvent.setup()
    const { onChange } = setup()
    await focusEditor(user)
    await user.click(toolButton('Insert block'))
    await user.click(screen.getByRole('button', { name: /Project reference/ }))
    expect(
      screen.getByRole('dialog', { name: 'Insert reference' })
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText('Target ID *'), 'iss_9')
    await user.type(screen.getByLabelText('Fallback title *'), 'Login bug')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          (doc as RichDoc).blocks.some((block) => block.type === 'reference')
        )
      ).toBe(true)
    )
  })

  it('uses the host picker when provided', async () => {
    const user = userEvent.setup()
    const onPickReference = vi.fn(async () => ({
      targetType: 'goal',
      targetId: 'ms_2',
      title: 'Auth goal',
    }))
    const { onChange } = setup(undefined, { onPickReference })
    await focusEditor(user)
    await user.click(toolButton('Insert block'))
    await user.click(screen.getByRole('button', { name: /Project reference/ }))
    await waitFor(() => expect(onPickReference).toHaveBeenCalledTimes(1))
    expect(
      screen.queryByRole('dialog', { name: 'Insert reference' })
    ).toBeNull()
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([doc]) =>
          JSON.stringify((doc as RichDoc).blocks).includes('ms_2')
        )
      ).toBe(true)
    )
  })

  it('moves and deletes the current block from settings', async () => {
    const user = userEvent.setup()
    const doc = createRichDocSpikeDoc(createSequentialId('blk_ed'))
    const { onChange } = setup(doc)
    await focusEditor(user)
    await user.click(toolButton('Block settings'))
    expect(
      screen.getByRole('dialog', { name: 'Block settings' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Move down' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete block' }))
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const last = onChange.mock.calls[
      onChange.mock.calls.length - 1
    ]?.[0] as RichDoc
    expect(last.blocks.length).toBe(doc.blocks.length - 1)
  })

  it('renders static content in read-only mode', () => {
    setup(undefined, { readOnly: true })
    expect(document.querySelector('.ProseMirror')).toBeNull()
    expect(document.querySelector('article.rd-doc')).not.toBeNull()
    expect(screen.queryAllByRole('button', { name: 'Bold' })).toHaveLength(0)
  })

  it('adopts external value updates', async () => {
    const user = userEvent.setup()
    const first = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'First' }] },
        },
      ],
    } as RichDoc
    const second = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p2',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Second' }] },
        },
      ],
    } as RichDoc
    const onChange = vi.fn()
    const { rerender } = render(
      <RichDocEditor value={first} onChange={onChange} />
    )
    expect(editorElement()).toHaveTextContent('First')
    void user
    rerender(<RichDocEditor value={second} onChange={onChange} />)
    await waitFor(() => expect(editorElement()).toHaveTextContent('Second'))
  })
})

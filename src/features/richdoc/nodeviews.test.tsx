// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { NodeViewProps } from '@tiptap/core'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  AssumptionBlockView,
  CalloutBlockView,
  DependencyBlockView,
  MermaidBlockView,
  ReferenceBlockView,
  StructuredBlockView,
} from './nodeviews.js'
import { setEditReferenceHandler } from './tiptap/host.js'

function props(
  overrides: Partial<NodeViewProps> & {
    attrs?: Record<string, unknown>
    textContent?: string
  }
): NodeViewProps {
  const updateAttributes = vi.fn()
  return {
    node: {
      attrs: overrides.attrs ?? {},
      textContent: overrides.textContent ?? '',
    },
    updateAttributes,
    editor: {
      storage: {},
      state: { doc: { nodeAt: () => null }, tr: {} },
      view: { dispatch: vi.fn() },
    },
    getPos: () => 1,
    ...overrides,
  } as unknown as NodeViewProps
}

describe('StructuredBlockView', () => {
  it('edits scalar fields and discloses richtext simplification', async () => {
    const user = userEvent.setup()
    const updateAttributes = vi.fn()
    render(
      <StructuredBlockView
        {...props({
          attrs: {
            blockType: 'decision',
            data: {
              title: [{ type: 'text', text: 'Use Tiptap' }],
              status: 'proposed',
              content: [
                { type: 'text', text: 'Measured ' },
                { type: 'text', text: 'fast', marks: [{ type: 'bold' }] },
              ],
            },
          },
          updateAttributes,
        })}
      />
    )
    expect(screen.getByText('Decision')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Status *'), 'accepted')
    expect(updateAttributes).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'accepted' }),
    })

    // Richtext renders with marks intact until explicitly edited.
    expect(screen.getByText(/Measured/)).toBeInTheDocument()
    const edits = screen.getAllByRole('button', { name: 'Edit text' })
    await user.click(edits[1]!)
    expect(
      screen.getByText('Saving replaces formatting with plain text.')
    ).toBeInTheDocument()
  })

  it('adds and removes rows within bounds', async () => {
    const user = userEvent.setup()
    const updateAttributes = vi.fn()
    const data = {
      items: [
        {
          id: 'blk_1',
          content: [{ type: 'text', text: 'A' }],
          status: 'pending',
        },
      ],
    }
    const { rerender } = render(
      <StructuredBlockView
        {...props({
          attrs: { blockType: 'acceptance-criteria', data },
          updateAttributes,
        })}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Add criterion' }))
    expect(updateAttributes).toHaveBeenCalledWith({
      data: expect.objectContaining({ items: expect.any(Array) }),
    })
    const added = updateAttributes.mock.calls[0]?.[0].data
    expect(added.items).toHaveLength(2)
    expect(added.items[1].status).toBe('pending')

    rerender(
      <StructuredBlockView
        {...props({
          attrs: { blockType: 'acceptance-criteria', data: added },
          updateAttributes,
        })}
      />
    )
    await user.click(screen.getAllByRole('button', { name: 'Remove row' })[0]!)
    expect(updateAttributes).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ items: expect.any(Array) }),
    })
    expect(updateAttributes.mock.calls[1]?.[0].data.items).toHaveLength(1)
  })

  it('renders unknown structured types without losing data', () => {
    render(
      <StructuredBlockView
        {...props({ attrs: { blockType: 'poll', data: { q: '?' } } })}
      />
    )
    expect(screen.getByText(/Unsupported structured block/)).toBeInTheDocument()
    expect(screen.getByText(/Content is preserved/)).toBeInTheDocument()
  })
})

describe('MermaidBlockView', () => {
  it('commits source edits on blur', async () => {
    const user = userEvent.setup()
    const dispatch = vi.fn()
    const insertText = vi.fn().mockReturnValue('TR')
    const node = { textContent: 'graph TD; A-->B', nodeSize: 20 }
    render(
      <MermaidBlockView
        {...props({
          textContent: 'graph TD; A-->B',
          attrs: { title: null, description: null },
          editor: {
            storage: {},
            state: {
              doc: { nodeAt: () => node },
              tr: { insertText },
            },
            view: { dispatch },
          } as never,
        })}
      />
    )
    const field = screen.getByLabelText('Source')
    await user.clear(field)
    await user.type(field, 'graph TD; A-->C')
    await user.tab()
    expect(insertText).toHaveBeenCalledWith('graph TD; A-->C', 2, 20)
    expect(dispatch).toHaveBeenCalledWith('TR')
  })
})

describe('ReferenceBlockView', () => {
  it('invokes the host picker with the node position', async () => {
    const user = userEvent.setup()
    const onEditReference = vi.fn()
    const editorStub = {}
    setEditReferenceHandler(
      editorStub as never,
      onEditReference as (pos: number) => void
    )
    render(
      <ReferenceBlockView
        {...props({
          attrs: {
            targetType: 'issue',
            targetId: 'iss_1',
            title: 'Login bug',
            summary: 'OAuth loop.',
          },
          editor: editorStub as never,
        })}
      />
    )
    expect(screen.getByText('Login bug')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change' }))
    expect(onEditReference).toHaveBeenCalledWith(1)
  })

  it('hides the change action without a host picker', () => {
    render(
      <ReferenceBlockView
        {...props({
          attrs: { targetType: 'issue', targetId: 'iss_1', title: 'T' },
        })}
      />
    )
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull()
  })
})

describe('inline node views', () => {
  it('edits dependency kind, callout tone, and assumption state', async () => {
    const user = userEvent.setup()
    const updateAttributes = vi.fn()
    const { rerender } = render(
      <DependencyBlockView
        {...props({
          attrs: {
            kind: 'relates-to',
            targetType: 'goal',
            targetId: 'ms_1',
            fallbackTitle: 'Auth',
          },
          updateAttributes,
        })}
      />
    )
    await user.selectOptions(screen.getByLabelText('Dependency kind'), 'blocks')
    expect(updateAttributes).toHaveBeenCalledWith({ kind: 'blocks' })

    rerender(
      <CalloutBlockView
        {...props({ attrs: { tone: 'info', title: null }, updateAttributes })}
      />
    )
    await user.selectOptions(screen.getByLabelText('Callout tone'), 'warning')
    expect(updateAttributes).toHaveBeenCalledWith({ tone: 'warning' })

    rerender(
      <AssumptionBlockView
        {...props({
          attrs: { kind: 'assumption', status: 'open' },
          updateAttributes,
        })}
      />
    )
    await user.selectOptions(
      screen.getByLabelText('Assumption status'),
      'confirmed'
    )
    expect(updateAttributes).toHaveBeenCalledWith({ status: 'confirmed' })
  })
})

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  RichTextEditor,
  normalizeLinkHref,
  normalizeMediaSrc,
} from './rich-text-editor.js'

function setup(value = '<p>hello</p>') {
  const onChange = vi.fn()
  const utils = render(<RichTextEditor value={value} onChange={onChange} />)
  const editable = utils.container.querySelector(
    '[contenteditable]'
  ) as HTMLElement
  return { onChange, editable, ...utils }
}

function selectAll(editable: HTMLElement) {
  editable.focus()
  fireEvent.keyDown(editable, { key: 'a', ctrlKey: true })
}

function lastHtml(onChange: ReturnType<typeof vi.fn>): string {
  return onChange.mock.calls.at(-1)?.[0] as string
}

describe('RichTextEditor', () => {
  it('renders the provided HTML value', () => {
    const { editable } = setup('<p>hello <strong>world</strong></p>')

    expect(editable).toHaveTextContent('hello world')
    expect(editable.querySelector('strong')).toHaveTextContent('world')
    expect(
      screen.getByRole('toolbar', { name: 'Formatting' })
    ).toBeInTheDocument()
  })

  it('passes the id through to the editable element for label association', () => {
    const onChange = vi.fn()
    const { container } = render(
      <RichTextEditor id="message-body" value="<p>hi</p>" onChange={onChange} />
    )

    expect(container.querySelector('#message-body')).toHaveAttribute(
      'contenteditable',
      'true'
    )
  })

  it('bolds the selected text', () => {
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))

    expect(lastHtml(onChange)).toBe('<p><strong>hello</strong></p>')
  })

  it('italicizes the selected text', () => {
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }))

    expect(lastHtml(onChange)).toBe('<p><em>hello</em></p>')
  })

  it('underlines the selected text', () => {
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Underline' }))

    expect(lastHtml(onChange)).toBe('<p><u>hello</u></p>')
  })

  it('strikes through the selected text', () => {
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Strikethrough' }))

    expect(lastHtml(onChange)).toBe('<p><s>hello</s></p>')
  })

  it('converts the paragraph to a bullet list', () => {
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Bullet list' }))

    expect(lastHtml(onChange)).toBe('<ul><li><p>hello</p></li></ul><p></p>')
  })

  it('converts the paragraph to a numbered list', () => {
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Numbered list' }))

    expect(lastHtml(onChange)).toBe('<ol><li><p>hello</p></li></ol><p></p>')
  })

  it('aligns the paragraph left', () => {
    const { onChange, editable } = setup(
      '<p style="text-align: center;">hello</p>'
    )

    editable.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Align left' }))

    expect(lastHtml(onChange)).toBe('<p style="text-align: left;">hello</p>')
  })

  it('aligns the paragraph center', () => {
    const { onChange, editable } = setup()

    editable.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Align center' }))

    expect(lastHtml(onChange)).toBe('<p style="text-align: center;">hello</p>')
  })

  it('aligns the paragraph right', () => {
    const { onChange, editable } = setup()

    editable.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Align right' }))

    expect(lastHtml(onChange)).toBe('<p style="text-align: right;">hello</p>')
  })

  it('adds a link around the selected text', async () => {
    const user = userEvent.setup()
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }))
    await user.type(screen.getByLabelText('Link URL'), 'example.com')
    await user.click(screen.getByRole('button', { name: 'Apply' }))

    expect(lastHtml(onChange)).toBe(
      '<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com">hello</a></p>'
    )
  })

  it('removes the link around the selected text', () => {
    const { onChange, editable } = setup(
      '<p><a href="https://example.com">hello</a></p>'
    )

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Remove link' }))

    expect(lastHtml(onChange)).toBe('<p>hello</p>')
  })

  it('closes the link row on Escape without adding a link', async () => {
    const user = userEvent.setup()
    const { onChange, editable } = setup()

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Add link' }))
    await user.type(screen.getByLabelText('Link URL'), 'example.com{Escape}')

    expect(screen.queryByLabelText('Link URL')).not.toBeInTheDocument()
    expect(
      onChange.mock.calls.map((call) => call[0] as string).join('')
    ).not.toContain('<a')
  })

  it('clears formatting from the selected text', () => {
    const { onChange, editable } = setup('<p><strong>hello</strong></p>')

    selectAll(editable)
    fireEvent.click(screen.getByRole('button', { name: 'Clear formatting' }))

    expect(lastHtml(onChange)).toBe('<p>hello</p>')
  })

  it('reflects external value changes', () => {
    const onChange = vi.fn()
    const { container, rerender } = render(
      <RichTextEditor value="<p>hello</p>" onChange={onChange} />
    )

    rerender(<RichTextEditor value="<p>updated</p>" onChange={onChange} />)

    expect(container.querySelector('[contenteditable]')).toHaveTextContent(
      'updated'
    )
  })

  it('disables the toolbar and editing when disabled', () => {
    const onChange = vi.fn()
    const { container } = render(
      <RichTextEditor value="<p>hello</p>" onChange={onChange} disabled />
    )

    expect(container.querySelector('[contenteditable]')).toHaveAttribute(
      'contenteditable',
      'false'
    )
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled()
  })
})

describe('normalizeLinkHref', () => {
  it.each([
    ['https://example.com/pay', 'https://example.com/pay'],
    ['http://example.com', 'http://example.com'],
    ['mailto:billing@example.com', 'mailto:billing@example.com'],
    ['tel:+18765550100', 'tel:+18765550100'],
    ['example.com/invoice', 'https://example.com/invoice'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeLinkHref(input)).toBe(expected)
  })

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '/relative/path',
    '#anchor',
  ])('rejects %s', (input) => {
    expect(normalizeLinkHref(input)).toBeNull()
  })
})

function setupFull(value = '<p>hello</p>') {
  const onChange = vi.fn()
  const utils = render(
    <RichTextEditor toolbar="full" value={value} onChange={onChange} />
  )
  const editable = utils.container.querySelector(
    '[contenteditable]'
  ) as HTMLElement
  return { onChange, editable, ...utils }
}

describe('RichTextEditor full toolbar', () => {
  it('shows the storefront controls the basic toolbar omits', () => {
    setupFull()

    for (const name of [
      'Text format',
      'Text color',
      'Alignment',
      'Insert image',
      'Insert video',
      'Table',
      'More formatting',
      'Show HTML',
    ])
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
  })

  it('keeps the basic toolbar free of storefront controls', () => {
    setup()

    expect(screen.queryByRole('button', { name: 'Text format' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Insert video' })).toBeNull()
  })

  it('labels the format trigger with the current block', () => {
    setupFull('<h2>Title</h2>')

    expect(
      screen.getByRole('button', { name: 'Text format' })
    ).toHaveTextContent('Heading 2')
  })

  it('turns the selected paragraph into a heading', async () => {
    const user = userEvent.setup()
    const { onChange, editable } = setupFull()

    selectAll(editable)
    await user.click(screen.getByRole('button', { name: 'Text format' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Heading 3' }))

    // StarterKit's trailing-node extension appends an empty paragraph.
    expect(lastHtml(onChange)).toMatch(/^<h3>hello<\/h3>/)
  })

  it('inserts an https image from the URL form', async () => {
    const user = userEvent.setup()
    const { onChange } = setupFull()

    await user.click(screen.getByRole('button', { name: 'Insert image' }))
    await user.type(
      screen.getByLabelText('Image URL'),
      'https://cdn.example.com/a.png'
    )
    await user.click(screen.getByRole('button', { name: 'Apply' }))

    expect(lastHtml(onChange)).toContain('src="https://cdn.example.com/a.png"')
  })

  it('refuses a non-https image source', async () => {
    const user = userEvent.setup()
    const { onChange } = setupFull()

    await user.click(screen.getByRole('button', { name: 'Insert image' }))
    await user.type(screen.getByLabelText('Image URL'), 'javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: 'Apply' }))

    expect(
      onChange.mock.calls.some(([html]) => String(html).includes('<img'))
    ).toBe(false)
    expect(screen.queryByLabelText('Image URL')).toBeNull()
  })

  it('edits the HTML source and applies it when returning to the editor', async () => {
    const user = userEvent.setup()
    const { onChange } = setupFull()

    await user.click(screen.getByRole('button', { name: 'Show HTML' }))
    const source = screen.getByLabelText('HTML source')
    expect(source).toHaveValue('<p>hello</p>')

    fireEvent.change(source, { target: { value: '<p>bye</p>' } })
    await user.click(screen.getByRole('button', { name: 'Show editor' }))

    expect(lastHtml(onChange)).toBe('<p>bye</p>')
    expect(screen.queryByLabelText('HTML source')).toBeNull()
  })

  it('disables formatting controls while the HTML source is shown', async () => {
    const user = userEvent.setup()
    setupFull()

    await user.click(screen.getByRole('button', { name: 'Show HTML' }))

    expect(screen.getByRole('button', { name: 'Text format' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled()
  })
})

describe('normalizeMediaSrc', () => {
  it.each([
    ['https://cdn.example.com/a.png', 'https://cdn.example.com/a.png'],
    ['  https://youtu.be/abc  ', 'https://youtu.be/abc'],
    ['http://cdn.example.com/a.png', null],
    ['javascript:alert(1)', null],
    ['data:image/png;base64,AAAA', null],
    ['/relative.png', null],
    ['', null],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeMediaSrc(input)).toBe(expected)
  })
})

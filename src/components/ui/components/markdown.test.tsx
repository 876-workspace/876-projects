import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Markdown } from './markdown.js'

describe('Markdown', () => {

  it('drops unsafe URL schemes and leaves raw HTML inert', () => {
    const { container } = render(
      <Markdown
        content={'[bad](javascript:alert(1))\n\n<script>alert(1)</script>'}
      />
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container.querySelector('script')).not.toBeInTheDocument()
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument()
  })

  it('highlights known fenced code with hljs token markup', () => {
    const { container } = render(
      <Markdown content={'```ts\nconst release = true\n```'} />
    )

    expect(container.querySelector('code.hljs.language-ts')).toBeInTheDocument()
    expect(container.querySelector('.hljs-keyword')).toHaveTextContent('const')
  })

  it('renders an unknown fenced language as plain code without throwing', () => {
    const { container } = render(
      <Markdown content={'```madeup\nlaunch now\n```'} />
    )

    expect(container.querySelector('code.language-madeup')).toHaveTextContent(
      'launch now'
    )
    expect(container.querySelector('.hljs-keyword')).not.toBeInTheDocument()
  })

  it('renders task list checkboxes as disabled read-only controls', () => {
    render(<Markdown content={'- [ ] Leave the renderer read-only'} />)

    expect(screen.getByRole('checkbox', { checked: false })).toBeDisabled()
  })

  it('renders checked task items as checked and muted', () => {
    const { container } = render(<Markdown content={'- [x] Ship the reader'} />)

    expect(screen.getByRole('checkbox', { checked: true })).toBeDisabled()
    expect(container.firstElementChild).toHaveClass(
      '[&_li:has(input[type=checkbox]:checked)]:text-muted-foreground'
    )
  })

  it('continues to permit https and mailto links through safeUrl', () => {
    render(
      <Markdown
        content={
          '[Docs](https://876.example/docs) and [Support](mailto:help@876.example)'
        }
      />
    )

    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      'https://876.example/docs'
    )
    expect(screen.getByRole('link', { name: 'Support' })).toHaveAttribute(
      'href',
      'mailto:help@876.example'
    )
  })
})

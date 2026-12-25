import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Markdown } from './markdown.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Markdown links', () => {
  it('Javascript URL, in a release link, is dropped while the text stays visible', () => {
    render(<Markdown content={'[Release dashboard](javascript:alert(1))'} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Release dashboard')).toBeInTheDocument()
  })

  it('Data URL, in an export link, is dropped while the text stays visible', () => {
    render(
      <Markdown content={'[Export archive](data:text/plain;base64,aGVsbG8=)'} />
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Export archive')).toBeInTheDocument()
  })

  it('Vbscript URL, in a legacy report link, is dropped while the text stays visible', () => {
    render(<Markdown content={'[Legacy report](vbscript:MsgBox(1))'} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Legacy report')).toBeInTheDocument()
  })

  it('Http URL, in a status link, is kept with its href', () => {
    render(<Markdown content={'[Status page](http://status.example.com)'} />)
    const link = screen.getByRole('link', { name: 'Status page' })

    expect(link).toHaveAttribute('href', 'http://status.example.com')
  })

  it('Https URL, in a runbook link, is kept with its href', () => {
    render(
      <Markdown
        content={'[Deploy runbook](https://runbooks.example.com/deploy)'}
      />
    )
    const link = screen.getByRole('link', { name: 'Deploy runbook' })

    expect(link).toHaveAttribute('href', 'https://runbooks.example.com/deploy')
  })

  it('Mailto URL, in a support link, is kept with its href', () => {
    render(<Markdown content={'[Email support](mailto:support@example.com)'} />)
    const link = screen.getByRole('link', { name: 'Email support' })

    expect(link).toHaveAttribute('href', 'mailto:support@example.com')
  })

  it('Relative link, to onboarding docs, is kept with its original href', () => {
    render(<Markdown content={'[Onboarding guide](/docs/onboarding)'} />)
    const link = screen.getByRole('link', { name: 'Onboarding guide' })

    expect(link).toHaveAttribute('href', '/docs/onboarding')
  })
})

describe('Markdown safety', () => {
  it('Image onerror payload, in raw HTML, creates no image element', () => {
    const { container } = render(
      <Markdown
        content={'<img src="https://cdn.example.com/x.png" onerror="alert(1)">'}
      />
    )

    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[onerror]')).toBeNull()
    expect(screen.getByText(/onerror/)).toBeInTheDocument()
  })
})

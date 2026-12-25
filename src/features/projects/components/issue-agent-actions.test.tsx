// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { IssueAgentActions } from './issue-agent-actions.js'

const props = {
  issueRef: 'BILL-100',
  brief: '# BILL-100 — Storage-backed images for billing plans\n\nBrief body',
  issueUrl: 'https://projects.example.com/issues/BILL-100',
}

describe('IssueAgentActions', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders a failure state when the clipboard rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.assign(navigator, { clipboard: { writeText } })
    render(<IssueAgentActions {...props} />)

    fireEvent.click(screen.getByRole('button', { name: 'More copy options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy ref' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not copy. Try again.'
    )
  })
})

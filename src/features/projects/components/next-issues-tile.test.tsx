/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { NextIssuesTile } from './next-issues-tile.js'

const suggestion = {
  issue: {
    id: 'iss_1',
    identifier: 'ALP-1',
    title: 'Add the schema',
    priority: 'high',
    projectKey: 'ALP',
  },
  unblocks: 2,
  chain: ['ALP-2', 'ALP-3'],
  reason: 'Unblocks 2 Issues: ALP-2, ALP-3',
}

describe('NextIssuesTile', () => {
  it('shows the key, title, count and the chain on focus', async () => {
    render(
      <NextIssuesTile
        state={{ status: 'ok', suggestions: [suggestion], cycles: [] }}
      />
    )

    const link = screen.getByRole('link', { name: /ALP-1 Add the schema/ })
    expect(link).toHaveAttribute('href', '/issues/ALP-1')
    expect(link).toHaveTextContent('Unblocks 2')
    // The chain is part of the link for assistive technology.
    expect(link).toHaveAccessibleName(/ALP-2, ALP-3/)
    fireEvent.focus(link)
    expect(
      await screen.findAllByText('Unblocks 2 Issues: ALP-2, ALP-3')
    ).not.toHaveLength(0)
  })

  it('says there are no dependencies when the list is empty', () => {
    render(
      <NextIssuesTile state={{ status: 'ok', suggestions: [], cycles: [] }} />
    )

    expect(screen.getByText('No dependencies to resolve.')).toBeInTheDocument()
    expect(screen.queryByText(/Circular/)).not.toBeInTheDocument()
  })

  it('names circular dependencies and counts the ones not shown', () => {
    render(
      <NextIssuesTile
        state={{
          status: 'ok',
          suggestions: [],
          cycles: [['A-1', 'A-2'], ['B-1'], ['C-1'], ['D-1']],
        }}
      />
    )

    expect(
      screen.getByText('Circular dependency: A-1, A-2')
    ).toBeInTheDocument()
    expect(screen.getByText('1 more circular dependencies')).toBeInTheDocument()
  })

  it('shows loading', () => {
    render(<NextIssuesTile state={{ status: 'loading' }} />)

    expect(screen.getByRole('region')).toHaveAttribute('aria-busy', 'true')
  })

  it('never shows a failure as an empty list', () => {
    const { rerender } = render(
      <NextIssuesTile state={{ status: 'error', message: 'Service is down' }} />
    )
    expect(screen.getByRole('status')).toHaveTextContent('Service is down')
    expect(
      screen.queryByText('No dependencies to resolve.')
    ).not.toBeInTheDocument()

    rerender(
      <NextIssuesTile state={{ status: 'unavailable', reason: 'No access' }} />
    )
    expect(screen.getByRole('status')).toHaveTextContent('No access')
  })
})

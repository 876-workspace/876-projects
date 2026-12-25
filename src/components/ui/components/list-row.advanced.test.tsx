import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ListRow, ListRowGroup } from './list-row.js'

describe('ListRow interaction', () => {
  it('OnClick row, without an href, renders a button that fires the handler', () => {
    const handleClick = vi.fn()
    render(
      <ListRowGroup>
        <ListRow
          title="Triage the overnight support backlog"
          subtitle="ALP-30 · Alpine"
          onClick={handleClick}
        />
      </ListRowGroup>
    )
    const rowButton = screen.getByRole('button', {
      name: /Triage the overnight support backlog/,
    })

    expect(rowButton).toContainElement(
      screen.getByText('Triage the overnight support backlog')
    )

    fireEvent.click(rowButton)

    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  it('Href row, with both href and onClick, renders a link and no button', () => {
    const handleClick = vi.fn()
    render(
      <ListRowGroup>
        <ListRow
          href="/issues/ALP-12"
          onClick={handleClick}
          title="Fix the auth race condition"
        />
      </ListRowGroup>
    )

    expect(screen.getByRole('link')).toHaveAttribute('href', '/issues/ALP-12')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('Trailing action, inside a linked row, keeps exactly one link', () => {
    render(
      <ListRowGroup>
        <ListRow
          href="/issues/ALP-12"
          title="Fix the auth race condition"
          subtitle="ALP-12 · Alpine"
          trailing={<button type="button">Follow</button>}
        />
      </ListRowGroup>
    )

    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument()
  })
})

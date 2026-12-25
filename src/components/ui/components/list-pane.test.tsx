import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import {
  ListPane,
  ListPaneBody,
  ListPaneHeader,
  ListPaneItem,
} from './list-pane.js'

describe('ListPaneItem', () => {
  it('marks only the selected row as current', () => {
    render(
      <ListPane>
        <ListPaneHeader>Customers</ListPaneHeader>
        <ListPaneBody>
          <ListPaneItem
            href="/customers/cus_2kL9mN4q"
            label="View customer Alejandra Reyes"
            title="Alejandra Reyes"
            selected
          />
          <ListPaneItem
            href="/customers/cus_7pQ2rS5t"
            label="View customer Devon Blake"
            title="Devon Blake"
          />
        </ListPaneBody>
      </ListPane>
    )

    const selected = screen.getByRole('link', {
      name: 'View customer Alejandra Reyes',
    })
    expect(selected).toHaveAttribute('aria-current', 'true')
    expect(selected).toHaveAttribute('data-state', 'selected')

    const other = screen.getByRole('link', {
      name: 'View customer Devon Blake',
    })
    expect(other).not.toHaveAttribute('aria-current')
    expect(other).not.toHaveAttribute('data-state')
  })

  it('does not contain the overscroll-containment that traps the page scroll', () => {
    // Regression: `overscroll-contain` on an in-page pane stops the wheel from
    // reaching the page, and in Chrome it does so even when the pane has
    // nothing to scroll — the screen freezes under the cursor.
    render(<ListPaneBody data-testid="body" />)

    expect(screen.getByTestId('body').className).not.toContain('overscroll')
  })
})

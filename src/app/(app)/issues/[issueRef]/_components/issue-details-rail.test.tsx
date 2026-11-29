/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Sheet, SheetTrigger } from '@/components/ui/components/sheet'
import { IssueDetailsRail } from './issue-details-rail.js'

function renderRail() {
  return render(
    <Sheet>
      <SheetTrigger>Details ›</SheetTrigger>
      <IssueDetailsRail
        details={<section data-testid="issue-details">Issue details</section>}
      >
        <button type="button">Work section</button>
      </IssueDetailsRail>
    </Sheet>
  )
}

describe('IssueDetailsRail', () => {
  afterEach(() => {
    document.body.style.overflow = ''
  })

  it('opens the shared bottom sheet and closes on Escape, restoring focus', async () => {
    renderRail()
    const trigger = screen.getByRole('button', { name: 'Details ›' })
    fireEvent.click(trigger)

    expect(screen.getByRole('dialog', { name: 'Details' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('dialog', { name: 'Details' })).getByText(
        'Issue details'
      )
    ).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Details' }), {
      key: 'Escape',
    })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('has a visible Close control', () => {
    renderRail()
    fireEvent.click(screen.getByRole('button', { name: 'Details ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/runs/run',
  useSearchParams: () =>
    new URLSearchParams(
      'section=reports&activityCursor=event-9&reportCursor=report-1&c_view=system%3Aall'
    ),
}))

const { RunSectionTabs } = await import('./run-section-tabs.js')

afterEach(cleanup)

describe('run section tabs', () => {
  it('marks the section in the address and keeps the list and cursors', async () => {
    const user = userEvent.setup()
    render(<RunSectionTabs runId="run" />)

    // Past the sixth tab the rest, Reports among them, are under More.
    expect(screen.queryByRole('link', { name: 'Reports' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'More' }))

    const reports = await screen.findByRole('menuitem', { name: 'Reports' })
    expect(reports).toHaveAttribute('aria-current', 'page')
    expect(reports).toHaveAttribute(
      'href',
      '/runs/run?section=reports&activityCursor=event-9&c_view=system%3Aall'
    )
    expect(
      screen.queryByRole('menuitem', { name: 'Transcripts & traces' })
    ).toBeNull()
  })
})

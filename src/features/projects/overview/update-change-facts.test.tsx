// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { UpdateChangeFacts } from '@876/projects/contracts'

const request = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request }))
import { UpdateChangePreview } from './update-change-facts.js'

const changes: UpdateChangeFacts = {
  previousUpdateId: 'upd_1',
  previousPublishedAt: 200,
  asOf: 300,
  baseline: false,
  incomplete: true,
  facts: [
    {
      kind: 'target-date',
      at: 220,
      href: '/projects/prj_a/activity',
      before: '1711929600',
      after: '1712016000',
    },
  ],
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('previews independently from the narrative and reads fresh data only on request', async () => {
  request.mockResolvedValueOnce({ data: changes, error: null })
  render(
    <form>
      <UpdateChangePreview endpoint="/api/projects/prj_a/updates/change-preview" />
    </form>
  )
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(
    screen.getByRole('button', { name: 'Preview recorded changes' })
  )
  expect(
    await screen.findByRole('link', { name: /Target date:/ })
  ).toBeInTheDocument()
  expect(request).toHaveBeenCalledWith(
    '/api/projects/prj_a/updates/change-preview',
    { cache: 'no-store' }
  )
})

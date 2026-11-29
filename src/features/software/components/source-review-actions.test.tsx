import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SourceReviewActions } from './source-review-actions.js'

const mocks = vi.hoisted(() => ({ review: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/client', () => ({
  client: { software: { reviewBinding: mocks.review } },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('retargets a path through the authorized review endpoint without marking it verified', async () => {
  mocks.review.mockResolvedValue({
    data: { freshness: 'needs-review' },
    error: null,
  })
  render(
    <SourceReviewActions
      projectId="p"
      entityRef="e"
      linkId="l"
      observedRevision={null}
      bindingKind="path"
    />
  )
  fireEvent.change(screen.getByLabelText('Replacement repository path'), {
    target: { value: 'src/repaired.ts' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Retarget path' }))
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
  expect(mocks.review).toHaveBeenCalledWith('p', 'e', 'l', {
    action: 'retarget',
    locator: 'src/repaired.ts',
  })
})

it('does not offer path retargeting for symbol bindings', () => {
  render(
    <SourceReviewActions
      projectId="p"
      entityRef="e"
      linkId="l"
      observedRevision={null}
      bindingKind="symbol"
    />
  )
  expect(screen.queryByRole('button', { name: 'Retarget path' })).toBeNull()
})

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
import {
  FollowUpdateSubject,
  WeeklyUpdateDigest,
} from './update-feed-controls.js'

beforeEach(() => vi.clearAllMocks())

describe('personal project update feed controls', () => {
  it('follows or hides visible work via the existing authenticated workspace', async () => {
    mocks.request.mockResolvedValue({ data: { following: false } })
    render(
      <FollowUpdateSubject
        subjectId="i_child"
        subjectType="initiative"
        followed
        directlyFollowed={false}
      />
    )
    expect(
      screen.getByText('Included via a followed initiative.')
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Hide from Following' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
    const [url, options] = mocks.request.mock.calls[0]!
    expect(url).toBe('/api/project-updates')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({
      subjectType: 'initiative',
      subjectId: 'i_child',
      following: false,
    })
  })
  it('opts into and out of an inbox-only digest using its latest revision', async () => {
    mocks.request
      .mockResolvedValueOnce({ data: { enabled: true, revision: 2 } })
      .mockResolvedValueOnce({ data: { enabled: false, revision: 3 } })
    render(
      <WeeklyUpdateDigest
        organizationId="org_1"
        initial={{ enabled: false, revision: 1 }}
      />
    )
    expect(screen.getByText(/No email/)).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Turn on weekly digest' })
    )
    const turnOff = await screen.findByRole('button', {
      name: 'Turn off weekly digest',
    })
    fireEvent.click(turnOff)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Weekly digest is off.'
    )
    expect(
      mocks.request.mock.calls.map(([, input]) => JSON.parse(input.body))
    ).toEqual([
      { organizationId: 'org_1', revision: 1, enabled: true },
      { organizationId: 'org_1', revision: 2, enabled: false },
    ])
  })
})

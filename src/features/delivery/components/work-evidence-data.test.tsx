import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
const mocks = vi.hoisted(() => ({ authorization: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      sessions: { currentAuthorization: mocks.authorization },
    },
  },
}))
const { AuthorizationEvidenceData } =
  await import('./authorization-evidence-data.js')

beforeEach(() => vi.resetAllMocks())

it('renders durable authorization evidence and current prohibitions', async () => {
  mocks.authorization.mockResolvedValue({
    error: null,
    data: {
      sessionId: 'session',
      permission: {
        authorizedActions: ['implement', 'fix'],
        prohibitions: ['merge'],
      },
      events: [
        {
          id: 'event',
          at: 1000,
          evidenceQuote: 'Implement the fix but do not merge.',
        },
      ],
    },
  })
  render(
    await AuthorizationEvidenceData({
      orgId: 'org',
      issueId: 'issue',
      sessionIds: ['session'],
    })
  )
  expect(screen.getByText('Implement the fix but do not merge.')).toBeTruthy()
  expect(screen.getByText(/Prohibited: merge/)).toBeTruthy()
  expect(mocks.authorization).toHaveBeenCalledWith('org', 'session', 'issue')
})

import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
const mocks = vi.hoisted(() => ({ checklist: vi.fn(), authorization: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      tasks: { listNativeChecklists: mocks.checklist },
      sessions: { currentAuthorization: mocks.authorization },
    },
  },
}))
const { NativeChecklistData } = await import('./native-checklist-data')
const { AuthorizationEvidenceData } =
  await import('./authorization-evidence-data')

beforeEach(() => vi.resetAllMocks())

it('preserves excluded raw todos and discloses degraded sync', async () => {
  mocks.checklist.mockResolvedValue({
    error: null,
    data: [
      {
        id: 'snapshot',
        createdAt: 1000,
        syncStatus: 'degraded',
        items: [
          {
            externalTaskId: 'a',
            title: 'Implement phase 1: gates',
            lintCodes: ['TASK_STRUCTURAL_WRAPPER'],
            effectiveTaskClass: 'work',
            status: 'pending',
          },
          {
            externalTaskId: 'b',
            title: 'Sync Projects tasks',
            lintCodes: ['BOOKKEEPING_TASK'],
            effectiveTaskClass: 'system',
            status: 'pending',
          },
        ],
      },
    ],
  })
  render(await NativeChecklistData({ orgId: 'org', runId: 'run' }))
  expect(screen.getByText(/Tasks sync degraded/)).toBeTruthy()
  expect(screen.getByText(/Implement phase 1: gates/)).toBeTruthy()
  expect(screen.getByText(/invalid semantic title/)).toBeTruthy()
  expect(screen.getByText(/\[system\]/)).toBeTruthy()
})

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

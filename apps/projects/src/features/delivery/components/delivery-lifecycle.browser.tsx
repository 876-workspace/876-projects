import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { LiveScopeCard } from '@/features/live/components/live-scope-card'
import { liveScope } from '@/features/live/live-fixtures'
import { RunFinalization, RetryIssueLifecycle } from './run-finalization'
import { client } from '@/lib/client'
import { runSchema } from '@876/projects/contracts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh() {} }),
  usePathname: () => '/delivery',
}))
vi.mock('@/lib/client', () => ({
  client: {
    delivery: {
      finalizeRun: vi.fn(),
      resumeRun: vi.fn(),
      retryIssueLifecycle: vi.fn(),
    },
  },
}))

it.each([
  ['live', 'Live'],
  ['verifying', 'Verifying'],
  ['waiting', 'Waiting'],
  ['needs-attention', 'Needs attention'],
  ['ready-to-finalize', 'Ready to finalize'],
  ['interrupted-recently', 'Interrupted'],
  ['completed-recently', 'Completed'],
  ['failed-recently', 'Failed'],
] as const)('renders %s truthfully in Chromium', async (state, label) => {
  const scope = liveScope()
  scope.lifecycle = { ...scope.lifecycle!, state, label }
  const work = scope.currentWork[0]!
  if (!['live', 'verifying'].includes(state)) {
    scope.signal = { state: 'stale', lastSeenAt: 1 }
    for (const execution of work.activeExecutions) {
      execution.status = 'running'
      execution.leaseObservedAt = 1
      execution.presence = {
        state: 'stale',
        basis: 'lease',
        lastActivityAt: 1,
        ageSeconds: 999,
        expiresAt: 91,
      }
    }
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    root.render(<LiveScopeCard scope={scope} now={1000} />)
    await expect.poll(() => host.textContent).toContain(label)
    if (state === 'needs-attention') {
      expect(host.textContent).toContain('No signal')
      expect(host.textContent).not.toContain('Running · stale presence')
    }
  } finally {
    root.unmount()
    host.remove()
  }
})

it('reconciles Tasks during operator finalization and offers honest resume instructions', async () => {
  vi.mocked(client.delivery.finalizeRun).mockResolvedValue({
    data: runSchema.parse({
      object: 'projects.run',
      id: 'run',
      tenantId: 'tenant',
      projectId: 'project',
      issueId: 'issue',
      number: 1,
      title: 'Verify discovery',
      status: 'completed',
      result: 'completed',
      strategy: 'direct',
      targets: [],
      baseBranch: null,
      workingBranch: null,
      startedAt: 900,
      completedAt: 1000,
      createdByUserId: null,
      sourceRef: null,
      createdAt: 900,
      updatedAt: 1000,
    }),
    error: null,
  })
  vi.mocked(client.delivery.resumeRun).mockResolvedValue({
    data: { runId: 'run', issueId: 'issue' },
    error: null,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const user = userEvent.setup()
  try {
    root.render(
      <RunFinalization
        runId="run"
        tasks={[{ id: 'task', title: 'Verify discovery' }]}
      />
    )
    await expect.poll(() => host.querySelector('summary')).toBeTruthy()
    await user.click(host.querySelector('summary')!)
    await user.click(
      [...host.querySelectorAll('button')].find(
        (button) => button.textContent === 'Resume'
      )!
    )
    await expect.poll(() => host.textContent).toContain('Paste into your agent')
    await user.type(
      host.querySelector('textarea')!,
      'Discovery verified independently.'
    )
    await user.click(host.querySelector('input[type=checkbox]')!)
    await user.click(
      [...host.querySelectorAll('button')].find(
        (button) => button.textContent === 'Record outcome'
      )!
    )
    await expect
      .poll(() => vi.mocked(client.delivery.finalizeRun).mock.calls.length)
      .toBe(1)
    expect(client.delivery.finalizeRun).toHaveBeenCalledWith('run', {
      result: 'completed',
      completionSummary: 'Discovery verified independently.',
      taskResolutions: [{ taskId: 'task', status: 'completed' }],
    })
  } finally {
    root.unmount()
    host.remove()
  }
})

it('shows blocked Issue completion and retries it through the operator action', async () => {
  vi.mocked(client.delivery.retryIssueLifecycle).mockResolvedValue({
    data: { issueId: 'issue', status: 'done' },
    error: null,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const user = userEvent.setup()
  try {
    root.render(
      <RetryIssueLifecycle runId="run" reason="Workflow approval required" />
    )
    await expect.poll(() => host.querySelector('button')).toBeTruthy()
    expect(host.textContent).toContain('Workflow approval required')
    await user.click(host.querySelector('button')!)
    await expect
      .poll(() => host.textContent)
      .toContain('Issue completion recorded.')
  } finally {
    root.unmount()
    host.remove()
  }
})

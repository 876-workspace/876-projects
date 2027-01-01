import { describe, expect, it, vi } from 'vitest'

// The end of a session skipped both: a correction and the session's own to-do.
const attempts = [
  { taskId: 'correction', taskClass: 'correction' },
  { taskId: 'todo', taskClass: null },
]

vi.mock('../../../db/index.js', () => {
  const none = { findMany: async () => [], findFirst: async () => null }
  return {
    prisma: {
      run: {
        findFirst: async () => ({
          id: 'run',
          issueId: 'iss',
          projectId: 'prj',
        }),
      },
      runTaskAttempt: {
        // Like the database, answers the task class only when it is selected.
        findMany: async ({ select }: { select: { task?: unknown } }) =>
          attempts.map(({ taskId, taskClass }) => ({
            taskId,
            status: 'skipped',
            updatedAt: 1n,
            ...(select.task ? { task: { taskClass } } : {}),
          })),
      },
      repositoryChange: { count: async () => 0 },
      verification: none,
      issueAcceptanceCriterion: none,
      execution: none,
      runStep: none,
      projectDevelopmentPolicy: none,
      brief: none,
      softwareEntityLink: none,
    },
  }
})
vi.mock('../../docs/index.js', () => ({
  docsDebtForRun: async () => undefined,
}))

const { resolveResultCompletionBlockers, resolveTrackingRequirements } =
  await import('../delivery.completion.js')
const { readRunCompletionState } =
  await import('../delivery.finalization-repository.js')
const { getCompletionRequirements } = await import('../delivery.repository.js')

describe('a correction the end of a session skipped', () => {
  it('still refuses a successful completion of its Run', async () => {
    const state = await readRunCompletionState('ten', 'prj', 'run')
    expect(resolveResultCompletionBlockers(state!, 'completed')).toContainEqual(
      {
        kind: 'tasks',
        ids: ['correction'],
      }
    )
  })

  it('is still open in the list of requirements', async () => {
    const run = { id: 'run', strategy: 'direct' }
    const requirements = await getCompletionRequirements(
      'ten',
      'run',
      'prj',
      run as never
    )
    expect(
      resolveTrackingRequirements({
        ...requirements,
        run,
        checks: [],
        criteria: [],
        executions: [],
        reports: [],
      })
    ).toContainEqual(
      expect.objectContaining({
        kind: 'tasks',
        state: 'pending',
        relatedIds: ['correction'],
      })
    )
  })
})

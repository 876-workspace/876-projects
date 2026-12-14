import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KnowledgeActor } from '../software/project-access.js'

const m = vi.hoisted(() => {
  const tx = {
    repository: { findFirst: vi.fn(), findMany: vi.fn() },
    execution: { findFirst: vi.fn() },
    codePullRequest: { count: vi.fn() },
    repositoryReleaseMerge: {
      createMany: vi.fn(),
      findMany: vi.fn(),
      updateManyAndReturn: vi.fn(),
    },
    deployment: { findFirst: vi.fn() },
    operationLock: { findMany: vi.fn() },
    machine: { findMany: vi.fn() },
  }
  return {
    tx,
    db: { ...tx, $transaction: vi.fn((callback) => callback(tx)) },
    read: vi.fn(),
    write: vi.fn(),
    access: vi.fn(),
    acquire: vi.fn(),
    renew: vi.fn(),
    release: vi.fn(),
    hold: vi.fn(),
  }
})
vi.mock('../../db/index.js', () => ({ prisma: m.db }))
vi.mock('../software/project-access.js', () => ({
  canReadProject: m.read,
  canWriteProject: m.write,
  getAccessibleProjectScope: m.access,
}))
vi.mock('./delivery.locks-repository.js', () => ({
  RELEASE_LOCK_PREFIX: 'release:repo:',
  acquire: m.acquire,
  renew: m.renew,
  release: m.release,
  hold: m.hold,
}))
vi.mock('./delivery.locks-service.js', () => ({
  serializeOperationLock: (x: unknown) => x,
}))

import {
  changeReleaseQueue,
  releaseQueuesForBoard,
} from './delivery.release-queue.js'

const actor: KnowledgeActor = {
  kind: 'person',
  userId: 'person',
  delegatedProjectId: null,
  executionId: null,
}
const input = { holderExecutionId: 'orchestrator' }
const fence = { ...input, fencingToken: '2' }
const perform = (operation: Parameters<typeof changeReleaseQueue>[4]) =>
  changeReleaseQueue('tenant', 'repo', 'person', actor, operation)
const proof = {
  id: 'deployment',
  startedAt: 15n,
  finishedAt: 20n,
  release: {
    tag: 'v1.2',
    changeEntries: [
      {
        pullRequestUrl: 'https://example.org/acme/repo/pull/2',
        commitSha: null,
      },
    ],
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  m.db.$transaction.mockImplementation((callback) => callback(m.tx))
  m.tx.repository.findFirst.mockResolvedValue({
    projectLinks: [
      { project: { id: 'p1', tenantId: 'tenant', visibility: 'organization' } },
    ],
  })
  m.tx.execution.findFirst.mockResolvedValue({
    startedAt: 1n,
    status: 'running',
    finishedAt: null,
    harnessSession: { endedAt: null },
    runtimeBinding: { machineId: 'trusted-machine' },
  })
  m.read.mockResolvedValue(true)
  m.write.mockResolvedValue({ ok: true })
  m.hold.mockResolvedValue({ acquiredAt: 10n })
  m.release.mockResolvedValue(true)
  m.tx.deployment.findFirst.mockResolvedValue(proof)
})

describe('repository release queues', () => {
  it('claims the tenant repository with the machine from the actor-owned orchestrator', async () => {
    m.acquire.mockResolvedValue({ fencingToken: '1' })
    expect(await perform({ action: 'claim', input })).toMatchObject({
      error: null,
    })
    expect(m.tx.execution.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant',
          id: 'orchestrator',
          role: 'orchestrator',
          run: { projectId: { in: ['p1'] } },
          harnessSession: { userId: 'person' },
        },
      })
    )
    expect(m.acquire).toHaveBeenCalledWith(
      'tenant',
      {
        scope: 'release:repo:repo',
        holderExecutionId: 'orchestrator',
        machineId: 'trusted-machine',
        ttlSeconds: 90,
      },
      m.tx
    )
  })
  it('returns a conflict instead of allowing a second holder', async () => {
    m.acquire.mockResolvedValue(null)
    expect((await perform({ action: 'claim', input })).error?.code).toBe(
      'projects/operation-lock-held'
    )
  })
  it('does not allow a private co-linked Project, non-owner execution or terminal orchestrator', async () => {
    m.read.mockResolvedValueOnce(false)
    expect((await perform({ action: 'claim', input })).error?.code).toBe(
      'projects/repository-not-found'
    )
    m.tx.execution.findFirst.mockResolvedValueOnce(null)
    expect((await perform({ action: 'claim', input })).error?.code).toBe(
      'projects/forbidden'
    )
    m.tx.execution.findFirst.mockResolvedValueOnce({
      status: 'succeeded',
      startedAt: 1n,
      finishedAt: 2n,
      runtimeBinding: { machineId: 'trusted-machine' },
    })
    expect((await perform({ action: 'claim', input })).error?.code).toBe(
      'projects/execution-terminal'
    )
    expect(m.acquire).not.toHaveBeenCalled()
  })
  it('rejects stale fences before reading merge evidence or modifying the queue', async () => {
    m.hold.mockResolvedValue(null)
    expect(
      (await perform({ action: 'enqueue', input: { ...fence, numbers: [2] } }))
        .error?.code
    ).toBe('projects/operation-lock-lost')
    expect(
      (
        await perform({
          action: 'finish',
          input: { ...fence, deploymentId: 'deployment' },
        })
      ).error?.code
    ).toBe('projects/operation-lock-lost')
    expect(m.tx.codePullRequest.count).not.toHaveBeenCalled()
    expect(m.tx.deployment.findFirst).not.toHaveBeenCalled()
  })
  it('queues only merged pull requests in this tenant and repository, without resurrecting shipped rows', async () => {
    m.tx.codePullRequest.count.mockResolvedValueOnce(1).mockResolvedValueOnce(2)
    const request = {
      action: 'enqueue',
      input: { ...fence, numbers: [3, 2, 2] },
    } as const
    const enqueue = () =>
      perform({
        ...request,
        input: { ...request.input, numbers: [...request.input.numbers] },
      })
    expect((await enqueue()).error?.code).toBe(
      'projects/github-pull-request-not-found'
    )
    expect(m.tx.repositoryReleaseMerge.createMany).not.toHaveBeenCalled()
    m.tx.repositoryReleaseMerge.findMany.mockResolvedValue([{ number: 3 }])
    expect(await enqueue()).toEqual({ data: { numbers: [3] }, error: null })
    expect(m.tx.codePullRequest.count).toHaveBeenLastCalledWith({
      where: {
        tenantId: 'tenant',
        repositoryId: 'repo',
        number: { in: [2, 3] },
        state: 'merged',
        mergedAt: { not: null },
      },
    })
    expect(m.tx.repositoryReleaseMerge.createMany).toHaveBeenCalledWith({
      data: [2, 3].map((number) => ({
        tenantId: 'tenant',
        repositoryId: 'repo',
        number,
        queuedByExecutionId: 'orchestrator',
      })),
      skipDuplicates: true,
    })
  })
  it('ships only pending merges evidenced by the holder’s recorded production release and before deployment started', async () => {
    m.tx.repositoryReleaseMerge.updateManyAndReturn.mockResolvedValue([
      { number: 2 },
    ])
    const finish = () =>
      perform({
        action: 'finish',
        input: { ...fence, deploymentId: 'deployment' },
      })
    expect(await finish()).toEqual({
      data: { numbers: [2], tag: 'v1.2' },
      error: null,
    })
    expect(m.tx.deployment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant',
          environment: 'production',
          status: 'succeeded',
          actorUserId: 'person',
          startedAt: { gt: 10n },
          release: {
            status: 'released',
            releaseUnit: { repositoryId: 'repo' },
            tag: { not: null },
          },
        }),
      })
    )
    expect(
      m.tx.repositoryReleaseMerge.updateManyAndReturn
    ).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        repositoryId: 'repo',
        shippedAt: null,
        queuedAt: { lte: 15n },
        pullRequest: {
          state: 'merged',
          mergedAt: { lte: 15n },
          OR: [
            { url: { in: [proof.release.changeEntries[0]!.pullRequestUrl] } },
            { mergeCommitSha: { in: [] } },
          ],
        },
      },
      data: { shippedTag: 'v1.2', shippedAt: 20n, deploymentId: 'deployment' },
      select: { number: true },
    })
    m.release.mockResolvedValue(false)
    expect((await finish()).error?.code).toBe('projects/operation-lock-lost')
    expect(
      m.tx.repositoryReleaseMerge.updateManyAndReturn
    ).toHaveBeenCalledTimes(1)
  })
  it('restricts board repositories by all linked Projects and redacts private machine identities', async () => {
    m.access.mockResolvedValue({
      unrestricted: false,
      readableIds: new Set(['p1']),
    })
    m.tx.repository.findMany.mockResolvedValue([
      { id: 'repo', name: 'Projects', pendingReleaseMerges: [{ number: 2 }] },
    ])
    m.tx.operationLock.findMany.mockResolvedValue([
      {
        scope: 'release:repo:repo',
        holderExecutionId: 'secret',
        machineId: 'private',
        expiresAt: 80n,
      },
    ])
    m.tx.machine.findMany.mockResolvedValue([
      { id: 'private', visibility: 'private', ownerUserId: 'other' },
    ])
    expect(await releaseQueuesForBoard('tenant', actor)).toEqual({
      moreReleaseQueues: false,
      releaseQueues: [
        {
          name: 'Projects',
          repositoryId: 'repo',
          morePending: false,
          pendingNumbers: [2],
          owner: { machineId: null, executionId: null, expiresAt: 80 },
        },
      ],
    })
    expect(m.tx.repository.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant',
          projectLinks: {
            some: { tenantId: 'tenant' },
            every: { projectId: { in: ['p1'] } },
          },
        },
      })
    )
  })
})

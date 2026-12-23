import { describe, expect, it, vi } from 'vitest'
import { createDaemonNoticesCache, formatEndNotice } from './notices.js'
import type { DelegationApi } from './delegations.js'
import { formatNoticeBlock, type ExecutionNotice } from '@876/projects/notices'

describe('createDaemonNoticesCache', () => {
  const sampleNotice = (id: string, createdAt = 100): ExecutionNotice => ({
    id,
    tenantId: 'tenant_1',
    recipientExecutionId: 'exec_parent',
    subjectExecutionId: 'exec_child',
    kind: 'child.connected',
    summary: 'worker on Brief A (child): connected and working.',
    payload: {},
    dedupeKey: `connected:${id}`,
    createdAt,
    seenAt: null,
  })

  it('proxies API with a 30 s cache for notices.unseen', async () => {
    let currentTime = 1_000_000
    const now = () => currentTime

    const listMock = vi.fn().mockResolvedValue({
      data: {
        object: 'list',
        data: [sampleNotice('n1'), sampleNotice('n2')],
        has_more: false,
        total_count: 2,
      },
      error: null,
    })

    const fakeApi = {
      organizationId: 'org_1',
      projects: {
        delivery: {
          executions: {
            notices: {
              list: listMock,
              seen: vi.fn(),
            },
          },
        },
      },
    } as unknown as DelegationApi

    const cache = createDaemonNoticesCache(async () => fakeApi, { now })

    // Call 1: misses cache, calls API
    const res1 = await cache.unseen('exec_parent')
    expect(res1.notices).toHaveLength(2)
    expect(listMock).toHaveBeenCalledTimes(1)
    expect(listMock).toHaveBeenCalledWith('org_1', 'exec_parent', {
      unseen: true,
      limit: 20,
      signal: expect.anything(),
    })

    // Call 2: after 5s (within the 30s TTL), hits cache, does NOT call API
    currentTime += 5_000
    const res2 = await cache.unseen('exec_parent')
    expect(res2.notices).toHaveLength(2)
    expect(listMock).toHaveBeenCalledTimes(1)

    // Call 3: after 31s (TTL expired), calls API
    currentTime += 26_000 // total +31s
    listMock.mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [sampleNotice('n3')],
        has_more: false,
        total_count: 1,
      },
      error: null,
    })
    const res3 = await cache.unseen('exec_parent')
    expect(res3.notices).toHaveLength(1)
    expect(res3.notices[0].id).toBe('n3')
    expect(listMock).toHaveBeenCalledTimes(2)
  })

  it('notices.seen marks notices seen and prunes them from cache', async () => {
    let currentTime = 1_000_000
    const now = () => currentTime

    const listMock = vi.fn().mockResolvedValue({
      data: {
        object: 'list',
        data: [sampleNotice('n1'), sampleNotice('n2')],
        has_more: false,
        total_count: 2,
      },
      error: null,
    })
    const seenMock = vi.fn().mockResolvedValue({
      data: { seen: ['n1'], count: 1 },
      error: null,
    })

    const fakeApi = {
      organizationId: 'org_1',
      projects: {
        delivery: {
          executions: {
            notices: {
              list: listMock,
              seen: seenMock,
            },
          },
        },
      },
    } as unknown as DelegationApi

    const cache = createDaemonNoticesCache(async () => fakeApi, { now })

    // Populate cache
    await cache.unseen('exec_parent')
    expect(listMock).toHaveBeenCalledTimes(1)

    // Mark 'n1' seen
    const seenRes = await cache.seen('exec_parent', ['n1'])
    expect(seenRes).toEqual({ seen: ['n1'], count: 1 })
    expect(seenMock).toHaveBeenCalledWith(
      'org_1',
      'exec_parent',
      { ids: ['n1'] },
      expect.anything()
    )

    // Subsequent unseen within TTL returns only 'n2' (pruned from cache)
    currentTime += 1_000
    const res2 = await cache.unseen('exec_parent')
    expect(res2.notices).toHaveLength(1)
    expect(res2.notices[0].id).toBe('n2')
    expect(listMock).toHaveBeenCalledTimes(1) // Still cached, no new API list call
  })

  it('fails open when API is unavailable or returns an error', async () => {
    const listMock = vi.fn().mockRejectedValue(new Error('Connection refused'))
    const seenMock = vi.fn().mockRejectedValue(new Error('Connection refused'))

    const fakeApi = {
      organizationId: 'org_1',
      projects: {
        delivery: {
          executions: {
            notices: {
              list: listMock,
              seen: seenMock,
            },
          },
        },
      },
    } as unknown as DelegationApi

    const cache = createDaemonNoticesCache(async () => fakeApi)

    const unseenRes = await cache.unseen('exec_parent')
    expect(unseenRes).toEqual({ notices: [] })

    const seenRes = await cache.seen('exec_parent', ['n1'])
    expect(seenRes).toEqual({ seen: [], count: 0 })
  })

  it('fails open when no delegation API is available', async () => {
    const cache = createDaemonNoticesCache(async () => null)

    const unseenRes = await cache.unseen('exec_parent')
    expect(unseenRes).toEqual({ notices: [] })

    const seenRes = await cache.seen('exec_parent', ['n1'])
    expect(seenRes).toEqual({ seen: [], count: 0 })
  })

  it('hands the parent a report-ready notice, and the block shows it as written', async () => {
    const ready: ExecutionNotice = {
      ...sampleNotice('n_ready'),
      kind: 'child.report-ready',
      summary:
        'claude/sonnet worker (exec_child): report ready at /work/report.md. The process has exited.',
      payload: { path: '/work/report.md', exited: true },
    }
    const fakeApi = {
      organizationId: 'org_1',
      projects: {
        delivery: {
          executions: {
            notices: {
              list: vi.fn().mockResolvedValue({
                data: { object: 'list', data: [ready], has_more: false },
                error: null,
              }),
              seen: vi.fn(),
            },
          },
        },
      },
    } as unknown as DelegationApi
    const cache = createDaemonNoticesCache(async () => fakeApi)
    const { notices } = await cache.unseen('exec_parent')
    expect(notices.map((notice) => notice.kind)).toEqual(['child.report-ready'])
    expect(formatNoticeBlock(notices, 100_000)).toBe(
      '876 notices:\n- 00:01 UTC claude/sonnet worker (exec_child): report ready at /work/report.md. The process has exited.'
    )
  })
})

describe('formatEndNotice', () => {
  const sample = {
    classification: { endClass: 'ok' } as Parameters<typeof formatEndNotice>[0]['classification'],
    account: 'worker',
    bucket: 'test',
    run: 'run_1',
    machine: 'machine',
    cwd: '/workspace',
    executionId: 'exec_child',
    changedFiles: 3,
    sharedTree: false,
    reportWritten: false,
    outputTail: '',
  }

  it('identifies the execution without changing the parseable first line', () => {
    const notice = formatEndNotice(sample)
    expect(notice.split('\n')[0]).toBe('876-ended: ok account=worker bucket=test run=run_1 machine=machine')
    expect(notice).toContain('execution: exec_child')
    expect(notice).toContain('3 files changed')
  })

  it('does not attribute a shared-worktree delta or invent a missing count', () => {
    const shared = formatEndNotice({ ...sample, sharedTree: true })
    expect(shared).toContain('change count unavailable in shared worktree')
    expect(shared).not.toContain('3 files changed')
    expect(formatEndNotice({ ...sample, changedFiles: null })).not.toContain('0 files changed')
  })
})

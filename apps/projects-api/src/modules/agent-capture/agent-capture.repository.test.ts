import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    agentTranscriptSegment: {
      findFirst: mocks.findFirst,
      update: mocks.update,
      create: mocks.create,
    },
  },
}))

const { upsertTranscriptSegment } = await import(
  './agent-capture.repository.js'
)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('upsertTranscriptSegment', () => {
  it('keeps the full time span as later transcript chunks are associated', async () => {
    mocks.findFirst.mockResolvedValue({
      id: 'segment_1',
      executionId: 'execution_1',
      startedAt: 100n,
      endedAt: 150n,
    })
    mocks.update.mockResolvedValue({ id: 'segment_1' })

    await upsertTranscriptSegment({
      id: 'segment_2',
      tenantId: 'tenant_1',
      transcriptId: 'transcript_1',
      runId: 'run_1',
      executionId: 'execution_1',
      startedAt: 140n,
      endedAt: 200n,
      timestamp: 210n,
    })

    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant_1',
        transcriptId: 'transcript_1',
        runId: 'run_1',
        executionId: 'execution_1',
      },
      select: {
        id: true,
        executionId: true,
        startedAt: true,
        endedAt: true,
      },
    })
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'segment_1', tenantId: 'tenant_1' },
      data: {
        executionId: 'execution_1',
        startedAt: 100n,
        endedAt: 200n,
        updatedAt: 210n,
      },
    })
  })

  it('attaches a late execution mapping to the existing session segment', async () => {
    mocks.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'segment_1',
        executionId: null,
        startedAt: 100n,
        endedAt: null,
      })
    mocks.update.mockResolvedValue({ id: 'segment_1' })

    await upsertTranscriptSegment({
      id: 'segment_2',
      tenantId: 'tenant_1',
      transcriptId: 'transcript_1',
      runId: 'run_1',
      executionId: 'execution_1',
      startedAt: null,
      endedAt: 200n,
      timestamp: 210n,
    })

    expect(mocks.findFirst).toHaveBeenNthCalledWith(2, {
      where: {
        tenantId: 'tenant_1',
        transcriptId: 'transcript_1',
        runId: 'run_1',
        executionId: null,
      },
      select: {
        id: true,
        executionId: true,
        startedAt: true,
        endedAt: true,
      },
    })
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'segment_1', tenantId: 'tenant_1' },
      data: {
        executionId: 'execution_1',
        startedAt: 100n,
        endedAt: 200n,
        updatedAt: 210n,
      },
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })
})

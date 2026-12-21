import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createReadUrl: vi.fn(),
  deleteFile: vi.fn(),
  createUpload: vi.fn(),
  completeUpload: vi.fn(),
  findRun: vi.fn(),
  findSession: vi.fn(),
  findExecution: vi.fn(),
  findExecutionBySourceRef: vi.fn(),
  findTranscript: vi.fn(),
  findTranscriptById: vi.fn(),
  findTraceById: vi.fn(),
  createTranscript: vi.fn(),
  updateTranscript: vi.fn(),
  updateTrace: vi.fn(),
  upsertTranscriptSegment: vi.fn(),
  findTranscriptInRun: vi.fn(),
  findTraceInRun: vi.fn(),
  listRetentionTenants: vi.fn(),
  listArtifactRetentionPolicies: vi.fn(),
  listExpiredTranscripts: vi.fn(),
  listExpiredTraces: vi.fn(),
  expireTranscript: vi.fn(),
  expireTrace: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  getError: vi.fn((code: string, options?: { description?: string }) => ({
    code,
    message: options?.description ?? code,
  })),
}))

vi.mock('../../platform/service-credential.js', () => ({
  serviceCredential: () => ({}),
}))
vi.mock('../delivery/delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../delivery/delivery.event-write.js', () => ({
  emitDeliveryEvent: vi.fn(),
}))
vi.mock('../../http/errors.js', () => ({ getError: mocks.getError }))
vi.mock('./agent-capture.repository.js', () => ({
  findRun: mocks.findRun,
  findSession: mocks.findSession,
  findExecution: mocks.findExecution,
  findExecutionBySourceRef: mocks.findExecutionBySourceRef,
  findTranscript: mocks.findTranscript,
  findTranscriptById: mocks.findTranscriptById,
  findTraceById: mocks.findTraceById,
  createTranscript: mocks.createTranscript,
  updateTranscript: mocks.updateTranscript,
  updateTrace: mocks.updateTrace,
  upsertTranscriptSegment: mocks.upsertTranscriptSegment,
  findTranscriptInRun: mocks.findTranscriptInRun,
  findTraceInRun: mocks.findTraceInRun,
  listRetentionTenants: mocks.listRetentionTenants,
  listArtifactRetentionPolicies: mocks.listArtifactRetentionPolicies,
  listExpiredTranscripts: mocks.listExpiredTranscripts,
  listExpiredTraces: mocks.listExpiredTraces,
  expireTranscript: mocks.expireTranscript,
  expireTrace: mocks.expireTrace,
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: vi.fn(),
}))
vi.mock('../delivery/delivery.policy-repository.js', () => ({
  ensurePolicy: vi.fn(),
}))

const { expireAgentArtifacts, failCapture, initializeCapture } =
  await import('./agent-capture.service.js')
const { createHumanArtifactReadUrl } =
  await import('./agent-capture.archive-service.js')
const { resolveProject } = await import('../projects/index.js')
const { setProvidersForTest } = await import('../../providers/index.js')
const { ensurePolicy } =
  await import('../delivery/delivery.policy-repository.js')

beforeEach(() => {
  setProvidersForTest({
    storage: {
      createClient: () => ({
        files: {
          createReadUrl: mocks.createReadUrl,
          delete: mocks.deleteFile,
        },
        uploads: {
          create: mocks.createUpload,
          complete: mocks.completeUpload,
        },
      }),
    } as never,
  })
  vi.clearAllMocks()
  mocks.createUpload.mockResolvedValue({
    data: {
      id: 'upl_1',
      file_id: 'file_1',
      upload_url: 'https://storage.example.test/upload',
      method: 'PUT',
      headers: {},
    },
    error: null,
  })
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant_1' },
    error: null,
  })
  mocks.findRun.mockResolvedValue({ id: 'imprun_1' })
  mocks.findSession.mockResolvedValue({
    id: 'har_1',
    projectId: 'proj_1',
    userId: 'user_1',
    harnessKey: 'codex-cli',
    harnessVersion: null,
  })
  mocks.findExecution.mockResolvedValue(null)
  mocks.findExecutionBySourceRef.mockResolvedValue(null)
  mocks.findTranscript.mockResolvedValue(null)
  mocks.findTranscriptById.mockResolvedValue({
    id: 'transcript_1',
    captureStatus: 'uploading',
  })
  mocks.findTraceById.mockResolvedValue(null)
  mocks.updateTranscript.mockResolvedValue({ id: 'transcript_1' })
  mocks.updateTrace.mockResolvedValue({ id: 'trace_1' })
  mocks.createTranscript.mockImplementation(async (data) => data)
  mocks.upsertTranscriptSegment.mockImplementation(async (data) => data)
  vi.mocked(resolveProject).mockResolvedValue({ id: 'proj_1' } as never)
  vi.mocked(ensurePolicy).mockResolvedValue({
    transcriptCapture: 'metadata-only',
    traceCapture: 'off',
    captureMainAgent: true,
    captureSubagents: true,
    captureToolPayloads: false,
  } as never)
  mocks.findTranscriptInRun.mockResolvedValue({
    fileId: 'file_private_1',
    captureStatus: 'captured',
    redactionStatus: 'redacted',
  })
  mocks.createReadUrl.mockResolvedValue({
    data: {
      url: 'https://storage.example.test/signed',
      expires_at: 1_800_000_060,
    },
    error: null,
  })
  mocks.listRetentionTenants.mockResolvedValue([
    { id: 'tenant_1', organizationId: 'org_1' },
  ])
  mocks.listArtifactRetentionPolicies.mockResolvedValue([
    {
      projectId: 'proj_1',
      transcriptRetentionDays: 90,
      traceRetentionDays: 90,
    },
  ])
  mocks.listExpiredTranscripts.mockResolvedValue([
    { id: 'transcript_1', fileId: 'file_transcript_1' },
  ])
  mocks.listExpiredTraces.mockResolvedValue([
    { id: 'trace_1', fileId: 'file_trace_1' },
  ])
  mocks.deleteFile.mockResolvedValue({
    data: { id: 'file_deleted', deleted: true },
    error: null,
  })
  mocks.expireTranscript.mockResolvedValue({ id: 'transcript_1' })
  mocks.expireTrace.mockResolvedValue({ id: 'trace_1' })
})

describe('failCapture', () => {
  it('records a safe failure code for an unfinished artifact', async () => {
    const result = await failCapture('org_1', 'transcript_1', {
      failureCode: 'storage-upload-failed',
    })

    expect(result).toEqual({
      data: { captureId: 'transcript_1', status: 'failed' },
      error: null,
    })
    expect(mocks.updateTranscript).toHaveBeenCalledWith(
      'tenant_1',
      'transcript_1',
      expect.objectContaining({
        captureStatus: 'failed',
        failureCode: 'storage-upload-failed',
      })
    )
  })

  it('does not overwrite a capture that already finished', async () => {
    mocks.findTranscriptById.mockResolvedValue({
      id: 'transcript_1',
      captureStatus: 'captured',
    })

    const result = await failCapture('org_1', 'transcript_1', {
      failureCode: 'capture-failed',
    })

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.updateTranscript).not.toHaveBeenCalled()
  })
})

describe('createHumanArtifactReadUrl', () => {
  it('requires a captured redacted artifact linked to the requested Run', async () => {
    mocks.findTranscriptInRun.mockResolvedValue({
      fileId: 'file_private_1',
      captureStatus: 'captured',
      redactionStatus: 'pending',
    })

    const result = await createHumanArtifactReadUrl('org_1', {
      runId: 'imprun_1',
      artifactId: 'transcript_1',
      kind: 'transcript',
      actorUserId: 'user_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.message).toContain('unavailable')
    expect(mocks.createReadUrl).not.toHaveBeenCalled()
  })

  it('returns only a short-lived URL and asserts the human actor to Storage', async () => {
    const result = await createHumanArtifactReadUrl('org_1', {
      runId: 'imprun_1',
      artifactId: 'transcript_1',
      kind: 'transcript',
      actorUserId: 'user_1',
    })

    expect(mocks.findTranscriptInRun).toHaveBeenCalledWith(
      'tenant_1',
      'imprun_1',
      'transcript_1'
    )
    expect(mocks.createReadUrl).toHaveBeenCalledWith(
      'file_private_1',
      { sourceAppId: '876-projects', actorUserId: 'user_1' },
      { expires_in: 60 }
    )
    expect(result.data).toEqual({
      object: 'projects.agent-artifact-read-url',
      url: 'https://storage.example.test/signed',
      expiresAt: 1_800_000_060,
    })
    expect(result.data).not.toHaveProperty('fileId')
  })

  it('selects the trace artifact table for trace downloads', async () => {
    mocks.findTraceInRun.mockResolvedValue({
      fileId: 'file_trace_1',
      captureStatus: 'incomplete',
      redactionStatus: 'redacted',
    })

    const result = await createHumanArtifactReadUrl('org_1', {
      runId: 'imprun_1',
      artifactId: 'trace_1',
      kind: 'trace',
      actorUserId: 'user_1',
    })

    expect(mocks.findTraceInRun).toHaveBeenCalledWith(
      'tenant_1',
      'imprun_1',
      'trace_1'
    )
    expect(result.error).toBeNull()
  })
})

describe('expireAgentArtifacts', () => {
  it('deletes retained bytes and expires metadata using each Project policy', async () => {
    const result = await expireAgentArtifacts()

    expect(result).toEqual({
      projectsScanned: 1,
      artifactsExpired: 2,
      failures: 0,
      morePending: false,
    })
    expect(mocks.listExpiredTranscripts).toHaveBeenCalledWith(
      'tenant_1',
      'proj_1',
      expect.anything(),
      500
    )
    expect(mocks.deleteFile).toHaveBeenCalledWith('file_transcript_1', {
      sourceAppId: '876-projects',
      actorOrgId: 'org_1',
    })
    expect(mocks.expireTranscript).toHaveBeenCalledWith(
      'tenant_1',
      'transcript_1',
      expect.anything()
    )
    expect(mocks.expireTrace).toHaveBeenCalledWith(
      'tenant_1',
      'trace_1',
      expect.anything()
    )
  })

  it('retains metadata and reports failures when Storage cannot delete an artifact', async () => {
    mocks.deleteFile.mockResolvedValueOnce({
      data: null,
      error: { code: 'storage/unavailable' },
    })

    const result = await expireAgentArtifacts()

    expect(result).toEqual({
      projectsScanned: 1,
      artifactsExpired: 1,
      failures: 1,
      morePending: false,
    })
    expect(mocks.expireTranscript).not.toHaveBeenCalled()
    expect(mocks.expireTrace).toHaveBeenCalledOnce()
  })

  it('keeps artifacts indefinitely when retention is null', async () => {
    mocks.listArtifactRetentionPolicies.mockResolvedValueOnce([
      {
        projectId: 'proj_1',
        transcriptRetentionDays: null,
        traceRetentionDays: null,
      },
    ])

    const result = await expireAgentArtifacts()

    expect(result.artifactsExpired).toBe(0)
    expect(mocks.listExpiredTranscripts).not.toHaveBeenCalled()
    expect(mocks.listExpiredTraces).not.toHaveBeenCalled()
    expect(mocks.deleteFile).not.toHaveBeenCalled()
  })
})

describe('session transcript Run segments', () => {
  it('stores one session artifact and associates it with the active Run', async () => {
    const result = await initializeCapture('org_1', {
      kind: 'transcript',
      harnessSessionId: 'har_1',
      runId: 'imprun_1',
      scope: 'session',
      idempotencyKey: 'session:chunk:0',
      chunkIndex: 0,
      format: 'jsonl',
      mimeType: 'application/x-ndjson',
      byteSize: 256,
      contentSha256: null,
      startedAt: 1_800_000_000,
      endedAt: 1_800_000_010,
    })

    expect(result.data?.status).toBe('metadata-only')
    expect(mocks.createTranscript).toHaveBeenCalledWith(
      expect.objectContaining({
        harnessSessionId: 'har_1',
        runId: null,
        scope: 'session',
      })
    )
    expect(mocks.upsertTranscriptSegment).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        transcriptId: expect.any(String),
        runId: 'imprun_1',
        executionId: null,
        startedAt: 1_800_000_000n,
        endedAt: 1_800_000_010n,
      })
    )
  })

  it('rejects transcript upload with projects/capability-unavailable when transcriptUpload is false', async () => {
    vi.mocked(ensurePolicy).mockResolvedValue({
      transcriptCapture: 'redacted',
      traceCapture: 'off',
      captureMainAgent: true,
      captureSubagents: true,
      captureToolPayloads: false,
    } as never)

    const result = await initializeCapture('org_1', {
      kind: 'transcript',
      harnessSessionId: 'har_1',
      runId: 'imprun_1',
      scope: 'execution',
      idempotencyKey: 'chunk:0',
      chunkIndex: 0,
      format: 'jsonl',
      mimeType: 'application/x-ndjson',
      byteSize: 1024,
      contentSha256: 'abc123sha',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/capability-unavailable')
    expect(mocks.createUpload).not.toHaveBeenCalled()
  })

  it('allows transcript upload when a fake hosted provider enables transcriptUpload', async () => {
    setProvidersForTest({
      storage: {
        createClient: () => ({
          files: {
            createReadUrl: mocks.createReadUrl,
            delete: mocks.deleteFile,
          },
          uploads: {
            create: mocks.createUpload,
            complete: mocks.completeUpload,
          },
        }),
      } as never,
      runtimeFeatures: {
        async getCapabilities() {
          return {
            transcriptUpload: true,
            remoteContinue: true,
            cloudRunners: true,
            modelGuidance: false,
            traceRetentionDays: 30,
          }
        },
      },
    })

    vi.mocked(ensurePolicy).mockResolvedValue({
      transcriptCapture: 'redacted',
      traceCapture: 'off',
      captureMainAgent: true,
      captureSubagents: true,
      captureToolPayloads: false,
    } as never)

    const result = await initializeCapture('org_1', {
      kind: 'transcript',
      harnessSessionId: 'har_1',
      runId: 'imprun_1',
      scope: 'execution',
      idempotencyKey: 'chunk:0',
      chunkIndex: 0,
      format: 'jsonl',
      mimeType: 'application/x-ndjson',
      byteSize: 1024,
      contentSha256: 'abc123sha',
    })

    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('uploading')
    expect(mocks.createUpload).toHaveBeenCalled()
  })
})

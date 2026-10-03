import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getError } from '../../../http/errors.js'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  retrieveIssue: vi.fn(),
  retrieveRun: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRepository: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  retrieve: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.retrieveIssue }))
vi.mock('../../delivery/index.js', () => ({
  retrieveRun: mocks.retrieveRun,
  retrieveExecution: mocks.retrieveExecution,
  retrieveRepository: mocks.retrieveRepository,
}))
vi.mock('../development-links.repository.js', () => ({
  upsert: mocks.upsert,
  update: mocks.update,
  retrieve: mocks.retrieve,
}))
const service = await import('../development-links.service.js')
const link = {
  id: 'devl_1',
  tenantId: 'tenant_1',
  workItemId: 'iss_1',
  kind: 'commit',
  url: 'https://github.com/org/repo/commit/abc',
  label: null,
  externalId: 'abc',
  state: null,
  implementationRunId: 'imprun_1',
  agentExecutionId: 'agex_1',
  repositoryId: 'repo_1',
  metadata: null,
  createdAt: 1700000000n,
  updatedAt: 1700000000n,
}
const body = {
  kind: 'commit' as const,
  url: link.url,
  implementationRunId: 'imprun_1',
  agentExecutionId: 'agex_1',
  repositoryId: 'repo_1',
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.retrieveIssue.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
  mocks.retrieveRun.mockResolvedValue({
    data: { id: 'imprun_1', issueId: 'iss_1' },
    error: null,
  })
  mocks.retrieveExecution.mockResolvedValue({
    data: { id: 'agex_1', runId: 'imprun_1' },
    error: null,
  })
  mocks.retrieveRepository.mockResolvedValue({
    data: { id: 'repo_1' },
    error: null,
  })
  mocks.retrieve.mockResolvedValue(link)
  mocks.upsert.mockResolvedValue(link)
  mocks.update.mockResolvedValue(link)
})
describe('development link attribution', () => {
  it('persists execution attribution after scoped relationship validation', async () => {
    const result = await service.create('org_1', 'PROJ-1', body)
    expect(result.data).toMatchObject({
      object: 'development-link',
      agentExecutionId: 'agex_1',
      createdAt: 1700000000,
    })
    expect(mocks.retrieveExecution).toHaveBeenCalledWith('org_1', 'agex_1')
    expect(mocks.retrieveRepository).toHaveBeenCalledWith('org_1', 'repo_1')
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        agentExecutionId: 'agex_1',
      })
    )
  })
  it('retains legacy links without execution/run/repository attribution', async () => {
    await service.create('org_1', 'PROJ-1', { kind: 'branch', url: link.url })
    expect(mocks.retrieveExecution).not.toHaveBeenCalled()
    expect(mocks.retrieveRun).not.toHaveBeenCalled()
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        agentExecutionId: null,
        implementationRunId: null,
      })
    )
  })
  it('rejects execution from another tenant without writing', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: null,
      error: getError('projects/agent-execution-not-found'),
    })
    expect((await service.create('org_1', 'PROJ-1', body)).error?.code).toBe(
      'projects/agent-execution-not-found'
    )
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
  it('rejects execution from a different supplied run', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: { runId: 'imprun_2' },
      error: null,
    })
    expect((await service.create('org_1', 'PROJ-1', body)).error?.code).toBe(
      'projects/development-link-execution-mismatch'
    )
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
  it('rejects execution on another issue even when no run is supplied', async () => {
    mocks.retrieveRun.mockResolvedValue({
      data: { issueId: 'iss_2' },
      error: null,
    })
    expect(
      (
        await service.create('org_1', 'PROJ-1', {
          ...body,
          implementationRunId: null,
        })
      ).error?.code
    ).toBe('projects/development-link-execution-mismatch')
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
  it('rejects run linked to another issue without execution attribution', async () => {
    mocks.retrieveRun.mockResolvedValue({
      data: { issueId: 'iss_2' },
      error: null,
    })
    expect(
      (
        await service.create('org_1', 'PROJ-1', {
          ...body,
          agentExecutionId: null,
        })
      ).error?.code
    ).toBe('projects/development-link-run-mismatch')
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
  it('rejects a repository unavailable in the caller tenant', async () => {
    mocks.retrieveRepository.mockResolvedValue({
      data: null,
      error: getError('projects/repository-not-found'),
    })
    expect((await service.create('org_1', 'PROJ-1', body)).error?.code).toBe(
      'projects/repository-not-found'
    )
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
  it('validates retained execution when only run changes', async () => {
    expect(
      (
        await service.update('org_1', 'devl_1', {
          implementationRunId: 'imprun_2',
        })
      ).error?.code
    ).toBe('projects/development-link-execution-mismatch')
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('permits explicitly clearing execution attribution', async () => {
    const result = await service.update('org_1', 'devl_1', {
      agentExecutionId: null,
    })
    expect(result.error).toBeNull()
    expect(mocks.retrieveExecution).not.toHaveBeenCalled()
    expect(mocks.update).toHaveBeenCalledWith(
      'tenant_1',
      'devl_1',
      expect.objectContaining({ agentExecutionId: null })
    )
  })
  it('does not erase retained attribution on label-only updates', async () => {
    await service.update('org_1', 'devl_1', { label: 'Resulting commit' })
    expect(mocks.retrieveExecution).toHaveBeenCalledWith('org_1', 'agex_1')
    expect(mocks.update.mock.calls[0][2]).not.toHaveProperty('agentExecutionId')
  })
  it('rejects unknown link before reading other relationships', async () => {
    mocks.retrieve.mockResolvedValue(null)
    expect(
      (await service.update('org_1', 'devl_other', { label: 'X' })).error?.code
    ).toBe('projects/development-link-not-found')
    expect(mocks.retrieveExecution).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('propagates infrastructure/domain errors rather than recasting them as missing execution', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: null,
      error: getError('projects/internal-error'),
    })
    expect((await service.create('org_1', 'PROJ-1', body)).error?.code).toBe(
      'projects/internal-error'
    )
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getError } from '../../../http/errors.js'

const mocks = vi.hoisted(() => ({
  clearSuppression: vi.fn(),
  suppress: vi.fn(),
  hardDelete: vi.fn(),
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
  clearSuppression: mocks.clearSuppression,
  suppress: mocks.suppress,
  hardDelete: mocks.hardDelete,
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
  runId: 'imprun_1',
  executionId: 'agex_1',
  repositoryId: 'repo_1',
  metadata: null,
  createdAt: 1700000000n,
  updatedAt: 1700000000n,
}
const body = {
  kind: 'commit' as const,
  url: link.url,
  runId: 'imprun_1',
  executionId: 'agex_1',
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
      executionId: 'agex_1',
      createdAt: 1700000000,
    })
    expect(mocks.retrieveExecution).toHaveBeenCalledWith('org_1', 'agex_1')
    expect(mocks.retrieveRepository).toHaveBeenCalledWith('org_1', 'repo_1')
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        executionId: 'agex_1',
      })
    )
  })
  it('retains legacy links without execution/run/repository attribution', async () => {
    await service.create('org_1', 'PROJ-1', { kind: 'branch', url: link.url })
    expect(mocks.retrieveExecution).not.toHaveBeenCalled()
    expect(mocks.retrieveRun).not.toHaveBeenCalled()
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: null,
        runId: null,
      })
    )
  })
  it('rejects execution from another tenant without writing', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      data: null,
      error: getError('projects/execution-not-found'),
    })
    expect((await service.create('org_1', 'PROJ-1', body)).error?.code).toBe(
      'projects/execution-not-found'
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
          runId: null,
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
          executionId: null,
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
          runId: 'imprun_2',
        })
      ).error?.code
    ).toBe('projects/development-link-execution-mismatch')
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('permits explicitly clearing execution attribution', async () => {
    const result = await service.update('org_1', 'devl_1', {
      executionId: null,
    })
    expect(result.error).toBeNull()
    expect(mocks.retrieveExecution).not.toHaveBeenCalled()
    expect(mocks.update).toHaveBeenCalledWith(
      'tenant_1',
      'devl_1',
      expect.objectContaining({ executionId: null })
    )
  })
  it('does not erase retained attribution on label-only updates', async () => {
    await service.update('org_1', 'devl_1', { label: 'Resulting commit' })
    expect(mocks.retrieveExecution).toHaveBeenCalledWith('org_1', 'agex_1')
    expect(mocks.update.mock.calls[0][2]).not.toHaveProperty('executionId')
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

describe('unlink tombstones and manual relink', () => {
  const existing = {
    id: 'devl_1', workItemId: 'iss_1', kind: 'pull-request', externalId: '8',
    url: 'https://github.com/876/repo/pull/8',
  }
  it('leaves a tombstone when a GitHub link is removed', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
    mocks.retrieve.mockResolvedValue(existing)
    await service.remove('org_1', 'devl_1', 'usr_1')
    expect(mocks.hardDelete).toHaveBeenCalled()
    expect(mocks.suppress).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 'tenant_1', workItemId: 'iss_1', kind: 'pull-request', externalId: '8', createdBy: 'usr_1',
    }))
  })
  it('does not tombstone a non-GitHub link', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
    mocks.retrieve.mockResolvedValue({ ...existing, url: 'https://ci.example.com/run/8' })
    await service.remove('org_1', 'devl_1')
    expect(mocks.suppress).not.toHaveBeenCalled()
  })
  it('clears the tombstone on a manual relink using the provider id', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 'tenant_1' })
    mocks.retrieveIssue.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
    mocks.upsert.mockResolvedValue({ id: 'devl_1', createdAt: 1n, updatedAt: 1n, metadata: null })
    await service.create('org_1', 'PROJ-1', { kind: 'pull-request', url: 'https://github.com/876/repo/pull/8' } as never)
    expect(mocks.clearSuppression).toHaveBeenCalledWith('tenant_1', 'iss_1', 'pull-request', '8')
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ externalId: '8', referenceSource: 'manual', tier: 'relation' }))
  })
})

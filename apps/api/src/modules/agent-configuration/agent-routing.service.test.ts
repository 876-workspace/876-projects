import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  update: vi.fn(),
  bindings: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    tenant: { findUnique: mocks.tenant, updateMany: mocks.update },
    aiHarnessModel: { findMany: mocks.bindings },
  },
}))
const { readRouting, updateRouting } =
  await import('./agent-routing.service.js')

describe('organization agent routing', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.tenant.mockResolvedValue({
      agentRoutingPolicy: {
        harnessOrder: ['codex'],
        modelsByHarness: { codex: 'preferred-model' },
      },
    })
    mocks.bindings.mockResolvedValue([
      {
        harnessKey: 'codex-cli',
        modelKey: 'preferred-model',
        rawModelIdentifier: 'native-model',
      },
    ])
    mocks.update.mockResolvedValue({ count: 1 })
  })
  it('resolves configured models only through active catalog bindings', async () => {
    const result = await readRouting('org')
    expect(result.data).toEqual({
      policy: {
        harnessOrder: ['codex'],
        modelsByHarness: { codex: 'preferred-model' },
        profilesByRole: {},
      },
      resolvedModels: { codex: 'native-model' },
    })
    expect(mocks.bindings).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'active' }),
      })
    )
    expect(mocks.bindings.mock.calls[0]?.[0].where).toMatchObject({
      model: {
        lifecycle: { notIn: expect.arrayContaining(['retired', 'restricted']) },
      },
    })
    mocks.bindings.mockResolvedValue([])
    expect((await readRouting('org')).data?.resolvedModels).toEqual({})
  })
  it('rejects unknown and duplicate harnesses when saving a policy', async () => {
    expect(
      (
        await updateRouting('org', {
          harnessOrder: ['unknown'],
          modelsByHarness: {},
        })
      ).error?.code
    ).toBe('projects/invalid-request')
    expect(
      (
        await updateRouting('org', {
          harnessOrder: ['codex', 'codex'],
          modelsByHarness: {},
        })
      ).error?.code
    ).toBe('projects/invalid-request')
    expect(mocks.update).not.toHaveBeenCalled()
    expect(
      (
        await updateRouting('org', {
          harnessOrder: ['codex'],
          modelsByHarness: { codex: 'preferred-model' },
          profilesByRole: {
            implementer: ['agy-sonnet', 'agy-argon'],
            researcher: ['agy-flash'],
          },
        })
      ).data
    ).toEqual({
      harnessOrder: ['codex'],
      modelsByHarness: { codex: 'preferred-model' },
      profilesByRole: {
        implementer: ['agy-sonnet', 'agy-argon'],
        researcher: ['agy-flash'],
      },
    })
    expect(
      (
        await updateRouting('org', {
          harnessOrder: ['codex'],
          modelsByHarness: {},
          profilesByRole: {
            implementer: Array.from({ length: 21 }, (_, idx) => `p_${idx}`),
          },
        })
      ).error?.code
    ).toBe('projects/invalid-request')
  })
  it('does not infer a tenant or silently accept malformed stored policy', async () => {
    mocks.tenant
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ agentRoutingPolicy: { harnessOrder: 'bad' } })
    expect((await readRouting('org')).error?.code).toBe(
      'projects/tenant-not-found'
    )
    expect((await readRouting('org')).error?.code).toBe(
      'projects/invalid-request'
    )
  })
})

import { PROJECTS_MODULE_CATALOG } from '@876/projects/settings-catalog'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository, tenantsIndex } = vi.hoisted(() => ({
  repository: { list: vi.fn(), update: vi.fn() },
  tenantsIndex: { resolveTenant: vi.fn() },
}))

vi.mock('./module-state.repository.js', () => repository)
vi.mock('../tenants/tenants.service.js', () => tenantsIndex)

const service = await import('./module-state.service.js')
const entitlements = await import('../../platform/module-entitlements.js')

const TENANT = { id: 'prjten_1', organizationId: 'org_1' }

beforeEach(() => {
  vi.clearAllMocks()
  tenantsIndex.resolveTenant.mockResolvedValue(TENANT)
  repository.list.mockResolvedValue([])
})

describe('module-state service', () => {
  it('lists every canonical module with its default for a fresh tenant', async () => {
    const result = await service.listModuleStates('org_1')
    expect(result.error).toBeNull()
    expect(result.data?.map((row) => row.module)).toEqual(PROJECTS_MODULE_CATALOG.map((module) => module.key))
    expect(
      result.data?.filter((row) => !row.isEnabled).map((row) => row.module).sort()
    ).toEqual([
      'agent-routing',
      'client-portal',
      'delivery-library',
      'fleet',
      'git-diffs',
      'project-finance',
      'usage-dashboards',
    ])
    expect(
      result.data?.every(
        (row) => row.updatedBy === null && row.updatedAt === null
      )
    ).toBe(true)
  })

  it('enables documentation by default while keeping clients, delivery, time and finance optional', async () => {
    const states = await service.listModuleStates('org_1', [
      'projects',
      'issues',
      'documentation',
      'client-portal',
      'delivery',
      'time-tracking',
      'project-finance',
    ])
    expect(states.error).toBeNull()
    expect(
      states.data?.find((row) => row.module === 'documentation')
    ).toMatchObject({
      module: 'documentation',
      isEnabled: true,
      entitled: true,
      effective: true,
      updatedBy: null,
      updatedAt: null,
    })
    for (const [moduleKey, isEnabled] of [
      ['client-portal', false],
      ['delivery', true],
      ['time-tracking', true],
      ['project-finance', false],
    ] as const) {
      const row = states.data?.find((item) => item.module === moduleKey)
      expect(row).toMatchObject({
        module: moduleKey,
        optional: true,
        isEnabled,
      })
    }
  })

  it('entitles a part of a module through its parent', async () => {
    repository.list.mockResolvedValue([{ module: 'fleet', isEnabled: true }])
    const states = await service.listModuleStates('org_1', ['delivery'])
    expect(states.data?.find((row) => row.module === 'fleet')).toMatchObject({
      isEnabled: true,
      entitled: true,
      effective: true,
    })
  })

  it('reports a missing tenant instead of inventing state', async () => {
    tenantsIndex.resolveTenant.mockResolvedValueOnce(null)
    const result = await service.listModuleStates('org_missing')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/tenant-not-found')
  })

  it('intersects commercial entitlement with organization state', async () => {
    repository.list.mockResolvedValue([{ module: 'cycles', isEnabled: false }])
    const result = await service.effectiveModules('org_1', [
      'projects',
      'cycles',
      'delivery',
    ])
    expect(result.error).toBeNull()
    expect(result.data).toEqual(['projects', 'delivery'])
  })

  it('never manufactures entitlement from organization state', async () => {
    repository.list.mockResolvedValue([{ module: 'delivery', isEnabled: true }])
    const result = await service.effectiveModules('org_1', ['cycles'])
    expect(result.error).toBeNull()
    expect(result.data).toEqual(['cycles'])
  })
  it('preserves the historical software disable as a documentation veto', async () => {
    repository.list.mockResolvedValue([
      { module: 'software', isEnabled: false },
    ])
    const states = await service.listModuleStates('org_1')
    expect(
      states.data?.find((row) => row.module === 'documentation')?.isEnabled
    ).toBe(false)
    expect(
      await service.effectiveModules('org_1', ['delivery', 'documentation'])
    ).toEqual({ data: ['delivery'], error: null })
  })

  it('rejects an unknown module without touching the tenant', async () => {
    const result = await service.updateModuleState(
      'org_1',
      'unknown',
      true,
      null
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/unknown-module')
    expect(tenantsIndex.resolveTenant).not.toHaveBeenCalled()
  })

  it('refuses to disable a foundational module', async () => {
    for (const moduleKey of ['projects', 'issues']) {
      const result = await service.updateModuleState(
        'org_1',
        moduleKey,
        false,
        null
      )
      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/module-required')
    }
    expect(repository.update).not.toHaveBeenCalled()
  })

  it('persists a disable with the acting user as auditor', async () => {
    repository.update.mockResolvedValue({
      updatedBy: 'usr_1',
      updatedAt: 1700000000n,
    })
    const result = await service.updateModuleState(
      'org_1',
      'cycles',
      false,
      'usr_1'
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'project-module-state',
      module: 'cycles',
      isEnabled: false,
      optional: true,
      updatedBy: 'usr_1',
    })
    expect(repository.update).toHaveBeenCalledWith(
      'prjten_1',
      'cycles',
      false,
      'usr_1',
      true
    )
  })

  it('reports unentitled modules as ineffective even when org-enabled', async () => {
    const states = await service.listModuleStates('org_1', ['projects'])
    const reports = states.data?.find((row) => row.module === 'reports')
    expect(reports).toMatchObject({
      isEnabled: true,
      entitled: false,
      effective: false,
    })
    expect(states.data?.find((row) => row.module === 'projects')).toMatchObject(
      { isEnabled: true, entitled: true, effective: true }
    )
  })

  it('reports entitled-but-disabled modules as ineffective', async () => {
    repository.list.mockResolvedValue([{ module: 'cycles', isEnabled: false }])
    const states = await service.listModuleStates('org_1', [
      'projects',
      'cycles',
    ])
    expect(states.data?.find((row) => row.module === 'cycles')).toMatchObject({
      isEnabled: false,
      entitled: true,
      effective: false,
    })
  })

  it('fails closed when commercial entitlement cannot be resolved', async () => {
    vi.mocked(entitlements.resolveModuleEntitlements).mockResolvedValueOnce(
      null
    )
    const states = await service.listModuleStates('org_1')
    expect(states.data).toBeNull()
    expect(states.error?.code).toBe('projects/identity-unavailable')
  })

  it('cannot manufacture entitlement by toggling organization state', async () => {
    repository.update.mockResolvedValue({
      updatedBy: 'usr_1',
      updatedAt: 1700000000n,
    })
    const updated = await service.updateModuleState(
      'org_1',
      'delivery',
      true,
      'usr_1'
    )
    repository.list.mockResolvedValue([{ module: 'delivery', isEnabled: true }])
    const states = await service.listModuleStates('org_1', ['projects'])
    expect(updated.error).toBeNull()
    expect(states.data?.find((row) => row.module === 'delivery')).toMatchObject(
      { isEnabled: true, entitled: false, effective: false }
    )
  })
})

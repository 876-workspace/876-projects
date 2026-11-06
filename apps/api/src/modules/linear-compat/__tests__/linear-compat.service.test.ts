import { beforeEach, describe, expect, it, vi } from 'vitest'

const { teams, issues } = vi.hoisted(() => ({
  teams: { listIntegrationVisibleTeams: vi.fn() },
  issues: { list: vi.fn(), retrieve: vi.fn(), create: vi.fn(), update: vi.fn() },
}))

vi.mock('../../teams/index.js', () => teams)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../comments/index.js', () => ({ list: vi.fn() }))
vi.mock('../../labels/index.js', () => ({ list: vi.fn() }))
vi.mock('../../projects/index.js', () => ({ list: vi.fn(), retrieve: vi.fn() }))
vi.mock('../../work-structure/index.js', () => ({
  cycles: { listCycles: vi.fn() },
  listEffectiveWorkflowStates: vi.fn(),
  serializeWorkflowState: vi.fn(),
}))

const { executeLinearCompat } = await import('../linear-compat.service.js')

const identity = {
  organizationId: 'org_1',
  tenantId: 'ten_1',
  clientId: 'intc_1',
  clientName: 'Linear client',
  scopes: ['projects:read'],
}

describe('linear-compat service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('answers viewer from the credential only', async () => {
    const result = await executeLinearCompat(
      { query: '{ viewer { id } }', variables: undefined, operationName: undefined },
      identity
    )
    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({ viewer: { id: 'intc_1' } })
  })

  it('rejects unknown fields as UNSUPPORTED', async () => {
    const result = await executeLinearCompat(
      { query: '{ viewer { notAField } }', variables: undefined, operationName: undefined },
      identity
    )
    expect(result.errors?.[0]?.extensions.code).toBe('UNSUPPORTED')
    expect(result.data).toBeUndefined()
  })

  it('rejects unknown arguments as UNSUPPORTED', async () => {
    const result = await executeLinearCompat(
      { query: '{ teams(bogus: 1) { nodes { id } } }', variables: undefined, operationName: undefined },
      identity
    )
    expect(result.errors?.[0]?.extensions.code).toBe('UNSUPPORTED')
  })

  it('rejects users as UNSUPPORTED, not an empty list', async () => {
    const result = await executeLinearCompat(
      { query: '{ users { nodes { id } } }', variables: undefined, operationName: undefined },
      identity
    )
    expect(result.errors?.[0]?.extensions.code).toBe('UNSUPPORTED')
  })

  it('lists teams from the integration-visible service', async () => {
    teams.listIntegrationVisibleTeams.mockResolvedValue([])
    const result = await executeLinearCompat(
      { query: '{ teams { nodes { id } } }', variables: undefined, operationName: undefined },
      identity
    )
    expect(result.errors).toBeUndefined()
    expect(teams.listIntegrationVisibleTeams).toHaveBeenCalledWith('ten_1')
  })

  it('refuses a credential lacking the read scope', async () => {
    const result = await executeLinearCompat(
      { query: '{ viewer { id } }', variables: undefined, operationName: undefined },
      { ...identity, scopes: [] }
    )
    expect(result.errors?.[0]?.extensions.code).toBe('FORBIDDEN')
  })

  it('enforces the depth limit', async () => {
    const deep = '{ issues { nodes { team { issues { nodes { team { issues { nodes { team { id } } } } } } } } } }'
    const result = await executeLinearCompat({ query: deep, variables: undefined, operationName: undefined }, identity)
    expect(result.errors).toBeDefined()
  })
})

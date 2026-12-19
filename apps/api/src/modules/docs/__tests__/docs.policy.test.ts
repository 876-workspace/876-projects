import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  repository: { findPolicyRows: vi.fn(), upsertPolicyRow: vi.fn() },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.policy.repository.js', () => mocks.repository)

const policy = await import('../docs.policy.js')

const floor = (
  enforcement: 'advisory' | 'required' | 'strict',
  allowDisabled = false,
  scope: 'contracts' | 'all' = 'contracts'
) => ({ enforcement, scope, allowDisabled })

function row(projectId: string | null, values: Record<string, unknown>) {
  return {
    id: `dpol_${projectId ?? 'org'}`,
    tenantId: 'ten_1',
    projectId,
    enforcement: null,
    scope: null,
    profile: null,
    depth: null,
    discovery: null,
    agentRights: null,
    publishing: null,
    defaultVisibility: null,
    floor: null,
    updatedAt: 5n,
    ...values,
  }
}

describe('computeEffectivePolicy', () => {
  it('uses the built-in default for an organization with no policy', () => {
    const effective = policy.computeEffectivePolicy({
      projectId: 'prj_1',
      organization: {},
      project: {},
      floor: policy.BUILT_IN_DOCS_FLOOR,
    })
    expect(effective).toMatchObject({
      enforcement: 'required',
      scope: 'contracts',
      profile: 'stripe',
      depth: 'standard',
      publishing: { requireReview: false },
      agentRights: { draft: true, publish: false },
      defaultVisibility: 'internal',
      gate: 'contracts',
    })
    expect(new Set(Object.values(effective.sources))).toEqual(
      new Set(['built-in'])
    )
  })

  it.each([
    {
      name: 'organization only',
      organization: { enforcement: 'strict', scope: 'all' },
      project: {},
      floor: floor('advisory'),
      expected: { enforcement: 'strict', scope: 'all', gate: 'all' },
      sources: { enforcement: 'organization', scope: 'organization' },
    },
    {
      name: 'project tightening',
      organization: { enforcement: 'advisory' },
      project: { enforcement: 'strict', scope: 'all' },
      floor: floor('advisory'),
      expected: { enforcement: 'strict', scope: 'all', gate: 'all' },
      sources: { enforcement: 'project', scope: 'project' },
    },
    {
      name: 'project below a later floor resolves to the floor',
      organization: {},
      project: { enforcement: 'advisory' },
      floor: floor('required'),
      expected: { enforcement: 'required', gate: 'contracts' },
      sources: { enforcement: 'organization' },
    },
    {
      name: 'disabled allowed by the floor',
      organization: {},
      project: { enforcement: 'disabled' },
      floor: floor('advisory', true),
      expected: { enforcement: 'disabled', gate: 'off' },
      sources: { enforcement: 'project' },
    },
    {
      name: 'disabled refused by the floor',
      organization: {},
      project: { enforcement: 'disabled' },
      floor: floor('advisory', false),
      expected: { enforcement: 'advisory', gate: 'off' },
      sources: { enforcement: 'organization' },
    },
    {
      name: 'advisory never blocks but keeps its scope',
      organization: { enforcement: 'advisory', scope: 'all' },
      project: {},
      floor: floor('advisory'),
      expected: { enforcement: 'advisory', scope: 'all', gate: 'off' },
      sources: { enforcement: 'organization' },
    },
  ] as const)(
    '$name',
    ({ organization, project, floor, expected, sources }) => {
      const effective = policy.computeEffectivePolicy({
        projectId: 'prj_1',
        organization,
        project,
        floor,
      })
      expect(effective).toMatchObject(expected)
      expect(effective.sources).toMatchObject(sources)
    }
  )

  it('ignores project values when resolving the organization itself', () => {
    const effective = policy.computeEffectivePolicy({
      projectId: null,
      organization: { depth: 'basic' },
      project: { depth: 'extensive' },
      floor: policy.BUILT_IN_DOCS_FLOOR,
    })
    expect(effective.depth).toBe('basic')
    expect(effective.sources.depth).toBe('organization')
  })
})

describe('floorViolation', () => {
  it('names the floor a project value falls below', () => {
    expect(
      policy.floorViolation(floor('required'), { enforcement: 'advisory' })
    ).toBe('Enforcement must be at least required, the organization floor.')
    expect(
      policy.floorViolation(floor('advisory', false, 'all'), {
        scope: 'contracts',
      })
    ).toBe('Scope must be at least all, the organization floor.')
    expect(
      policy.floorViolation(floor('advisory'), { enforcement: 'disabled' })
    ).toBe(
      'Your organization does not allow projects to disable documentation.'
    )
    expect(
      policy.floorViolation(floor('advisory', true), {
        enforcement: 'disabled',
      })
    ).toBeNull()
    expect(
      policy.floorViolation(floor('required'), { enforcement: 'strict' })
    ).toBeNull()
  })
})

describe('policy service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
    mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  })

  it('resolves an unset project to the organization default', async () => {
    mocks.repository.findPolicyRows.mockResolvedValue({
      organization: row(null, { enforcement: 'strict', depth: 'extensive' }),
      project: null,
    })
    const effective = await policy.resolveDocsPolicy('ten_1', 'prj_1')
    expect(effective).toMatchObject({
      enforcement: 'strict',
      depth: 'extensive',
      gate: 'contracts',
    })
    expect(effective.sources.enforcement).toBe('organization')
  })

  it('refuses a project value below the organization floor with invalid-request', async () => {
    mocks.repository.findPolicyRows.mockResolvedValue({
      organization: row(null, { floor: floor('required') }),
      project: null,
    })
    const result = await policy.updateProjectPolicy(
      'org_1',
      'PROJ',
      { enforcement: 'advisory' },
      'usr_1'
    )
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.message).toContain('required, the organization floor')
    expect(mocks.repository.upsertPolicyRow).not.toHaveBeenCalled()
  })

  it('stores a project value that tightens the floor', async () => {
    mocks.repository.findPolicyRows.mockResolvedValue({
      organization: null,
      project: null,
    })
    mocks.repository.upsertPolicyRow.mockResolvedValue(
      row('prj_1', {
        enforcement: 'strict',
        publishing: { requireReview: true },
      })
    )
    const result = await policy.updateProjectPolicy(
      'org_1',
      'PROJ',
      { enforcement: 'strict', publishing: { requireReview: true } },
      'usr_1'
    )
    expect(mocks.repository.upsertPolicyRow).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      { enforcement: 'strict', publishing: { requireReview: true } },
      'usr_1'
    )
    expect(result.data).toMatchObject({
      object: 'projects.docs-policy',
      projectId: 'prj_1',
      settings: { enforcement: 'strict', publishing: { requireReview: true } },
      floor: null,
    })
  })

  it('refuses to disable the organization default and accepts a floor', async () => {
    const disabled = await policy.updateOrganizationPolicy(
      'org_1',
      { enforcement: 'disabled' },
      'usr_1'
    )
    expect(disabled.error?.code).toBe('projects/invalid-request')
    mocks.repository.upsertPolicyRow.mockResolvedValue(
      row(null, { floor: floor('required', true) })
    )
    const result = await policy.updateOrganizationPolicy(
      'org_1',
      { floor: floor('required', true), enforcement: 'strict' },
      'usr_1'
    )
    expect(result.data?.floor).toEqual(floor('required', true))
  })
})

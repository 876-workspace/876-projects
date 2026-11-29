import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  capabilities: vi.fn(),
  draft: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/billing', () => ({
  createBillingSessionClient: () => ({ capabilities: mocks.capabilities }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projectBilling: { createInvoiceDraft: mocks.draft } },
}))

const { POST } = await import('./route.js')

const context = { params: Promise.resolve({ projectId: 'prj_1' }) }

function post(body: unknown) {
  return new Request('http://localhost/api/projects/prj_1/invoice-drafts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAccess.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.capabilities.mockResolvedValue({
    data: {
      projections: true,
      externalBilling: true,
      projectInvoiceDrafts: false,
    },
    error: null,
  })
})

describe('POST /api/projects/[projectId]/invoice-drafts', () => {
  it('requires the projects edit permission', async () => {
    await POST(post({ from: 1, to: 2 }), context)

    expect(mocks.requireAccess).toHaveBeenCalledWith({
      module: 'project-finance',
      permission: 'projects.edit',
    })
  })

  it('answers 410 and points at Billing instead of drafting in Projects', async () => {
    const response = await POST(post({ from: 1, to: 2 }), context)

    expect(response.status).toBe(410)
    const body = await response.json()
    expect(body.error.message).toMatch(/moved to billing/i)
  })

  it('answers the authorization failure first', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })

    const response = await POST(post({ from: 1, to: 2 }), context)

    expect(response.status).toBe(403)
    expect(mocks.capabilities).not.toHaveBeenCalled()
  })

  it('creates a draft through the Projects API when the provider supports it', async () => {
    mocks.capabilities.mockResolvedValue({
      data: {
        projections: false,
        externalBilling: false,
        projectInvoiceDrafts: true,
      },
      error: null,
    })
    mocks.draft.mockResolvedValue({ data: { invoiceId: 'inv_1' }, error: null })
    const response = await POST(post({ from: 1, to: 2 }), context)
    expect(mocks.draft).toHaveBeenCalledWith('org_1', 'prj_1', {
      from: 1,
      to: 2,
    })
    expect(response.status).toBe(201)
    expect((await response.json()).data).toEqual({ invoiceId: 'inv_1' })

    const invalid = await POST(post({ from: 3, to: 2 }), context)
    expect(invalid.status).toBe(422)
    expect(mocks.draft).toHaveBeenCalledTimes(1)
  })
})

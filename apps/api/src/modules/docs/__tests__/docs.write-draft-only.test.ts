import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'

const writeUnits = vi.hoisted(() =>
  vi.fn(async () => ({ data: { published: [] }, error: null }))
)
vi.mock('../docs.units.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  writeUnits,
}))
const { docsWriteIsDraftOnly, writeUnits: writeUnitsRoute } =
  await import('../docs.controller.js')

function response(locals: Record<string, unknown>) {
  return {
    locals,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
  } as unknown as Response
}

describe('docs write draft-only decision', () => {
  beforeEach(() => writeUnits.mockClear())

  it('is draft-only for a delegated worker on the default worker capabilities', () => {
    expect(
      docsWriteIsDraftOnly(
        response({
          projectsDelegation: {
            executionId: 'exec_impl',
            claims: { scopeRole: 'worker', capabilities: null },
          },
        })
      )
    ).toBe(true)
  })

  it('publishes for a worker granted documentation.manage', () => {
    expect(
      docsWriteIsDraftOnly(
        response({
          projectsDelegation: {
            executionId: 'exec_docs',
            claims: {
              scopeRole: 'worker',
              capabilities: ['documentation.propose', 'documentation.manage'],
            },
          },
        })
      )
    ).toBe(false)
  })

  it('publishes for orchestrators and people in the web app', () => {
    expect(
      docsWriteIsDraftOnly(
        response({
          projectsDelegation: {
            executionId: 'exec_orch',
            claims: { scopeRole: 'orchestrator', capabilities: null },
          },
        })
      )
    ).toBe(false)
    expect(docsWriteIsDraftOnly(response({}))).toBe(false)
  })

  it('passes draftOnly from the verified caller, never from the body', async () => {
    const req = {
      params: { organizationId: 'org_1', projectId: 'prj_1' },
      body: {
        batchId: 'b1',
        executionId: 'exec_impl',
        units: [
          {
            unitKey: 'concept:apps/api/guide',
            kind: 'concept',
            title: 'How the guide works',
            summary: 'Explains the guide.',
            fields: {},
            sections: [{ heading: 'Overview', markdown: 'Guide details.' }],
            sources: [{ path: 'apps/api/src/guide.ts', hash: 'abc' }],
            confidence: 'observed',
          },
        ],
      },
    } as unknown as Request
    await writeUnitsRoute(
      req,
      response({
        projectsDelegation: {
          executionId: 'exec_impl',
          claims: { scopeRole: 'worker', capabilities: null },
        },
      })
    )
    expect(writeUnits).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      expect.objectContaining({ batchId: 'b1' }),
      { draftOnly: true }
    )
  })
})

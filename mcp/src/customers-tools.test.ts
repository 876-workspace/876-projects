import { describe, expect, it, vi } from 'vitest'
import {
  customersChangeControlToolPack,
  documentRegisterToolPack,
} from './customers-tools.js'

type ToolHandler = (args: unknown) => Promise<{
  isError?: boolean
  content: Array<{ type: 'text'; text: string }>
  structuredContent?: Record<string, unknown>
}>

function registerPacks(client: Record<string, unknown>) {
  const handlers: Record<string, ToolHandler> = {}
  const registered: string[] = []
  const server = {
    registerTool: vi.fn(
      (name: string, _options: unknown, handler: ToolHandler) => {
        registered.push(name)
        handlers[name] = handler
      }
    ),
  }
  const context = {
    client,
    config: { organizationId: 'org_test1' },
    withToolErrorBoundary: <T extends (...args: never[]) => unknown>(fn: T) =>
      fn,
  }
  customersChangeControlToolPack.register(server as never, context as never)
  documentRegisterToolPack.register(server as never, context as never)
  return { handlers, registered }
}

describe('Customers MCP tool packs', () => {
  it('registers all 10 Customers tools across the two packs', () => {
    const { registered } = registerPacks({
      clientRequests: {},
      changeOrders: {},
      documentRegister: {},
    })
    expect(registered.sort()).toEqual([
      'change_order.draft_impact',
      'change_order.get_estimate_context',
      'client_request.draft_triage',
      'client_request.get_triage_context',
      'document_register.create',
      'document_register.delete',
      'document_register.get',
      'document_register.list',
      'document_register.update',
      'issue.check_client_delegation',
    ])
  })

  it('routes change-control tools and rejects D08 forbidden decision/disposition keys', async () => {
    const clientRequests = {
      getTriageContext: vi.fn().mockResolvedValue({
        data: {
          object: 'projects.triage-context',
          requestId: 'creq_1',
          engagementId: 'eng_1',
          prompt: '# Client request triage',
          promptChecksum: 'sha256:' + 'a'.repeat(64),
          context: { request: { crmThreadStatus: 'unavailable' } },
        },
        error: null,
      }),
      runTriage: vi.fn().mockResolvedValue({
        data: {
          object: 'projects.client-request-triage',
          request: { id: 'creq_1', disposition: 'pending' },
          assessment: {
            classification: 'change',
            recommendedDisposition: 'change_order',
            confidence: 'high',
          },
          promptChecksum: 'sha256:' + 'a'.repeat(64),
        },
        error: null,
      }),
    }

    const changeOrders = {
      getEstimateContext: vi.fn().mockResolvedValue({
        data: {
          object: 'projects.estimator-context',
          changeOrderId: 'cho_1',
          engagementId: 'eng_1',
          prompt: '# Change order impact draft',
          promptChecksum: 'sha256:' + 'b'.repeat(64),
          context: {},
        },
        error: null,
      }),
      runEstimate: vi.fn().mockResolvedValue({
        data: {
          object: 'projects.change-order-estimate',
          changeOrder: { id: 'cho_1', key: 'CO-1', status: 'assessed' },
          draft: {
            scopeChanges: [
              {
                kind: 'added',
                title: 'Export CSV',
                acceptance: ['Download works'],
              },
            ],
            scheduleImpact: 'Adds 2 days',
            effortEstimate: { low: 4, high: 8, unit: 'hours' },
            risks: [],
            dependenciesOnClient: [],
            openQuestions: [],
          },
          promptChecksum: 'sha256:' + 'b'.repeat(64),
        },
        error: null,
      }),
      checkIssueDelegation: vi.fn().mockResolvedValue({
        data: {
          object: 'projects.delegation-authorization',
          authorized: false,
          checkedIssueIds: ['iss_2'],
          blockedBy: [
            {
              issueId: 'iss_2',
              changeOrderId: 'cho_1',
              changeOrderNumber: 1,
              key: 'CO-1',
              title: 'Export CSV',
              status: 'assessed',
            },
          ],
        },
        error: null,
      }),
      checkIssuesDelegation: vi.fn().mockResolvedValue({
        data: {
          object: 'projects.delegation-authorization',
          authorized: true,
          checkedIssueIds: ['iss_1', 'iss_2'],
          blockedBy: [],
        },
        error: null,
      }),
    }

    const { handlers } = registerPacks({
      clientRequests,
      changeOrders,
      documentRegister: {},
    })

    const triageCtx = await handlers['client_request.get_triage_context']!({
      requestId: 'creq_1',
    })
    expect(clientRequests.getTriageContext).toHaveBeenCalledWith(
      'org_test1',
      'creq_1'
    )
    expect(triageCtx.isError).toBeUndefined()

    const draftedTriage = await handlers['client_request.draft_triage']!({
      requestId: 'creq_1',
    })
    expect(clientRequests.runTriage).toHaveBeenCalledWith(
      'org_test1',
      'creq_1',
      {}
    )
    expect(draftedTriage.isError).toBeUndefined()

    // D08: reject forbidden disposition / decision keys on draft tools
    const forbiddenTriage = await handlers['client_request.draft_triage']!({
      requestId: 'creq_1',
      disposition: 'change_order',
    })
    expect(forbiddenTriage.isError).toBe(true)

    const forbiddenEstimate = await handlers['change_order.draft_impact']!({
      changeOrderId: 'cho_1',
      decision: 'approved',
    })
    expect(forbiddenEstimate.isError).toBe(true)

    const estCtx = await handlers['change_order.get_estimate_context']!({
      changeOrderId: 'cho_1',
    })
    expect(changeOrders.getEstimateContext).toHaveBeenCalledWith(
      'org_test1',
      'cho_1'
    )
    expect(estCtx.isError).toBeUndefined()

    const draftedImpact = await handlers['change_order.draft_impact']!({
      changeOrderId: 'cho_1',
    })
    expect(changeOrders.runEstimate).toHaveBeenCalledWith(
      'org_test1',
      'cho_1',
      {}
    )
    expect(draftedImpact.isError).toBeUndefined()

    const singleCheck = await handlers['issue.check_client_delegation']!({
      issueId: 'iss_2',
    })
    expect(changeOrders.checkIssueDelegation).toHaveBeenCalledWith(
      'org_test1',
      'iss_2'
    )
    expect(singleCheck.content[0]?.text).toContain('Delegation blocked')

    const batchCheck = await handlers['issue.check_client_delegation']!({
      issueIds: ['iss_1', 'iss_2'],
      enforce: true,
    })
    expect(changeOrders.checkIssuesDelegation).toHaveBeenCalledWith(
      'org_test1',
      { issueIds: ['iss_1', 'iss_2'], enforce: true }
    )
    expect(batchCheck.content[0]?.text).toContain('Delegation authorized')

    const invalidCheck = await handlers['issue.check_client_delegation']!({
      issueId: 'iss_1',
      issueIds: ['iss_2'],
    })
    expect(invalidCheck.isError).toBe(true)
  })

  it('routes document register CRUD and propagates denied-access errors', async () => {
    const entry = {
      object: 'projects.document-entry',
      id: 'dre_1',
      subjectType: 'engagement',
      subjectId: 'eng_1',
      docType: 'brief',
      title: 'Project brief',
      storageFileId: null,
      projectsDocId: null,
      vaultPointer: null,
      status: 'draft',
      audience: 'internal',
      required: false,
      createdAt: 1,
      updatedAt: 1,
    }
    const documentRegister = {
      list: vi.fn().mockResolvedValue({
        data: { data: [entry], has_more: false },
        error: null,
      }),
      retrieve: vi.fn().mockResolvedValue({
        data: null,
        error: {
          code: 'projects/forbidden',
          message: 'Access denied.',
        },
      }),
      create: vi.fn().mockResolvedValue({ data: entry, error: null }),
      update: vi.fn().mockResolvedValue({ data: entry, error: null }),
      delete: vi.fn().mockResolvedValue({
        data: { id: 'dre_1', deleted: true },
        error: null,
      }),
    }

    const { handlers } = registerPacks({
      clientRequests: {},
      changeOrders: {},
      documentRegister,
    })

    const invalid = await handlers['document_register.list']!({
      subjectType: 'unknown',
      subjectId: 'eng_1',
    })
    expect(invalid.isError).toBe(true)
    expect(documentRegister.list).not.toHaveBeenCalled()

    const listed = await handlers['document_register.list']!({
      subjectType: 'engagement',
      subjectId: 'eng_1',
    })
    expect(documentRegister.list).toHaveBeenCalledWith('org_test1', {
      subjectType: 'engagement',
      subjectId: 'eng_1',
    })
    expect(listed.isError).toBeUndefined()

    const denied = await handlers['document_register.get']!({ id: 'dre_1' })
    expect(denied.isError).toBe(true)
    expect(denied.content[0]?.text).toContain('projects/forbidden')

    const created = await handlers['document_register.create']!({
      subjectType: 'engagement',
      subjectId: 'eng_1',
      docType: 'brief',
      title: 'Project brief',
    })
    expect(documentRegister.create).toHaveBeenCalledOnce()
    expect(created.isError).toBeUndefined()

    const updated = await handlers['document_register.update']!({
      id: 'dre_1',
      input: { title: 'Updated brief' },
    })
    expect(documentRegister.update).toHaveBeenCalledWith('org_test1', 'dre_1', {
      title: 'Updated brief',
    })
    expect(updated.isError).toBeUndefined()

    const deleted = await handlers['document_register.delete']!({ id: 'dre_1' })
    expect(documentRegister.delete).toHaveBeenCalledWith('org_test1', 'dre_1')
    expect(deleted.isError).toBeUndefined()
  })
})

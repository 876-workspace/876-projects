import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { config, createClient } from './handlers.test-fixtures.js'
import { registerSoftwareTools } from './software-tools.js'

describe('software relation tool input', () => {
  it('publishes the shared toProject description and forwards the target Project', async () => {
    const { client } = createClient()
    const tools = new Map<
      string,
      {
        inputSchema: z.ZodType
        handler: (args: never) => Promise<unknown>
      }
    >()
    registerSoftwareTools(
      {
        registerTool(
          name: string,
          definition: { inputSchema: z.ZodType },
          handler: (args: never) => Promise<unknown>
        ) {
          tools.set(name, { inputSchema: definition.inputSchema, handler })
        },
      } as never,
      client,
      config
    )
    const tool = tools.get('software_entity.update')!
    expect(JSON.stringify(z.toJSONSchema(tool.inputSchema))).toContain(
      'Project ID or key that owns the target entity, when it is not this Project. You must be able to read that Project.'
    )
    const upsert = vi.spyOn(client.software, 'upsert').mockResolvedValue({
      data: { id: 'swent_invoice' } as never,
      error: null,
    })
    const relate = vi
      .spyOn(client.software, 'relate')
      .mockResolvedValue({ data: { id: 'rel_billing' } as never, error: null })
    const args = tool.inputSchema.parse({
      projectId: 'prj_invoice',
      entity: { key: 'invoice', name: 'Invoice', kind: 'feature' },
      relations: [
        { toProject: 'BILL', toEntityId: 'swent_billing', type: 'depends-on' },
      ],
    })
    const result = await tool.handler(args as never)
    expect(upsert).toHaveBeenCalledOnce()
    expect(relate).toHaveBeenCalledWith(
      config.organizationId,
      'prj_invoice',
      'swent_invoice',
      { toProject: 'BILL', toEntityId: 'swent_billing', type: 'depends-on' }
    )
    expect(result).not.toMatchObject({ isError: true })
  })

  it('surfaces agreed-rule and glossary errors as warnings in context.docs instead of silently swallowing them (Finding 14)', async () => {
    const { client } = createClient()
    const tools = new Map<
      string,
      {
        inputSchema: z.ZodType
        handler: (args: never) => Promise<unknown>
      }
    >()
    registerSoftwareTools(
      {
        registerTool(
          name: string,
          definition: { inputSchema: z.ZodType },
          handler: (args: never) => Promise<unknown>
        ) {
          tools.set(name, { inputSchema: definition.inputSchema, handler })
        },
      } as never,
      client,
      config
    )
    vi.spyOn(client.software, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            id: 'swent_1',
            key: 'billing',
            name: 'Billing',
            kind: 'feature',
            summary: 'Handles invoices.',
            verificationState: 'verified',
            docPageId: null,
            parentEntityId: null,
          } as never,
        ],
        has_more: false,
        total_count: null,
        url: '/software-entities',
      },
      error: null,
    })
    vi.spyOn(client.software, 'detail').mockResolvedValue({
      data: { bindings: [], relations: [], links: [] } as never,
      error: null,
    })
    vi.spyOn(client.knowledge.statements, 'list').mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Statements denied' },
    })
    vi.spyOn(client.knowledge.glossaryTerms, 'list').mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Glossary denied' },
    })

    const tool = tools.get('context.docs')!
    const result = (await tool.handler(
      tool.inputSchema.parse({ projectId: 'prj_1', q: 'billing' }) as never
    )) as { content: Array<{ type: string; text: string }> }
    const text = result.content[0]?.text ?? ''
    expect(text).toContain('Warning: could not load agreed rules for Billing: Statements denied')
    expect(text).toContain('Warning: could not load glossary terms: Glossary denied')
  })

  it('denies cross-project reads for a worker principal on software_entity.list, software_entity.get, context.docs, and change_tour.get with zero API calls (Should fix 4)', async () => {
    const { client } = createClient()
    const tools = new Map<
      string,
      {
        inputSchema: z.ZodType
        handler: (args: never) => Promise<{
          isError?: boolean
          structuredContent?: { error?: { code?: string } }
        }>
      }
    >()
    const workerConfig = {
      ...config,
      principal: {
        role: 'worker' as const,
        grant: {
          executionId: 'exec_w1',
          projectId: 'proj_a',
          runId: 'run_a',
          issueIds: ['iss_a'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      },
    }
    registerSoftwareTools(
      {
        registerTool(
          name: string,
          definition: { inputSchema: z.ZodType },
          handler: (args: never) => Promise<unknown>
        ) {
          tools.set(name, {
            inputSchema: definition.inputSchema,
            handler: handler as never,
          })
        },
      } as never,
      client,
      workerConfig
    )
    const listSpy = vi.spyOn(client.software, 'list')
    const detailSpy = vi.spyOn(client.software, 'detail')
    const tourSpy = vi.spyOn(client.software, 'changeTour')
    const stmtSpy = vi.spyOn(client.knowledge.statements, 'list')
    const termSpy = vi.spyOn(client.knowledge.glossaryTerms, 'list')

    for (const [name, rawArgs] of [
      ['software_entity.list', { projectId: 'proj_b' }],
      ['software_entity.get', { projectId: 'proj_b', entityRef: 'billing' }],
      ['context.docs', { projectId: 'proj_b', q: 'billing' }],
      ['change_tour.get', { projectId: 'proj_b', issueRef: 'ISS-1' }],
      [
        'change_tour.get',
        { projectId: 'proj_a', issueRef: 'ISS-1', runId: 'run_b' },
      ],
    ] as const) {
      const tool = tools.get(name)!
      const res = await tool.handler(tool.inputSchema.parse(rawArgs) as never)
      expect(res.isError, `${name} ${JSON.stringify(rawArgs)}`).toBe(true)
      expect(res.structuredContent?.error?.code).toBe(
        'auth/forbidden-capability'
      )
    }

    expect(listSpy).not.toHaveBeenCalled()
    expect(detailSpy).not.toHaveBeenCalled()
    expect(tourSpy).not.toHaveBeenCalled()
    expect(stmtSpy).not.toHaveBeenCalled()
    expect(termSpy).not.toHaveBeenCalled()
  })

  it('includes behaviour changes and statements in change_tour.get text summary', async () => {
    const { client } = createClient()
    const tools = new Map<
      string,
      {
        inputSchema: z.ZodType
        handler: (args: never) => Promise<{
          content: Array<{ type: string; text: string }>
        }>
      }
    >()
    registerSoftwareTools(
      {
        registerTool(
          name: string,
          definition: { inputSchema: z.ZodType },
          handler: (args: never) => Promise<unknown>
        ) {
          tools.set(name, {
            inputSchema: definition.inputSchema,
            handler: handler as never,
          })
        },
      } as never,
      client,
      config
    )
    vi.spyOn(client.software, 'changeTour').mockResolvedValue({
      data: {
        object: 'projects.change-tour',
        issue: { id: 'iss_1', identifier: 'PROJ-1', title: 'Invoices' },
        run: { id: 'run_1', number: 1, status: 'completed', docsStatus: 'current' },
        otherRuns: [],
        plan: null,
        whatChanged: 'Updated void logic.',
        why: 'Prevent double credit.',
        howItWorksNow: 'Invoices: Void releases credit once.',
        codeAreas: ['apps/api/invoices.ts'],
        decisions: [],
        deviations: [],
        verification: [],
        followUp: [],
        links: [],
        entities: [{ id: 'swent_1', key: 'invoices', name: 'Invoices' }],
        behaviourChanges: [
          {
            object: 'projects.behaviour-change',
            id: 'bchg_1',
            projectId: 'prj_1',
            entityId: 'swent_1',
            statementId: null,
            category: 'changed',
            summary: 'Void releases credit once.',
            before: null,
            after: null,
            risk: 'high',
            pullRequest: null,
            commit: null,
            issueId: 'iss_1',
            needsReview: true,
            reviewedByUserId: null,
            reviewedAt: null,
            surprised: false,
            createdAt: 100,
            updatedAt: 100,
          },
        ],
        unexpectedBehaviourChanges: [],
        statements: [
          {
            object: 'projects.software-statement',
            id: 'swst_1',
            projectId: 'prj_1',
            entityId: 'swent_1',
            key: 'single-credit',
            kind: 'invariant',
            title: 'Single credit release',
            statement: 'Credit is released at most once.',
            why: null,
            scope: 'record',
            intent: 'agreed',
            observed: 'matches',
            observedText: null,
            observedCommit: null,
            risk: 'high',
            question: null,
            recommendedAnswer: null,
            answeredByUserId: 'usr_1',
            answeredAt: 100,
            reviewedByUserId: null,
            reviewedAt: null,
            decisionId: null,
            issueId: null,
            revision: 1,
            facts: {
              agreed: 'agreed',
              observed: 'matches',
              verified: true,
              reviewed: false,
            },
            createdAt: 100,
            updatedAt: 100,
          },
        ],
      },
      error: null,
    })

    const tool = tools.get('change_tour.get')!
    const res = await tool.handler(
      tool.inputSchema.parse({ projectId: 'prj_1', issueRef: 'PROJ-1' }) as never
    )
    const text = res.content[0]?.text ?? ''
    expect(text).toContain('Behaviour changes: [changed/high] Void releases credit once.')
    expect(text).toContain('Statements: Single credit release (agreed/matches)')
  })
})

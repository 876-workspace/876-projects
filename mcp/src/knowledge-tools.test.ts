import { afterEach, describe, expect, it, vi } from 'vitest'

import { connectedGateway, textOf } from './gateway/test-support.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

let closers: Array<() => Promise<void>> = []

afterEach(async () => {
  vi.restoreAllMocks()
  for (const close of closers) await close()
  closers = []
})

const KNOWLEDGE_RESOURCES = [
  'statement',
  'example',
  'setting',
  'lifecycle',
  'glossary_term',
  'behaviour_change',
  'knowledge_source',
] as const

describe('knowledge MCP resources (Phase 3)', () => {
  it('exposes all 7 knowledge resources through projects_describe without adding any new top-level MCP tool', async () => {
    const g = await connectedGateway()
    closers.push(g.close)

    const tools = await g.client.listTools()
    expect(tools.tools).toHaveLength(6)

    const described = await g.client.callTool({
      name: 'projects_describe',
      arguments: {},
    })
    expect(described.isError).not.toBe(true)
    const text = textOf(described)
    for (const resource of KNOWLEDGE_RESOURCES) {
      expect(text).toContain(resource)
      expect(text).not.toContain('TODO(guidance)')
    }
  })

  it('reads and writes statements, examples, settings, lifecycles, glossary terms, behaviour changes and knowledge sources with tenant isolation', async () => {
    const gA = await connectedGateway({ organizationId: 'org_alpha' })
    const gB = await connectedGateway({ organizationId: 'org_beta' })
    closers.push(gA.close, gB.close)

    const statement = {
      object: 'projects.software-statement' as const,
      id: 'swstmt_1',
      projectId: 'prj_1',
      entityId: 'swent_1',
      key: 'late-fee',
      kind: 'rule' as const,
      title: 'Late fee',
      statement: 'A late fee is 2 percent.',
      why: null,
      scope: 'organization' as const,
      intent: 'agreed' as const,
      observed: 'matches' as const,
      observedText: null,
      observedCommit: null,
      risk: 'low' as const,
      question: null,
      recommendedAnswer: null,
      answeredByUserId: 'usr_1',
      answeredAt: 1000,
      reviewedByUserId: 'usr_1',
      reviewedAt: 1000,
      decisionId: null,
      issueId: null,
      revision: 1,
      facts: {
        agreed: 'agreed' as const,
        observed: 'matches' as const,
        verified: true,
        reviewed: true,
      },
      createdAt: 1000,
      updatedAt: 1000,
    }

    const listA = vi
      .spyOn(gA.operator.knowledge.statements, 'list')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [statement],
          has_more: false,
          total_count: null,
          url: '/projects/prj_1/statements',
        },
        error: null,
      })
    const listB = vi
      .spyOn(gB.operator.knowledge.statements, 'list')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: null,
          url: '/projects/prj_1/statements',
        },
        error: null,
      })
    const createA = vi
      .spyOn(gA.operator.knowledge.statements, 'create')
      .mockResolvedValue({ data: statement, error: null })
    const upsertSettingA = vi
      .spyOn(gA.operator.knowledge.settings, 'upsert')
      .mockResolvedValue({
        data: {
          object: 'projects.software-setting',
          id: 'swset_1',
          projectId: 'prj_1',
          entityId: 'swent_set',
          scope: 'organization',
          valueType: 'boolean',
          defaultValue: false,
          allowedValues: null,
          owningService: null,
          storageLocation: null,
          precedence: [],
          readPermission: null,
          changePermission: null,
          effectOnExisting: 'none',
          revision: 1,
          createdAt: 1000,
          updatedAt: 1000,
        },
        error: null,
      })
    const replaceLifecycleA = vi
      .spyOn(gA.operator.knowledge.lifecycles, 'replace')
      .mockResolvedValue({
        data: {
          object: 'projects.lifecycle-definition',
          projectId: 'prj_1',
          entityId: 'swent_lc',
          states: [
            {
              id: 'lcst_1',
              key: 'draft',
              label: 'Draft',
              meaning: 'Not sent yet.',
              terminal: false,
              derived: false,
              position: 0,
            },
          ],
          transitions: [],
          updatedAt: 1000,
        },
        error: null,
      })
    const listTermsA = vi
      .spyOn(gA.operator.knowledge.glossaryTerms, 'list')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [
            {
              object: 'projects.glossary-term',
              id: 'glos_1',
              projectId: 'prj_1',
              context: '',
              term: 'Invoice',
              definition: 'A request for payment.',
              avoid: ['bill'],
              status: 'agreed',
              source: 'manual',
              knowledgeSourceId: null,
              revision: 1,
              createdAt: 1000,
              updatedAt: 1000,
            },
          ],
          has_more: false,
          total_count: null,
          url: '/glossary-terms',
        },
        error: null,
      })
    const createChangeA = vi
      .spyOn(gA.operator.knowledge.behaviourChanges, 'create')
      .mockResolvedValue({
        data: {
          object: 'projects.behaviour-change',
          id: 'bchg_1',
          projectId: 'prj_1',
          entityId: 'swent_1',
          statementId: 'swstmt_1',
          category: 'changed',
          summary: 'Late fee now applies after 14 days.',
          before: '7 days',
          after: '14 days',
          risk: 'medium',
          pullRequest: null,
          commit: null,
          issueId: null,
          needsReview: true,
          reviewedByUserId: null,
          reviewedAt: null,
          surprised: false,
          createdAt: 1000,
          updatedAt: 1000,
        },
        error: null,
      })
    const upsertSourceA = vi
      .spyOn(gA.operator.knowledge.knowledgeSources, 'upsert')
      .mockResolvedValue({
        data: {
          object: 'projects.knowledge-source',
          id: 'ksrc_1',
          repositoryId: 'repo_1',
          path: 'docs/adr/001.md',
          kind: 'adr',
          recordType: 'decision',
          recordId: 'dec_1',
          contentHash: 'sha256:abc',
          commit: null,
          state: 'current',
          lastSeenAt: 1000,
          createdAt: 1000,
          updatedAt: 1000,
        },
        error: null,
      })

    const readA = await gA.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'statement',
        action: 'list',
        filter: { projectId: 'prj_1', intent: 'agreed' },
      },
    })
    expect(readA.isError).not.toBe(true)
    expect(textOf(readA)).toContain('Late fee')
    expect(listA).toHaveBeenCalledWith(
      'org_alpha',
      'prj_1',
      expect.objectContaining({ intent: 'agreed' })
    )

    // Second organization must only query its own org and never see org_alpha's statements.
    const readB = await gB.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'statement',
        action: 'list',
        filter: { projectId: 'prj_1' },
      },
    })
    expect(readB.isError).not.toBe(true)
    expect(textOf(readB)).not.toContain('Late fee')
    expect(listB).toHaveBeenCalledWith(
      'org_beta',
      'prj_1',
      expect.any(Object)
    )

    const wroteStatement = await gA.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'statement',
        action: 'create',
        items: [
          {
            input: {
              projectId: 'prj_1',
              entity: 'late-fees',
              kind: 'rule',
              title: 'Late fee',
              statement: 'A late fee is 2 percent.',
            },
          },
        ],
      },
    })
    expect(wroteStatement.isError).not.toBe(true)
    expect(createA).toHaveBeenCalled()

    const wroteSetting = await gA.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'setting',
        action: 'update',
        items: [
          {
            ref: 'late-fee-enabled',
            input: { projectId: 'prj_1', valueType: 'boolean' },
          },
        ],
      },
    })
    expect(wroteSetting.isError).not.toBe(true)
    expect(upsertSettingA).toHaveBeenCalled()

    const wroteLifecycle = await gA.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'lifecycle',
        action: 'update',
        items: [
          {
            ref: 'invoice-status',
            input: {
              projectId: 'prj_1',
              states: [
                { key: 'draft', label: 'Draft', meaning: 'Not sent yet.' },
              ],
            },
          },
        ],
      },
    })
    expect(wroteLifecycle.isError).not.toBe(true)
    expect(replaceLifecycleA).toHaveBeenCalled()

    const readTerms = await gA.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'glossary_term',
        action: 'list',
        filter: { project: 'prj_1' },
      },
    })
    expect(readTerms.isError).not.toBe(true)
    expect(textOf(readTerms)).toContain('Invoice')
    expect(listTermsA).toHaveBeenCalled()

    const wroteChange = await gA.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'behaviour_change',
        action: 'create',
        items: [
          {
            input: {
              projectId: 'prj_1',
              category: 'changed',
              summary: 'Late fee now applies after 14 days.',
            },
          },
        ],
      },
    })
    expect(wroteChange.isError).not.toBe(true)
    expect(createChangeA).toHaveBeenCalled()

    const wroteSource = await gA.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'knowledge_source',
        action: 'update',
        items: [
          {
            input: {
              repositoryId: 'repo_1',
              path: 'docs/adr/001.md',
              kind: 'adr',
              contentHash: 'sha256:abc',
            },
          },
        ],
      },
    })
    expect(wroteSource.isError).not.toBe(true)
    expect(upsertSourceA).toHaveBeenCalled()
  })

  it('scopes worker knowledge writes to the granted project and denies knowledge_source writes', async () => {
    const g = await connectedGateway({
      principal: {
        role: 'worker',
        grant: {
          executionId: 'exec_w1',
          projectId: 'prj_1',
          runId: 'run_1',
          issueIds: ['iss_1'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      },
    })
    closers.push(g.close)

    const wrongProject = await g.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'statement',
        action: 'create',
        items: [
          {
            input: {
              projectId: 'prj_other',
              entity: 'late-fees',
              kind: 'rule',
              title: 'Cross-project write',
              statement: 'Must be refused.',
            },
          },
        ],
      },
    })
    expect(wrongProject.isError).toBe(true)

    const sourceWrite = await g.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'knowledge_source',
        action: 'update',
        items: [
          {
            input: {
              repositoryId: 'repo_1',
              path: 'docs/adr/001.md',
              kind: 'adr',
              contentHash: 'sha256:abc',
            },
          },
        ],
      },
    })
    expect(sourceWrite.isError).toBe(true)

    // Blocker 3: worker cannot list unscoped org glossary terms or read knowledge sources.
    const listTermsSpy = vi.spyOn(g.operator.knowledge.glossaryTerms, 'list')
    const unscopedGlossary = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'glossary_term', action: 'list' },
    })
    expect(unscopedGlossary.isError).toBe(true)
    expect(listTermsSpy).not.toHaveBeenCalled()

    const listSourcesSpy = vi.spyOn(g.operator.knowledge.knowledgeSources, 'list')
    const workerSources = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'knowledge_source', action: 'list' },
    })
    expect(workerSources.isError).toBe(true)
    expect(listSourcesSpy).not.toHaveBeenCalled()

    const getSourceSpy = vi.spyOn(g.operator.knowledge.knowledgeSources, 'retrieve')
    const workerSourceGet = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'knowledge_source', action: 'get', refs: ['ksrc_1'] },
    })
    expect(workerSourceGet.isError).toBe(true)
    expect(getSourceSpy).not.toHaveBeenCalled()

    // Finding 10: project keys resolve to project IDs for worker scope checks.
    const retrieveProject = vi
      .spyOn(g.operator.projects, 'retrieve')
      .mockImplementation(async (_org, ref) => ({
        data: { id: ref === 'PROJ' ? 'prj_1' : 'prj_other', key: ref } as never,
        error: null,
      }))
    const listStmts = vi
      .spyOn(g.operator.knowledge.statements, 'list')
      .mockResolvedValue({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: null,
          url: '/projects/prj_1/statements',
        },
        error: null,
      })
    const keyRead = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'statement',
        action: 'list',
        filter: { projectId: 'PROJ' },
      },
    })
    expect(keyRead.isError).not.toBe(true)
    expect(retrieveProject).toHaveBeenCalledWith('org_test_123', 'PROJ')
    expect(listStmts).toHaveBeenCalledWith(
      'org_test_123',
      'prj_1',
      expect.any(Object)
    )

    listStmts.mockClear()
    const foreignKeyRead = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'statement',
        action: 'list',
        filter: { projectId: 'OTHER' },
      },
    })
    expect(foreignKeyRead.isError).toBe(true)
    expect(listStmts).not.toHaveBeenCalled()
  })

  it('refuses glossary_term.update before calling glossaryTerms.retrieve when caller lacks write capability (Finding 10)', async () => {
    const reader = await connectedGateway({
      principal: {
        role: 'reader' as never,
        grant: {
          executionId: 'exec_r1',
          projectId: 'prj_1',
          runId: 'run_1',
          issueIds: ['iss_1'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      },
    })
    closers.push(reader.close)

    const retrieveSpy = vi.spyOn(reader.operator.knowledge.glossaryTerms, 'retrieve')
    const updateSpy = vi.spyOn(reader.operator.knowledge.glossaryTerms, 'update')
    const denied = await reader.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'glossary_term',
        action: 'update',
        items: [
          {
            ref: 'glos_1',
            input: { expectedRevision: 1, definition: 'Forbidden' },
          },
        ],
      },
    })
    expect(denied.isError).toBe(true)
    expect(retrieveSpy).not.toHaveBeenCalled()
    expect(updateSpy).not.toHaveBeenCalled()
  })

  it('returns agreed rules and glossary terms in projects_context for paths within size caps', async () => {
    vi.stubEnv('PROJECTS_PROJECT_ID', 'prj_1')
    const g = await connectedGateway()
    closers.push(g.close)

    vi.spyOn(g.operator.software, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            object: 'projects.software-entity',
            id: 'swent_1',
            projectId: 'prj_1',
            key: 'late-fees',
            name: 'Late fees',
            aliases: [],
            kind: 'business-rule',
            profile: 'business-rule',
            summary: 'Calculates overdue charges.',
            lifecycle: 'active',
            docDepth: 'documented',
            reviewState: 'accepted',
            origin: 'manual',
            evidenceSource: 'human',
            confidence: 'high',
            verificationState: 'confirmed',
            parentEntityId: null,
            docPageId: null,
            attributes: null,
            clientVisible: false,
            revision: 1,
            archivedAt: null,
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
        has_more: false,
        total_count: null,
        url: '/software-entities',
      },
      error: null,
    })
    vi.spyOn(g.operator.software, 'detail').mockResolvedValue({
      data: {
        entity: {
          id: 'swent_1',
          key: 'late-fees',
          name: 'Late fees',
        },
        bindings: [],
        relations: [],
        links: [],
      } as never,
      error: null,
    })
    vi.spyOn(g.operator.knowledge.statements, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            object: 'projects.software-statement',
            id: 'swstmt_1',
            projectId: 'prj_1',
            entityId: 'swent_1',
            key: 'two-percent',
            kind: 'rule',
            title: 'Two percent late fee',
            statement: 'Overdue invoices incur a 2 percent monthly charge.',
            why: null,
            scope: 'organization',
            intent: 'agreed',
            observed: 'matches',
            observedText: null,
            observedCommit: null,
            risk: 'medium',
            question: null,
            recommendedAnswer: null,
            answeredByUserId: 'usr_1',
            answeredAt: 1000,
            reviewedByUserId: 'usr_1',
            reviewedAt: 1000,
            decisionId: null,
            issueId: null,
            revision: 1,
            facts: {
              agreed: 'agreed',
              observed: 'matches',
              verified: true,
              reviewed: true,
            },
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
        has_more: false,
        total_count: null,
        url: '/statements',
      },
      error: null,
    })
    vi.spyOn(g.operator.knowledge.glossaryTerms, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            object: 'projects.glossary-term',
            id: 'glos_1',
            projectId: 'prj_1',
            context: '',
            term: 'Overdue invoice',
            definition: 'An issued invoice past its due date.',
            avoid: ['delinquent bill'],
            status: 'agreed',
            source: 'manual',
            knowledgeSourceId: null,
            revision: 1,
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
        has_more: false,
        total_count: null,
        url: '/glossary-terms',
      },
      error: null,
    })

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: {
        paths: ['apps/billing-api/src/late-fees.ts'],
        include: ['docs'],
      },
    })
    expect(result.isError).not.toBe(true)
    const text = textOf(result)
    expect(text).toContain('Agreed rules:')
    expect(text).toContain('Two percent late fee')
    expect(text).toContain('Glossary terms:')
    expect(text).toContain('Overdue invoice')
    expect(text.length).toBeLessThanOrEqual(8000)
    vi.unstubAllEnvs()
  })

  it('closes glossary_term.get/update existence oracle for workers (Should fix 4)', async () => {
    const worker = await connectedGateway({
      principal: {
        role: 'worker',
        grant: {
          executionId: 'exec_w1',
          projectId: 'prj_1',
          runId: 'run_1',
          issueIds: ['iss_1'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      },
    })
    closers.push(worker.close)

    const retrieveTerm = vi.spyOn(
      worker.operator.knowledge.glossaryTerms,
      'retrieve'
    )
    const updateTerm = vi.spyOn(
      worker.operator.knowledge.glossaryTerms,
      'update'
    )

    // Missing term ID vs foreign-project term ID produce identical not-found errors on get.
    retrieveTerm.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/glossary-term-not-found',
        message: 'The term could not be found.',
      },
    })
    const missingGet = await worker.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'glossary_term',
        action: 'get',
        refs: ['glos_missing'],
      },
    })

    retrieveTerm.mockResolvedValueOnce({
      data: {
        object: 'projects.glossary-term',
        id: 'glos_foreign',
        projectId: 'prj_other',
        context: '',
        term: 'Secret',
        definition: 'Private term.',
        avoid: [],
        status: 'proposed',
        source: 'manual',
        knowledgeSourceId: null,
        revision: 1,
        createdAt: 1000,
        updatedAt: 1000,
      },
      error: null,
    })
    const foreignGet = await worker.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'glossary_term',
        action: 'get',
        refs: ['glos_foreign'],
      },
    })
    expect(missingGet.isError).toBe(true)
    expect(foreignGet.isError).toBe(true)
    expect(textOf(missingGet)).toContain('glos_missing: not found.')
    expect(textOf(foreignGet)).toContain('glos_foreign: not found.')
    expect(textOf(foreignGet)).not.toContain('auth/forbidden-capability')
    expect(textOf(foreignGet).replaceAll('glos_foreign', '<id>')).toBe(
      textOf(missingGet).replaceAll('glos_missing', '<id>')
    )

    // Missing term ID vs foreign-project term ID produce identical not-found errors on update.
    retrieveTerm.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/glossary-term-not-found',
        message: 'The term could not be found.',
      },
    })
    const missingUpdate = await worker.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'glossary_term',
        action: 'update',
        items: [
          {
            ref: 'glos_missing',
            input: { expectedRevision: 1, definition: 'Probe' },
          },
        ],
      },
    })

    retrieveTerm.mockResolvedValueOnce({
      data: {
        object: 'projects.glossary-term',
        id: 'glos_foreign',
        projectId: 'prj_other',
        context: '',
        term: 'Secret',
        definition: 'Private term.',
        avoid: [],
        status: 'proposed',
        source: 'manual',
        knowledgeSourceId: null,
        revision: 1,
        createdAt: 1000,
        updatedAt: 1000,
      },
      error: null,
    })
    const foreignUpdate = await worker.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'glossary_term',
        action: 'update',
        items: [
          {
            ref: 'glos_foreign',
            input: { expectedRevision: 1, definition: 'Probe' },
          },
        ],
      },
    })
    expect(missingUpdate.isError).toBe(true)
    expect(foreignUpdate.isError).toBe(true)
    expect(updateTerm).not.toHaveBeenCalled()
    expect(textOf(foreignUpdate)).not.toContain('auth/forbidden-capability')
    expect(textOf(foreignUpdate).replaceAll('glos_foreign', '<id>')).toBe(
      textOf(missingUpdate).replaceAll('glos_missing', '<id>')
    )
  })

  it('enforces grant.projectId and orchestrator policy on knowledge_source.* (Should fix 4)', async () => {
    expect(MCP_TOOL_POLICY['knowledge_source.list']?.roles).toEqual([
      'orchestrator',
    ])
    expect(MCP_TOOL_POLICY['knowledge_source.get']?.roles).toEqual([
      'orchestrator',
    ])

    // Delegated orchestrator scoped to prj_1 can only list/get/update knowledge sources in prj_1's repositories.
    const delegatedOrch = await connectedGateway({
      principal: {
        role: 'orchestrator',
        grant: {
          executionId: 'exec_orch1',
          projectId: 'prj_1',
          runId: 'run_1',
          issueIds: ['iss_1'],
        },
        capabilities: null,
        expiresAt: 4_000_000_000,
      },
    })
    closers.push(delegatedOrch.close)

    vi.spyOn(
      delegatedOrch.operator.delivery.repositories,
      'listByProject'
    ).mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            object: 'projects.project-repository',
            id: 'prepo_1',
            tenantId: 'ten_1',
            projectId: 'prj_1',
            repositoryId: 'repo_granted',
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/projects/prj_1/repositories',
      },
      error: null,
    })
    const upsertSource = vi.spyOn(
      delegatedOrch.operator.knowledge.knowledgeSources,
      'upsert'
    )
    const listSources = vi.spyOn(
      delegatedOrch.operator.knowledge.knowledgeSources,
      'list'
    )
    const getSource = vi.spyOn(
      delegatedOrch.operator.knowledge.knowledgeSources,
      'retrieve'
    )

    // Foreign repository filter denied on list without calling knowledgeSources.list.
    const foreignList = await delegatedOrch.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'knowledge_source',
        action: 'list',
        filter: { repository: 'repo_foreign' },
      },
    })
    expect(foreignList.isError).toBe(true)
    expect(listSources).not.toHaveBeenCalled()

    // Foreign repository denied on update without calling knowledgeSources.upsert.
    const foreignUpsert = await delegatedOrch.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'knowledge_source',
        action: 'update',
        items: [
          {
            input: {
              repositoryId: 'repo_foreign',
              path: 'docs/secret.md',
              kind: 'adr',
              contentHash: 'sha256:sec',
            },
          },
        ],
      },
    })
    expect(foreignUpsert.isError).toBe(true)
    expect(upsertSource).not.toHaveBeenCalled()

    // Foreign repository source on get returns not-found.
    getSource.mockResolvedValueOnce({
      data: {
        object: 'projects.knowledge-source',
        id: 'ksrc_foreign',
        repositoryId: 'repo_foreign',
        path: 'docs/secret.md',
        kind: 'adr',
        recordType: null,
        recordId: null,
        contentHash: 'sha256:sec',
        commit: null,
        state: 'current',
        lastSeenAt: 1000,
        createdAt: 1000,
        updatedAt: 1000,
      },
      error: null,
    })
    const foreignSourceGet = await delegatedOrch.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'knowledge_source',
        action: 'get',
        refs: ['ksrc_foreign'],
      },
    })
    expect(foreignSourceGet.isError).toBe(true)
    expect(textOf(foreignSourceGet)).toContain('ksrc_foreign: not found.')
  })

  it('refuses editing a Git-owned glossary term over MCP with a message naming the file', async () => {
    const g = await connectedGateway()
    closers.push(g.close)

    vi.spyOn(g.operator.knowledge.glossaryTerms, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.glossary-term',
        id: 'glos_git_1',
        projectId: 'prj_1',
        context: '',
        term: 'Invoice',
        definition: 'A request for payment.',
        avoid: ['bill'],
        status: 'agreed',
        source: 'git',
        knowledgeSourceId: 'ksrc_git_1',
        sourcePath: 'apps/invoice/GLOSSARY.md',
        sourceState: 'current',
        revision: 1,
        createdAt: 1000,
        updatedAt: 1000,
      },
      error: null,
    })
    vi.spyOn(g.operator.knowledge.glossaryTerms, 'update').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/knowledge-git-owned',
        message:
          'This glossary term is owned by Git file apps/invoice/GLOSSARY.md. Edit apps/invoice/GLOSSARY.md in the repository instead.',
      },
    })

    const res = await g.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'glossary_term',
        action: 'update',
        items: [
          {
            ref: 'glos_git_1',
            input: { expectedRevision: 1, definition: 'Edited via MCP.' },
          },
        ],
      },
    })
    expect(res.isError).toBe(true)
    expect(textOf(res)).toContain('apps/invoice/GLOSSARY.md')
  })
})

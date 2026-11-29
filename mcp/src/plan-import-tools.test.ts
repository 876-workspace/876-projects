import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  PLAN_IMPORT_DESCRIPTION,
  PLAN_IMPORT_TOOL_NAME,
  PLAN_RECONCILE_TOOL_NAME,
  planImportSchema,
  planReconcileSchema,
  registerPlanImportTools,
} from './plan-import-tools.js'
import {
  formatPlanImportSummary,
  planFolderName,
} from '@876/projects/planning-folder'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import type { Config } from './config.js'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { createClient } from './handlers.test-fixtures.js'

describe('plan.import tool', () => {
  it('has exact description and parameter descriptions from tools.md', () => {
    expect(PLAN_IMPORT_DESCRIPTION).toBe(
      'Import a planning folder into 876. plan.md, briefs, decisions and reports become a Plan with phases, Briefs, Decisions and Execution Reports. runbook.md and the files in guidance/, research/, verification/ and references/ become documents of the Plan. tools/ is skipped. Repeating an import updates what changed and never duplicates. Records edited in 876 since the last import are reported as conflicts, not overwritten. Files are never deleted. Requires projects:write.'
    )

    const shape = planImportSchema.shape
    expect(shape.project.description).toBe(
      'Project id or key that owns the Plan.'
    )
    expect(shape.files.description).toBe(
      'Every file of the folder, with paths relative to the folder (for example briefs/01-api.md).'
    )
    expect(shape.issue.description).toBe(
      "Issue the Plan's Run belongs to; created from plan.md when omitted."
    )
    expect(shape.dryRun.description).toBe(
      'Report what would be created, updated and staged without writing.'
    )
  })

  it('formats the summary with conflicts and staged items exactly per runtime-text §7', () => {
    const items = [
      {
        path: 'plan.md',
        kind: 'plan' as const,
        action: 'created' as const,
        id: 'pln_1',
      },
      {
        path: 'briefs/01.md',
        kind: 'brief' as const,
        action: 'updated' as const,
        id: 'brf_1',
      },
      {
        path: 'briefs/02.md',
        kind: 'brief' as const,
        action: 'unchanged' as const,
        id: 'brf_2',
      },
      {
        path: 'briefs/03.md',
        kind: 'brief' as const,
        action: 'conflict' as const,
        id: 'brf_3',
        reason: 'The Brief has run; create a new Brief instead.',
      },
      {
        path: 'reports/01-report.md',
        kind: 'report' as const,
        action: 'staged' as const,
        id: null,
        reason: 'No worker front matter; staged for manual review.',
      },
    ]

    const text = formatPlanImportSummary('import', items)
    expect(text).toBe(
      [
        'Imported import: 1 created, 1 updated, 1 unchanged, 1 staged, 1 conflicts.',
        'conflict: briefs/03.md: The Brief has run; create a new Brief instead.',
        'staged: reports/01-report.md: No worker front matter; staged for manual review.',
      ].join('\n')
    )
  })

  it('names the folder after the plan heading so different plans never share refs', () => {
    expect(
      planFolderName([
        { path: 'plan.md', content: '# Agent Delegation: v2!\n' },
      ])
    ).toBe('agent-delegation-v2')
    expect(
      planFolderName([{ path: 'plan.md', content: '# Billing Rework\n' }])
    ).toBe('billing-rework')
    expect(planFolderName([{ path: 'plan.md', content: 'no heading' }])).toBe(
      'import'
    )
  })

  it('prints parser problems after the summary lines', () => {
    expect(
      formatPlanImportSummary(
        'plan',
        [{ path: 'plan.md', action: 'created' }],
        [
          {
            path: 'briefs/x.md',
            message: 'Child brief has no parent phase brief.',
          },
        ]
      )
    ).toBe(
      [
        'Imported plan: 1 created, 0 updated, 0 unchanged, 0 staged, 0 conflicts.',
        'problem: briefs/x.md: Child brief has no parent phase brief.',
      ].join('\n')
    )
  })

  it('registers tool and executes handler calling planImports.create with the plan folder', async () => {
    const registeredTools: Record<
      string,
      {
        definition: unknown
        handler: (args: unknown) => Promise<{
          content: Array<{ text: string }>
          structuredContent: { items: unknown[] }
        }>
      }
    > = {}
    const mockServer = {
      registerTool: vi.fn((name, def, handler) => {
        registeredTools[name] = { definition: def, handler }
      }),
    } as unknown as McpServer

    const mockCreate = vi.fn().mockResolvedValue({
      data: {
        planId: 'pln_100',
        runId: 'run_200',
        issueId: 'iss_300',
        items: [
          {
            path: 'plan.md',
            kind: 'plan',
            action: 'created',
            id: 'pln_100',
          },
        ],
        problems: [],
        documents: {
          created: 2,
          updated: 1,
          unchanged: 3,
          notUploaded: [
            { path: 'references/image.png', reason: 'Unsupported file.' },
          ],
        },
        skippedTools: 4,
      },
      error: null,
    })

    const mockClient = {
      projects: {
        list: vi.fn().mockResolvedValue({
          data: { data: [{ id: 'prj_1', key: 'TEST' }] },
          error: null,
        }),
      },
      delivery: {
        planImports: {
          create: mockCreate,
        },
      },
    } as unknown as ProjectsOperatorClient

    const config: Config = {
      organizationId: 'org_1',
      sessionExecutionId: 'agex_1',
      scope: 'projects:write',
      profiles: ['orchestrator'],
    } as unknown as Config

    registerPlanImportTools(mockServer, mockClient, config)

    expect(mockServer.registerTool).toHaveBeenCalledWith(
      PLAN_IMPORT_TOOL_NAME,
      expect.objectContaining({
        description: PLAN_IMPORT_DESCRIPTION,
      }),
      expect.any(Function)
    )

    const handler = registeredTools[PLAN_IMPORT_TOOL_NAME]?.handler
    expect(handler).toBeDefined()

    const result = await handler({
      project: 'TEST',
      files: [{ path: 'plan.md', content: '# My Plan' }],
    })

    expect(mockCreate).toHaveBeenCalledWith('org_1', 'prj_1', {
      folder: 'my-plan',
      files: [{ path: 'plan.md', content: '# My Plan' }],
      issue: undefined,
      dryRun: undefined,
    })

    expect(result.content[0].text).toBe(
      [
        'Imported my-plan: 1 created, 0 updated, 0 unchanged, 0 staged, 0 conflicts.',
        'Documents: 2 new, 1 updated, 3 unchanged.',
        'Skipped: 4 files under tools/.',
        'Not uploaded: references/image.png. Unsupported file.',
      ].join('\n')
    )
    expect(result.structuredContent.items).toHaveLength(1)

    const warningData = {
      ...(await mockCreate.mock.results[0].value).data,
      missingSections: [
        { document: 'plan.md', missingSections: ['Current evidence'] },
        { document: 'briefs/01-work.md', missingSections: ['Scope'] },
      ],
    }
    const { client: sdkClient, fetchMock } = createClient()
    fetchMock.mockResolvedValueOnce(
      Response.json({ data: warningData, error: null })
    )
    mockCreate.mockImplementationOnce(sdkClient.delivery.planImports.create)
    const warned = await handler({
      project: 'TEST',
      files: [{ path: 'plan.md', content: '# My Plan' }],
    })
    expect(warned.content[0].text).toContain(
      'Missing sections in plan.md: Current evidence. Saved. Add them so someone without your context can do the work.\nMissing sections in briefs/01-work.md: Scope. Saved. Add them so someone without your context can do the work.'
    )
    expect(warned.structuredContent).toMatchObject({
      missingSections: warningData.missingSections,
    })
    expect(fetchMock).toHaveBeenCalledOnce()

    // A different plan in the same project gets its own folder; issue and dryRun pass through.
    await handler({
      project: 'TEST',
      files: [{ path: 'plan.md', content: '# Other Plan' }],
      issue: 'iss_9',
      dryRun: true,
    })
    expect(mockCreate).toHaveBeenLastCalledWith('org_1', 'prj_1', {
      folder: 'other-plan',
      files: [{ path: 'plan.md', content: '# Other Plan' }],
      issue: 'iss_9',
      dryRun: true,
    })
  })

  it('refuses without the write scope and never calls the API', async () => {
    const registered: Record<string, (args: unknown) => Promise<unknown>> = {}
    const server = {
      registerTool: vi.fn((name, _def, handler) => {
        registered[name] = handler
      }),
    } as unknown as McpServer
    const create = vi.fn()
    registerPlanImportTools(
      server,
      {
        delivery: { planImports: { create } },
      } as unknown as ProjectsOperatorClient,
      {
        organizationId: 'org_1',
        scopes: ['projects:read'],
        profiles: ['orchestrator'],
      } as unknown as Config
    )
    const result = (await registered[PLAN_IMPORT_TOOL_NAME]!({
      project: 'prj_1',
      files: [{ path: 'plan.md', content: '# P' }],
    })) as { isError?: boolean }
    expect(result.isError).toBe(true)
    expect(create).not.toHaveBeenCalled()
  })

  it('declares orchestratorWrite policy with documentation.manage capability', () => {
    const policy = MCP_TOOL_POLICY[PLAN_IMPORT_TOOL_NAME]
    expect(policy).toBeDefined()
    expect(policy?.access).toBe('write')
    expect(policy?.capability).toBe('documentation.manage')
  })
})

describe('plan.reconcile tool', () => {
  it('has the same MCP_TOOL_POLICY as plan.import', () => {
    expect(MCP_TOOL_POLICY[PLAN_RECONCILE_TOOL_NAME]).toEqual(
      MCP_TOOL_POLICY[PLAN_IMPORT_TOOL_NAME]
    )
  })

  it('validates input schema with project required and optional plan, goal, dryRun, limit, cursor', () => {
    const parsed = planReconcileSchema.parse({ project: 'PROJ' })
    expect(parsed.project).toBe('PROJ')
    expect(parsed.dryRun).toBe(true)
    expect(
      planReconcileSchema.parse({
        project: 'PROJ',
        dryRun: false,
        limit: 3,
        cursor: 'imprun_3',
      })
    ).toEqual({
      project: 'PROJ',
      dryRun: false,
      limit: 3,
      cursor: 'imprun_3',
    })
    expect(
      planReconcileSchema.safeParse({ project: 'PROJ', limit: 0 }).success
    ).toBe(false)
    expect(
      planReconcileSchema.safeParse({ project: 'PROJ', limit: 101 }).success
    ).toBe(false)
    expect(
      planReconcileSchema.safeParse({ project: 'PROJ', cursor: '   ' }).success
    ).toBe(false)
    expect(
      planReconcileSchema.safeParse({ project: 'PROJ', extra: true }).success
    ).toBe(false)
  })

  it('defaults dryRun to true, forwards dryRun/limit/cursor, and returns nextCursor', async () => {
    const registered: Record<string, (args: unknown) => Promise<unknown>> = {}
    const server = {
      registerTool: vi.fn((name, _def, handler) => {
        registered[name] = handler
      }),
    } as unknown as McpServer
    const run = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          object: 'projects.plan-reconcile',
          projectId: 'prj_1',
          dryRun: true,
          changes: [
            {
              record: 'goal:ms_1',
              from: 'open',
              to: 'completed',
              reason: 'All Issues terminal.',
            },
          ],
          warnings: ['Suspected duplicate Issue PROJ-277'],
          nextCursor: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          object: 'projects.plan-reconcile',
          projectId: 'prj_1',
          dryRun: false,
          changes: [
            {
              record: 'run:imprun_3',
              from: 'implementing',
              to: 'completed',
              reason: 'Linked Issue PROJ-10 is completed.',
            },
          ],
          warnings: [],
          nextCursor: 'imprun_3',
        },
        error: null,
      })
    registerPlanImportTools(
      server,
      {
        projects: {
          list: vi.fn().mockResolvedValue({
            data: { data: [{ id: 'prj_1', key: 'PROJ' }], has_more: false },
            error: null,
          }),
        },
        delivery: { planImports: { create: vi.fn() }, planReconcile: { run } },
      } as unknown as ProjectsOperatorClient,
      {
        organizationId: 'org_1',
        scopes: ['projects:write'],
        profiles: ['orchestrator'],
      } as unknown as Config
    )

    const preview = (await registered[PLAN_RECONCILE_TOOL_NAME]!({
      project: 'PROJ',
      plan: 'wpg_1',
    })) as {
      content: Array<{ text: string }>
      structuredContent: { nextCursor: string | null }
      isError?: boolean
    }
    expect(preview.isError).not.toBe(true)
    expect(run).toHaveBeenCalledWith('org_1', 'prj_1', {
      plan: 'wpg_1',
      dryRun: true,
    })
    expect(preview.content[0]!.text).toContain(
      'Reconcile preview: 1 change(s), 1 warning(s).'
    )
    expect(preview.content[0]!.text).toContain('goal:ms_1: open -> completed')
    expect(preview.content[0]!.text).toContain(
      'Warning: Suspected duplicate Issue PROJ-277'
    )
    expect(preview.content[0]!.text).not.toContain('More: call again')
    expect(preview.structuredContent.nextCursor).toBeNull()

    const batch = (await registered[PLAN_RECONCILE_TOOL_NAME]!({
      project: 'PROJ',
      goal: 'goal-1',
      dryRun: false,
      limit: 3,
      cursor: 'imprun_0',
    })) as {
      content: Array<{ text: string }>
      structuredContent: { nextCursor: string | null }
      isError?: boolean
    }
    expect(batch.isError).not.toBe(true)
    expect(run).toHaveBeenLastCalledWith('org_1', 'prj_1', {
      goal: 'goal-1',
      dryRun: false,
      limit: 3,
      cursor: 'imprun_0',
    })
    expect(batch.structuredContent.nextCursor).toBe('imprun_3')
    expect(batch.content[0]!.text).toContain(
      'More: call again with cursor "imprun_3".'
    )
  })
})

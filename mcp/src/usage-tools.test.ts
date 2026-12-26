import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import {
  USAGE_SUMMARY_DESCRIPTION,
  USAGE_SUMMARY_TOOL_NAME,
  formatUsageSummary,
  registerUsageTools,
  usageSummaryInputSchema,
} from './usage-tools.js'

describe('usage.summary tool', () => {
  it('has exact description and parameter descriptions from tools.md', () => {
    expect(USAGE_SUMMARY_DESCRIPTION).toBe(
      'Show token use and cost, grouped by day, model, harness, project, user or Run, and the latest subscription limit readings per harness. Costs may be reported or estimated at public model prices and are not your bill. Use it to plan how many workers to run and on which models.'
    )

    const shape = usageSummaryInputSchema.shape
    expect(shape.since.description).toBe('Start date, YYYY-MM-DD.')
    expect(shape.until.description).toBe(
      'End date, YYYY-MM-DD; defaults to today.'
    )
    expect(shape.groupBy.description).toBe(
      'day, model, harness, project, user or run; defaults to model.'
    )
    expect(shape.project.description).toBe('Only this project.')
    expect(shape.run.description).toBe('Only this Run.')
  })

  it('formats token estimates and limits grouped by account', () => {
    const resetsAt = Math.floor(Date.parse('2026-04-20T14:30:00Z') / 1000)
    const claudeWindow = {
      harnessKey: 'claude-code',
      accountRef: 'ref_claude_1',
      bucket: 'claude',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scope: 'account',
      rawId: null,
      scopeModel: 'claude-sonnet-4-5',
      unit: 'percent',
      used: 64,
      limit: 100,
      usedPercent: 64,
      state: 'available' as const,
      provenance: 'reported' as const,
      confidence: 'high' as const,
      resetsAt,
      resetsIn: 3600,
      observedAt: resetsAt - 3600,
      observedOnMachineId: 'mach_1',
    }
    const openRouterWindow = {
      harnessKey: 'openrouter',
      accountRef: 'ref_or_1',
      bucket: 'openrouter',
      windowKind: 'balance',
      windowMinutes: null,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'usd',
      used: 12.5,
      limit: 50,
      usedPercent: 25,
      state: 'available' as const,
      provenance: 'reader' as const,
      confidence: 'high' as const,
      resetsAt: null,
      resetsIn: null,
      observedAt: resetsAt - 600,
      observedOnMachineId: 'mach_1',
    }
    const text = formatUsageSummary({
      since: '2026-04-01',
      until: '2026-04-17',
      groupBy: 'model',
      groups: [
        {
          key: 'claude-sonnet-4-5',
          inputTokens: 120000,
          cachedInputTokens: 30000,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          completeness: 'complete' as const,
          incompleteReasons: [],
          incompleteExecutions: 0,
          outputTokens: 15000,
          reasoningTokens: 0,
          cost: 0.504,
          costBasis: 'api-equivalent',
          currency: 'USD',
          unpricedObservations: 0,
          cacheHitRate: 0.25,
          cacheSavings: null,
        },
        {
          key: 'custom-unpriced',
          inputTokens: 5000,
          cachedInputTokens: 0,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          completeness: 'complete' as const,
          incompleteReasons: [],
          incompleteExecutions: 0,
          outputTokens: 1000,
          reasoningTokens: 0,
          cost: null,
          costBasis: 'unknown',
          currency: null,
          unpricedObservations: 1,
          cacheHitRate: 0,
          cacheSavings: null,
        },
      ],
      limits: [
        {
          accountRef: 'ref_claude_1',
          label: 'Claude Personal',
          providerKey: 'anthropic',
          kind: 'subscription',
          status: 'active',
          tightestWindow: claudeWindow,
          windows: [claudeWindow],
        },
        {
          accountRef: 'ref_or_1',
          label: 'OpenRouter Team',
          providerKey: 'openrouter',
          kind: 'api',
          status: 'active',
          tightestWindow: openRouterWindow,
          windows: [openRouterWindow],
        },
      ],
    }, resetsAt - 300)

    expect(text).toBe(
      [
        'Usage 2026-04-01 to 2026-04-17 by model (reported or estimated costs, not a bill):',
        '- claude-sonnet-4-5: 120000 in / 15000 out tokens (30000 cached), 0.50 USD (api-equivalent)',
        '- custom-unpriced: 5000 in / 1000 out tokens (0 cached), cost unknown, excludes 1 unpriced',
        'Limits:',
        '- Claude Personal (anthropic, subscription, active; tightest weekly (64% used, resets in 1h, 2026-04-20T13:30:00.000Z (55m ago, stale))):',
        '  - claude-code claude/weekly (claude-sonnet-4-5): available, 64% used, resets 2026-04-20 14:30 UTC (reported, high), 2026-04-20T13:30:00.000Z (55m ago, stale)',
        '- OpenRouter Team (openrouter, api, active; tightest balance ($12.50 of $50.00, 2026-04-20T14:20:00.000Z (5m ago))):',
        '  - openrouter openrouter/balance: available, $12.50 of $50.00 (reader, high), 2026-04-20T14:20:00.000Z (5m ago)',
      ].join('\n')
    )
  })

  it('registers tool and executes handler calling delivery.usage.summary', async () => {
    const registeredTools: Record<
      string,
      {
        definition: unknown
        handler: (args: unknown) => Promise<{
          content: Array<{ text: string }>
          structuredContent: unknown
        }>
      }
    > = {}
    const mockServer = {
      registerTool: vi.fn((name, def, handler) => {
        registeredTools[name] = { definition: def, handler }
      }),
    } as unknown as McpServer

    const summaryData = {
      since: '2026-04-01',
      until: '2026-04-17',
      groupBy: 'model' as const,
      groups: [
        {
          key: 'claude-sonnet-4-5',
          inputTokens: 1000,
          cachedInputTokens: 200,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          completeness: 'complete' as const,
          incompleteReasons: [],
          incompleteExecutions: 0,
          outputTokens: 300,
          reasoningTokens: 0,
          cost: 1.25,
          costBasis: 'reported',
          currency: 'USD',
          unpricedObservations: 0,
          cacheHitRate: 0.2,
          cacheSavings: null,
        },
      ],
      limits: [],
    }
    const mockSummary = vi.fn().mockResolvedValue({
      data: summaryData,
      error: null,
    })

    const mockClient = {
      delivery: {
        usage: {
          summary: mockSummary,
        },
      },
    } as unknown as ProjectsOperatorClient

    const config = {
      organizationId: 'org_1',
      sessionExecutionId: 'agex_1',
      scope: 'projects:read',
      profiles: ['orchestrator'],
    } as unknown as Config

    registerUsageTools(mockServer, mockClient, config)

    const handler = registeredTools[USAGE_SUMMARY_TOOL_NAME]?.handler
    expect(handler).toBeDefined()

    const res = await handler!({
      since: '2026-04-01',
      until: '2026-04-17',
      project: 'prj_1',
      run: 'run_1',
    })

    expect(mockSummary).toHaveBeenCalledWith('org_1', {
      since: '2026-04-01',
      until: '2026-04-17',
      groupBy: 'model',
      projectId: 'prj_1',
      runId: 'run_1',
    })
    expect(res.content[0]?.text).toBe(
      [
        'Usage 2026-04-01 to 2026-04-17 by model (reported or estimated costs, not a bill):',
        '- claude-sonnet-4-5: 1000 in / 300 out tokens (200 cached), 1.25 USD (reported)',
      ].join('\n')
    )
  })

  it('has the read policy in MCP_TOOL_POLICY', () => {
    expect(MCP_TOOL_POLICY[USAGE_SUMMARY_TOOL_NAME]).toEqual({
      access: 'read',
      capability: 'projects.read',
      roles: ['orchestrator'],
    })
  })
})

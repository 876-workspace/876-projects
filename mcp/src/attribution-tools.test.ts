import { describe, expect, it, vi } from 'vitest'
import {
  formatAttributionByPath,
  formatAttributionByExecution,
  type AttributionPathItem,
  type ExecutionAttributionResult,
} from './format.js'
import { runsCreateSchema, codeAttributionGetSchema } from './schemas.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { handleCodeAttributionGet } from './handlers.js'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'

describe('Attribution formatters (runtime-text §11)', () => {
  const timestamp = 1794234600 // 2026-11-09 14:30:00 UTC

  it('formats an execution item with Brief, effort and commits', () => {
    const item: AttributionPathItem = {
      kind: 'execution',
      observedAt: timestamp,
      status: 'modified',
      path: 'src/main.ts',
      execution: {
        id: 'agex_1',
        role: 'implementer',
        harnessKey: 'claude',
        modelKey: 'claude-sonnet-4-6',
        reasoningEffort: 'high',
        briefId: 'brf_1',
        runId: 'imprun_1',
      },
      brief: {
        id: 'brf_1',
        key: '09c',
        title: 'Attribution MCP',
      },
      run: {
        id: 'imprun_1',
        title: 'Preferences and planning records',
      },
      commits: [
        { sha: 'abcdef123456789', committedAt: timestamp + 100 },
        { sha: '123456789abcdef', committedAt: timestamp + 200 },
      ],
    }

    const output = formatAttributionByPath('src/main.ts', [item])
    expect(output).toBe(
      '2026-11-09 14:30 claude/claude-sonnet-4-6 (high) on Brief 09c in Run "Preferences and planning records": modified src/main.ts → commits abcdef1, 1234567'
    )
  })

  it('formats an item with unknown model and no Brief', () => {
    const item: AttributionPathItem = {
      kind: 'execution',
      observedAt: timestamp,
      status: 'added',
      path: 'src/unknown.ts',
      execution: {
        id: 'agex_2',
        role: 'implementer',
        harnessKey: 'claude',
        modelKey: null,
        reasoningEffort: null,
        briefId: null,
        runId: 'imprun_1',
      },
      brief: null,
      run: {
        id: 'imprun_1',
        title: 'Preferences and planning records',
      },
    }

    const output = formatAttributionByPath('src/unknown.ts', [item])
    expect(output).toBe(
      '2026-11-09 14:30 claude/unknown in Run "Preferences and planning records": added src/unknown.ts'
    )
  })

  it('formats a commit-only item', () => {
    const item: AttributionPathItem = {
      kind: 'commit',
      observedAt: timestamp,
      status: 'modified',
      path: 'src/main.ts',
      commit: {
        sha: '9876543210fedcba',
        committedAt: timestamp,
      },
      run: {
        id: 'imprun_1',
        title: 'Preferences and planning records',
      },
    }

    const output = formatAttributionByPath('src/main.ts', [item])
    expect(output).toBe(
      '2026-11-09 14:30 commit 9876543 in Run "Preferences and planning records": modified src/main.ts'
    )
  })

  it('formats the empty case', () => {
    const output = formatAttributionByPath('src/main.ts', [])
    expect(output).toBe('No recorded agent changes for src/main.ts.')
  })

  it('formats the execution form with truncation', () => {
    const execResult: ExecutionAttributionResult = {
      execution: {
        id: 'agex_1',
        role: 'implementer',
        harnessKey: 'claude',
        modelKey: 'claude-sonnet-4-6',
        reasoningEffort: 'high',
        briefId: 'brf_1',
        runId: 'imprun_1',
      },
      truncated: true,
      paths: [
        { path: 'src/a.ts', status: 'modified' },
        { path: 'src/b.ts', status: 'added' },
      ],
      commits: [{ sha: 'abcdef123456789', committedAt: timestamp }],
    }

    const output = formatAttributionByExecution(execResult)
    expect(output).toBe(
      'claude/claude-sonnet-4-6 (high) changed 2 files (list truncated):\n- modified src/a.ts\n- added src/b.ts\nCommits: abcdef1'
    )
  })
})

describe('Descriptions match tools.md §Phase 09', () => {
  it('runs_create title description matches tools.md', () => {
    const titleProp = runsCreateSchema.shape.title
    expect(titleProp.description).toBe(
      'What the Run delivers, in plain words; shown wherever the Run appears.'
    )
  })

  it('code_attribution_get schema parameters match tools.md', () => {
    const shape = (
      codeAttributionGetSchema as unknown as {
        shape: Record<string, { description?: string }>
      }
    ).shape
    expect(shape.repository?.description).toBe(
      'Repository id; required with path.'
    )
    expect(shape.path?.description).toBe(
      'File path relative to the repository root.'
    )
    expect(shape.execution?.description).toBe('Execution id.')
    expect(shape.limit?.description).toBe('Maximum entries; default 50.')
  })

  it('tool policy matches requirements', () => {
    expect(MCP_TOOL_POLICY.code_attribution_get?.profiles).toContain('agent')
    expect(MCP_TOOL_POLICY.code_attribution_get?.profiles).toContain(
      'orchestrator'
    )
    expect(MCP_TOOL_POLICY.code_attribution_get?.capability).toBe('issue.read')
  })
})

describe('handleCodeAttributionGet', () => {
  const config = { organizationId: 'org_1' } as Config

  it('calls attribution.get by execution and formats result', async () => {
    const mockClient = {
      delivery: {
        attribution: {
          get: vi.fn().mockResolvedValue({
            data: {
              execution: {
                id: 'agex_1',
                role: 'implementer',
                harnessKey: 'claude',
                modelKey: 'claude-sonnet-4-6',
                reasoningEffort: null,
                briefId: null,
                runId: 'imprun_1',
              },
              truncated: false,
              paths: [{ path: 'src/x.ts', status: 'modified' }],
              commits: [],
            },
            error: null,
          }),
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleCodeAttributionGet(mockClient, config, {
      execution: 'agex_1',
    })

    expect(mockClient.delivery.attribution.get).toHaveBeenCalledWith('org_1', {
      executionId: 'agex_1',
    })
    expect(result.content[0]?.type).toBe('text')
    expect((result.content[0] as { text: string }).text).toBe(
      'claude/claude-sonnet-4-6 changed 1 files:\n- modified src/x.ts'
    )
  })

  it('calls attribution.get by path and formats result', async () => {
    const mockClient = {
      delivery: {
        attribution: {
          get: vi.fn().mockResolvedValue({
            data: {
              items: [],
            },
            error: null,
          }),
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleCodeAttributionGet(mockClient, config, {
      repository: 'repo_1',
      path: 'src/x.ts',
    })

    expect(mockClient.delivery.attribution.get).toHaveBeenCalledWith('org_1', {
      repositoryId: 'repo_1',
      path: 'src/x.ts',
    })
    expect(result.content[0]?.type).toBe('text')
    expect((result.content[0] as { text: string }).text).toBe(
      'No recorded agent changes for src/x.ts.'
    )
  })

  it('rejects invalid arguments', async () => {
    const mockClient = {
      delivery: { attribution: { get: vi.fn() } },
    } as unknown as ProjectsOperatorClient

    const res1 = await handleCodeAttributionGet(mockClient, config, {})
    expect(res1.isError).toBe(true)

    const res2 = await handleCodeAttributionGet(mockClient, config, {
      repository: 'repo_1',
    })
    expect(res2.isError).toBe(true)

    const res3 = await handleCodeAttributionGet(mockClient, config, {
      path: 'src/x.ts',
    })
    expect(res3.isError).toBe(true)

    const res4 = await handleCodeAttributionGet(mockClient, config, {
      execution: 'exec_1',
      repository: 'repo_1',
      path: 'src/x.ts',
    })
    expect(res4.isError).toBe(true)
  })
})

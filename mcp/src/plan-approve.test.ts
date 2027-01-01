import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { registerPlanningTools } from './planning-tools.js'

function approveTool(config: Partial<Config>) {
  const registered: Record<string, (args: unknown) => Promise<unknown>> = {}
  const record = vi.fn().mockResolvedValue({
    data: null,
    error: { code: 'projects/plan-approval-refused', message: 'Refused.' },
  })
  registerPlanningTools(
    {
      registerTool: vi.fn((name, _definition, handler) => {
        registered[name] = handler
      }),
    } as unknown as McpServer,
    {
      delivery: { approvals: { record } },
    } as unknown as ProjectsOperatorClient,
    {
      organizationId: 'org_1',
      scopes: ['projects:write'],
      ...config,
    } as unknown as Config
  )
  return {
    record,
    call: () =>
      registered['plan.approve']!({ plan: 'wpg_1', statement: 'approved' }),
  }
}

describe('plan.approve tool', () => {
  it.each([
    ['a delegated principal', { principal: { role: 'orchestrator' } }],
    ['a delegation token', { delegationToken: 'pjdt_worker' }],
  ])('records nothing for %s', async (_name, config) => {
    const tool = approveTool(config as Partial<Config>)
    const result = (await tool.call()) as { isError?: boolean }
    expect(result.isError).toBe(true)
    expect(tool.record).not.toHaveBeenCalled()
  })

  it('sends the words and nothing that names a person or covers merges', async () => {
    const tool = approveTool({})
    await tool.call()
    expect(tool.record).toHaveBeenCalledWith(
      'org_1',
      { planId: 'wpg_1' },
      { statement: 'approved' }
    )
  })
})

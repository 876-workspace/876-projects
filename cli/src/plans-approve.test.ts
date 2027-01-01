import { describe, expect, it, vi } from 'vitest'
import type { DelegationApi } from './daemon/delegations.js'
import { plansApproveCommand } from './plans.js'

function setup(env: Record<string, string> = {}) {
  const record = vi.fn().mockResolvedValue({
    data: {
      approval: { recordedByExecutionId: 'agex_orchestrator' },
      accepted: [{ id: 'impdec_1', displayId: '#0001', title: 'Store' }],
      stayed: [],
      unchanged: false,
    },
    error: null,
  })
  const apiFor = vi.fn(
    async () =>
      ({
        organizationId: 'org_1',
        projects: { delivery: { approvals: { record } } },
      }) as unknown as DelegationApi
  )
  const lines: string[] = []
  return {
    record,
    apiFor,
    lines,
    run: (args: string[]) =>
      plansApproveCommand(args, {
        cwd: '/tmp',
        env,
        sessionId: 'agex_orchestrator',
        apiFor,
        print: (line) => lines.push(line),
      }),
  }
}

describe('eight76 plans approve', () => {
  it.each([
    'PROJECTS_DELEGATION_TOKEN',
    'PROJECTS_BRIEF_ID',
    'PROJECTS_PARENT_EXECUTION_ID',
  ])('records nothing in a shell that has %s', async (name) => {
    const cli = setup({ [name]: 'set' })
    expect(await cli.run(['wpg_1', '--said', 'approved'])).toBe(1)
    expect(cli.apiFor).not.toHaveBeenCalled()
    expect(cli.lines.join('\n')).toContain('page of the Plan')
  })

  it('records the words as its own session, leaving the named numbers out', async () => {
    const cli = setup()
    expect(
      await cli.run(['wpg_1', '--said', 'approved, go', '--except', '3', '4'])
    ).toBe(0)
    expect(cli.apiFor).toHaveBeenCalledWith('agex_orchestrator')
    expect(cli.record).toHaveBeenCalledWith(
      'org_1',
      { planId: 'wpg_1' },
      { statement: 'approved, go', except: [3, 4] }
    )
  })

  it('records nothing without the words of the person', async () => {
    const cli = setup()
    expect(await cli.run(['wpg_1'])).toBe(1)
    expect(cli.record).not.toHaveBeenCalled()
  })
})

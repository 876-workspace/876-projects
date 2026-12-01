import { describe, expect, it, vi } from 'vitest'

import { registerClaimTools } from './claim-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  content?: { text: string }[]
  structuredContent?: Record<string, unknown>
}>

function setup(result: unknown, config: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const claimOrCreate = vi.fn(async () => result)
  registerClaimTools(
    {
      registerTool: (name: string, _def: unknown, cb: Handler) => {
        handlers.set(name, cb)
      },
    } as never,
    { agentSessions: { claimOrCreate } } as never,
    { organizationId: 'org_1', role: 'orchestrator', ...config } as never
  )
  return { handler: handlers.get('issue.claim_or_create')!, claimOrCreate, handlers }
}
const created = {
  data: { outcome: 'created', issue: { id: 'iss_1', identifier: 'PROJ-9' }, claimId: 'iclm_1', line: 'created and claimed PROJ-9' },
  error: null,
}

describe('issue.claim_or_create', () => {
  it('registers one action on the issue resource and follows the issue write policy', () => {
    const { handlers } = setup(created)
    expect([...handlers.keys()]).toEqual(['issue.claim_or_create'])
    expect(MCP_TOOL_POLICY['issue.claim_or_create']).toMatchObject({ access: 'write', capability: 'issue.create' })
  })

  it('sends a df1 fingerprint as is, with the session from the call', async () => {
    const { handler, claimOrCreate } = setup(created)
    const result = await handler({ project: 'PROJ', fingerprint: 'df1:0123456789ab', title: 'T', evidence: 'saw it', scope: ['sdk/**'], session: 'ex_me' })
    expect(result.isError).toBeUndefined()
    expect(claimOrCreate).toHaveBeenCalledWith('org_1', expect.objectContaining({ sessionId: 'ex_me', projectKey: 'PROJ', fingerprint: 'df1:0123456789ab', scope: ['sdk/**'] }))
    expect(result.content?.[0]?.text).toContain('created and claimed PROJ-9')
  })

  it('fingerprints failure text with the shared function, so MCP and CLI agree', async () => {
    const { handler, claimOrCreate } = setup(created)
    await handler({ project: 'PROJ', fingerprint: '/root/p/876/apps/api/src/a.ts(10,5): error TS2345: bad', repository: 'git@github.com:acme/repo.git', title: 'T', evidence: 'e', session: 's' })
    await handler({ project: 'PROJ', fingerprint: '/Users/jo/876/apps/api/src/a.ts(99,1): error TS2345: bad', repository: 'https://github.com/acme/repo', title: 'T', evidence: 'e', session: 's' })
    const [first, second] = claimOrCreate.mock.calls.map((call) => (call as any)[1].fingerprint)
    expect(first).toMatch(/^df1:[0-9a-f]{12}$/)
    expect(first).toBe(second)
  })

  it('needs a repository for failure text and a session', async () => {
    const { handler, claimOrCreate } = setup(created)
    delete process.env.PROJECTS_EXECUTION_ID
    expect((await handler({ project: 'P', fingerprint: 'df1:0123456789ab', title: 'T', evidence: 'e' })).isError).toBe(true)
    expect((await handler({ project: 'P', fingerprint: 'some error text', title: 'T', evidence: 'e', session: 's' })).isError).toBe(true)
    expect(claimOrCreate).not.toHaveBeenCalled()
  })

  it('returns the ISSUE_CLAIMED refusal as a tool error', async () => {
    const { handler } = setup({ data: null, error: { code: 'ISSUE_CLAIMED', message: 'claimed by codex' } })
    const result = await handler({ project: 'P', fingerprint: 'df1:0123456789ab', title: 'T', evidence: 'e', session: 's' })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.structuredContent)).toContain('ISSUE_CLAIMED')
  })
})

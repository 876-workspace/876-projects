import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport, McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'

import {
  issueClaimOrCreateSchema,
  registerClaimTools,
} from './claim-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  content?: { text: string }[]
  structuredContent?: Record<string, unknown>
}>
type ToolDef = {
  inputSchema?: unknown
  outputSchema?: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }
}

function setup(result: unknown, config: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const defs = new Map<string, ToolDef>()
  const claimOrCreate = vi.fn(async () => result)
  registerClaimTools(
    {
      registerTool: (name: string, def: ToolDef, cb: Handler) => {
        defs.set(name, def)
        handlers.set(name, cb)
      },
    } as never,
    { agentSessions: { claimOrCreate } } as never,
    { organizationId: 'org_1', role: 'orchestrator', ...config } as never
  )
  return {
    handler: handlers.get('issue.claim_or_create')!,
    def: defs.get('issue.claim_or_create')!,
    claimOrCreate,
    handlers,
  }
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

  it('requires finding with the exact description and no default or alias', () => {
    expect(issueClaimOrCreateSchema.shape.finding.description).toBe(
      'owned_defect: evidence shows a defect in software the Project owns. operational: a host, quota, network, provider, install or session failure. unverified: the cause is not confirmed. Only owned_defect creates a new Issue.'
    )
    expect(
      issueClaimOrCreateSchema.safeParse({
        project: 'PROJ',
        fingerprint: 'df1:0123456789ab',
        title: 'T',
        evidence: 'e',
      }).success
    ).toBe(false)
    expect(
      issueClaimOrCreateSchema.safeParse({
        project: 'PROJ',
        fingerprint: 'df1:0123456789ab',
        title: 'T',
        finding: 'owned-defect',
        evidence: 'e',
      }).success
    ).toBe(false)
  })

  it('sends a df1 fingerprint and finding as is, with the session from the call', async () => {
    const { handler, def, claimOrCreate } = setup(created)
    const result = await handler({ project: 'PROJ', fingerprint: 'df1:0123456789ab', title: 'T', finding: 'owned_defect', evidence: 'saw it', scope: ['sdk/**'], session: 'ex_me' })
    expect(result.isError).toBeUndefined()
    expect(claimOrCreate).toHaveBeenCalledWith('org_1', expect.objectContaining({ sessionId: 'ex_me', projectKey: 'PROJ', fingerprint: 'df1:0123456789ab', finding: 'owned_defect', scope: ['sdk/**'] }))
    expect(result.content?.[0]?.text).toContain('created and claimed PROJ-9')
    expect(def.outputSchema?.safeParse(result.structuredContent).success).toBe(true)
  })

  it('fingerprints failure text with the shared function, so MCP and CLI agree', async () => {
    const { handler, claimOrCreate } = setup(created)
    await handler({ project: 'PROJ', fingerprint: '/root/p/876/apps/api/src/a.ts(10,5): error TS2345: bad', repository: 'git@github.com:acme/repo.git', title: 'T', finding: 'owned_defect', evidence: 'e', session: 's' })
    await handler({ project: 'PROJ', fingerprint: '/Users/jo/876/apps/api/src/a.ts(99,1): error TS2345: bad', repository: 'https://github.com/acme/repo', title: 'T', finding: 'owned_defect', evidence: 'e', session: 's' })
    const [first, second] = claimOrCreate.mock.calls.map((call) => (call as any)[1].fingerprint)
    expect(first).toMatch(/^df1:[0-9a-f]{12}$/)
    expect(first).toBe(second)
  })

  it('returns not_recorded as success with line and fingerprint in parentheses', async () => {
    const line =
      'No Issue created: an operational failure is not a product defect. Record it in your Execution Report or as a blocker on your Run, and continue your work.'
    const { handler, def, claimOrCreate } = setup({
      data: { outcome: 'not_recorded', issue: null, claimId: null, line },
      error: null,
    })
    const result = await handler({
      project: 'PROJ',
      fingerprint: 'df1:0123456789ab',
      title: 'EACCES on /dev/null',
      finding: 'operational',
      evidence: 'EACCES opening /dev/null',
      session: 'ex_me',
    })
    expect(result.isError).toBeUndefined()
    expect(claimOrCreate).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ finding: 'operational' })
    )
    expect(result.content?.[0]?.text).toBe(`${line} (df1:0123456789ab)`)
    expect(result.structuredContent).toEqual({
      outcome: 'not_recorded',
      issue: null,
      claimId: null,
      line,
    })
    expect(def.outputSchema?.safeParse(result.structuredContent).success).toBe(true)
  })

  it('needs a repository for failure text and a session', async () => {
    const { handler, claimOrCreate } = setup(created)
    delete process.env.PROJECTS_EXECUTION_ID
    expect((await handler({ project: 'P', fingerprint: 'df1:0123456789ab', title: 'T', finding: 'owned_defect', evidence: 'e' })).isError).toBe(true)
    expect((await handler({ project: 'P', fingerprint: 'some error text', title: 'T', finding: 'owned_defect', evidence: 'e', session: 's' })).isError).toBe(true)
    expect(claimOrCreate).not.toHaveBeenCalled()
  })

  it('returns the ISSUE_CLAIMED refusal as a tool error', async () => {
    const { handler } = setup({ data: null, error: { code: 'ISSUE_CLAIMED', message: 'claimed by codex' } })
    const result = await handler({ project: 'P', fingerprint: 'df1:0123456789ab', title: 'T', finding: 'owned_defect', evidence: 'e', session: 's' })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.structuredContent)).toContain('ISSUE_CLAIMED')
  })
})

describe('issue.claim_or_create on a real MCP server', () => {
  it('lists an object output schema and returns not_recorded as success', async () => {
    const line = 'No Issue created: the cause is not confirmed.'
    const server = new McpServer({ name: 'test', version: '0.0.0' })
    registerClaimTools(
      server,
      {
        agentSessions: {
          claimOrCreate: vi.fn(async () => ({
            data: { outcome: 'not_recorded', issue: null, claimId: null, line },
            error: null,
          })),
        },
      } as never,
      { organizationId: 'org_1', role: 'orchestrator' } as never
    )
    const client = new Client({ name: 'test', version: '0.0.0' })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    try {
      const { tools } = await client.listTools()
      const tool = tools.find((item) => item.name === 'issue.claim_or_create')
      expect(tool?.outputSchema?.type).toBe('object')
      const result = await client.callTool({
        name: 'issue.claim_or_create',
        arguments: {
          project: 'PROJ',
          fingerprint: 'df1:0123456789ab',
          title: 'Unexplained failure',
          finding: 'unverified',
          evidence: 'vitest exited 1',
          session: 'ex_me',
        },
      })
      expect(result.isError).toBeFalsy()
      expect(result.structuredContent).toEqual({
        outcome: 'not_recorded',
        issue: null,
        claimId: null,
        line,
      })
    } finally {
      await client.close()
      await server.close()
    }
  })
})

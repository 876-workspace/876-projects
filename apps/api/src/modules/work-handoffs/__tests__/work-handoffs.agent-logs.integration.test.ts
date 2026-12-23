import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const captured = vi.hoisted(() => {
  process.env.LOG_LEVEL = 'trace'
  process.env.ENVIRONMENT = 'production'
  return { lines: [] as string[] }
})
vi.mock('pino', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pino')>()
  const stream = { write: (line: string) => captured.lines.push(line) }
  return {
    ...actual,
    pino: (options: object) => actual.pino(options, stream),
  }
})

const { createApp } = await import('../../../application.js')
const { disconnectDb } = await import('../../../db/index.js')
const { AGENT_ROUTES, agentClient, handOver } =
  await import('./agent-fixture.js')
const { createWorkspace } = await import('./fixture.js')
const agentRepository = await import('../work-handoffs.agent-repository.js')

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'handoff logs (real Postgres)',
  () => {
    const app = createApp()
    const agent = agentClient(app)
    const secret = 'The message of the agent'

    beforeEach(() => {
      captured.lines.length = 0
    })
    afterAll(() => disconnectDb())

    async function given() {
      const workspace = await createWorkspace()
      const plan = await workspace.createPlan(workspace.project, 'Cloud work')
      const issue = await workspace.createIssue(workspace.project, 'Records')
      const brief = await workspace.createPhaseBrief(plan, 1, 'Records', [
        issue,
      ])
      return handOver(app, workspace, [brief])
    }
    function expectClean(key: string) {
      const text = captured.lines.join('')
      expect(text).toContain('"path":"/handoff')
      expect(text).not.toContain(key)
      expect(text).not.toContain(key.slice(5))
      expect(text).not.toContain(secret)
    }
    function send(path: string, method: 'get' | 'post', key: string) {
      const body = path.endsWith('/finish')
        ? `# ${secret}`
        : { message: secret }
      return agent(method, path, { key, body })
    }

    it('hold neither the key nor what the agent sent', async () => {
      const { key } = await given()
      for (const { method, path } of AGENT_ROUTES)
        expect((await send(path, method, key)).status).toBe(200)
      expectClean(key)
    })

    it('hold neither when the request is refused', async () => {
      const key = `pjho_${'fake'.repeat(11)}`
      for (const { method, path } of AGENT_ROUTES)
        expect((await send(path, method, key)).status).toBe(401)
      const malformed = await agent('post', '/handoff/items/1/update', {
        key,
        body: `{"message":"${secret}"`,
      })
      expect(malformed.status).toBe(400)
      expect(malformed.text).not.toContain(secret)
      expectClean(key)
    })

    it('hold neither when the server fails', async () => {
      const { key } = await given()
      const fault = vi
        .spyOn(agentRepository, 'updateItem')
        .mockRejectedValue(new Error('The database is gone'))
      for (const step of ['update', 'blocked', 'finish']) {
        const response = await send(`/handoff/items/1/${step}`, 'post', key)
        expect(response.status).toBe(500)
        expect(response.text).not.toContain(secret)
      }
      fault.mockRestore()
      expect(captured.lines.join('')).toContain('unhandled_error')
      expectClean(key)
    })
  }
)

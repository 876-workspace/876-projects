import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_FEATURES } from '../feature-policy.js'
import { handleDescribe } from './describe.js'
import { connectedGateway, depsOf, extra, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

const worker = {
  principal: {
    role: 'worker' as const,
    grant: { executionId: 'exec_own' },
    capabilities: ['execution.self.read' as const],
    expiresAt: 2_000_000_000,
  },
}

const describeCall = (
  g: Awaited<ReturnType<typeof connectedGateway>>,
  args: Record<string, unknown> = {}
) => g.client.callTool({ name: 'projects_describe', arguments: args })

/** `resource — summary — read: … · write: …` lines to `resource -> actions`. */
function parseListing(text: string) {
  const out = new Map<string, string>()
  for (const line of text.split('\n')) {
    const match = /^([a-z_]+) — .* — read: (.*)$/.exec(line)
    if (match) out.set(match[1]!, match[2]!)
  }
  return out
}

describe('projects_describe', () => {
  it('lists, for a worker and an orchestrator, exactly what the policy allows', async () => {
    const full = await connectedGateway()
    const limited = await connectedGateway(worker)
    close = async () => {
      await full.close()
      await limited.close()
    }
    const orchestratorText = textOf(await describeCall(full))
    const workerText = textOf(await describeCall(limited))
    expect(orchestratorText.split('\n')[0]).toBe('describe: all')
    expect(orchestratorText).toContain(
      'Resources you may use (read: projects_read · write: projects_write):'
    )
    expect(orchestratorText).toContain(
      'Pass resource and action for an input schema.'
    )
    expect(orchestratorText).toContain('Workflows (projects_workflow): ')
    expect(orchestratorText).toContain('Operator-only (eight76 CLI): ')
    const expected = (g: typeof full) =>
      new Set(
        g.registry
          .allowedFor(g.config, DEFAULT_FEATURES)
          .filter((op) => op.route === 'read' || op.route === 'write')
          .map((op) => op.resource)
      )
    const orchestratorResources = new Set(parseListing(orchestratorText).keys())
    const workerResources = new Set(parseListing(workerText).keys())
    expect(orchestratorResources).toEqual(expected(full))
    expect(workerResources).toEqual(expected(limited))
    expect(workerResources.size).toBeLessThan(orchestratorResources.size)
    expect(workerResources.has('goal')).toBe(false)
    expect(orchestratorResources.has('goal')).toBe(true)
    // Alphabetical resources; actions in the documented order.
    const names = [...parseListing(orchestratorText).keys()]
    expect(names).toEqual([...names].sort())
    expect(parseListing(orchestratorText).get('issue')).toMatch(
      /^get, list, history,? .*· write: create, update/
    )
  })

  it('lists the actions of a resource', async () => {
    const g = await connectedGateway()
    close = g.close
    const text = textOf(await describeCall(g, { resource: 'run_step' }))
    const lines = text.split('\n')
    expect(lines[0]).toBe('describe: run_step')
    expect(lines[2]).toBe('run_step — A phase of a Run')
    expect(lines.some((l) => /^get \(read\) — /.test(l))).toBe(true)
    expect(lines.some((l) => /^delete \(destructive\) — /.test(l))).toBe(true)

    const goalText = textOf(await describeCall(g, { resource: 'goal' }))
    const goalLines = goalText.split('\n')
    expect(goalLines[0]).toBe('describe: goal')
    expect(goalLines.some((l) => /^delete \(destructive\) — /.test(l))).toBe(
      true
    )
  })

  it('returns an action input schema with no $schema key', async () => {
    const g = await connectedGateway()
    close = g.close
    const result = await describeCall(g, { resource: 'issue', action: 'get' })
    const text = textOf(result)
    expect(text.split('\n')[0]).toBe('describe: issue.get')
    expect(text).toContain('issue.get (read) — ')
    expect(text).toContain('Use: projects_read')
    expect(text).toContain('Input (JSON Schema):')
    expect(text).toContain('Example:\nnone')
    expect(text).not.toContain('$schema')
    const schema = (
      result.structuredContent as { inputSchema: { type: string } }
    ).inputSchema
    expect(schema.type).toBe('object')
    const write = textOf(
      await describeCall(g, { resource: 'issue', action: 'update' })
    )
    expect(write).toContain('Use: projects_write')
  })

  it('lists workflows and describes one', async () => {
    const g = await connectedGateway()
    close = g.close
    const list = textOf(await describeCall(g, { resource: 'workflow' }))
    expect(list).toContain('docs.check (')
    expect(list).toContain('execution.report (')
    const one = textOf(
      await describeCall(g, { resource: 'workflow', action: 'docs.check' })
    )
    expect(one).toContain('docs.check (')
    expect(one).toContain('Use: projects_workflow')
    const unknown = await describeCall(g, {
      resource: 'workflow',
      action: 'nope',
    })
    expect(unknown.isError).toBe(true)
    expect(textOf(unknown)).toContain('Unknown workflow "nope". Workflows: ')
  })

  it('describes project logo upload and removal', async () => {
    const g = await connectedGateway()
    close = g.close
    const result = await describeCall(g, {
      resource: 'project',
      action: 'update',
    })
    expect(result.structuredContent).toMatchObject({
      inputSchema: {
        properties: {
          logo: {
            anyOf: [
              {
                properties: {
                  base64: { type: 'string' },
                  contentType: {
                    enum: ['image/png', 'image/webp', 'image/svg+xml'],
                  },
                },
              },
              { type: 'null' },
            ],
          },
        },
      },
    })
  })

  it('omits an operation whose feature is off', async () => {
    const g = await connectedGateway()
    close = g.close
    const off = {
      ...depsOf(g),
      getFeatures: () => ({ ...DEFAULT_FEATURES, goals: false }),
    }
    const listing = textOf(await handleDescribe(off, {}, extra))
    expect(parseListing(listing).has('goal')).toBe(false)
    const result = await handleDescribe(
      off,
      { resource: 'goal', action: 'get' },
      extra
    )
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(
      'Unknown resource "goal". Resources you may use: '
    )
  })

  it('answers unknown and operator-only names', async () => {
    const g = await connectedGateway()
    close = g.close
    const unknownAction = await describeCall(g, {
      resource: 'issue',
      action: 'explode',
    })
    expect(textOf(unknownAction)).toContain(
      '"issue" has no action "explode". Actions: get'
    )
    const operator = await describeCall(g, {
      resource: 'agent_routing',
      action: 'get',
    })
    expect(textOf(operator)).toContain('is an operator action')
    const unknown = await describeCall(g, { resource: 'nothing' })
    expect(textOf(unknown)).toContain(
      'Unknown resource "nothing". Resources you may use: '
    )
  })

  it('fills every summary or marks it TODO(guidance)', async () => {
    const g = await connectedGateway()
    close = g.close
    const text = textOf(await describeCall(g))
    expect(text).not.toContain('TODO(guidance): resource summary')
  })
})

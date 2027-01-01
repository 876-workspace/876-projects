import { checkRecordWrite } from '@876/projects/work-lints'
import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_FEATURES } from '../feature-policy.js'
import { itemInput } from './corrections.js'
import { handleDescribe } from './describe.js'
import { OPERATION_EXAMPLES } from './summaries.js'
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

type Listing = Record<string, { read?: string; write?: string }>
const listingOf = (result: { structuredContent?: unknown }) =>
  (result.structuredContent as { resources: Listing }).resources

/** The resource names of the `resource: summary` lines, under the heading. */
const namesIn = (text: string) =>
  text
    .slice(text.indexOf('Resources you may use'))
    .split('\n')
    .flatMap((line) => /^([a-z0-9_]+): /.exec(line)?.[1] ?? [])

describe('projects_describe', () => {
  it('lists, for a worker and an orchestrator, exactly what the policy allows', async () => {
    const full = await connectedGateway()
    const limited = await connectedGateway(worker)
    close = async () => {
      await full.close()
      await limited.close()
    }
    const orchestrator = await describeCall(full)
    const orchestratorText = textOf(orchestrator)
    const workerText = textOf(await describeCall(limited))
    expect(orchestratorText.split('\n')[0]).toBe('describe: all')
    expect(orchestratorText).toContain(
      'Resources you may use (read: projects_read · write: projects_write):'
    )
    expect(orchestratorText).toContain(
      'Pass resource for its actions, and action for an input schema.'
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
    const orchestratorResources = new Set(namesIn(orchestratorText))
    const workerResources = new Set(namesIn(workerText))
    expect(orchestratorResources).toEqual(expected(full))
    expect(workerResources).toEqual(expected(limited))
    expect(workerResources.size).toBeLessThan(orchestratorResources.size)
    expect(workerResources.has('goal')).toBe(false)
    expect(orchestratorResources.has('goal')).toBe(true)
    // Alphabetical resources; actions in the documented order.
    const names = namesIn(orchestratorText)
    expect(names).toEqual([...names].sort())
    expect(Object.keys(listingOf(orchestrator))).toEqual(names)
    expect(listingOf(orchestrator).issue).toMatchObject({
      read: expect.stringMatching(/^get list history /),
      write: expect.stringMatching(/^create update /),
    })
  })

  it('shows the title rule, valid Issue headings and an example before a write', async () => {
    const g = await connectedGateway()
    close = g.close
    const note = 'Other kinds of work use the type task with a workKind.'
    for (const action of ['create', 'update']) {
      const issue = await describeCall(g, { resource: 'issue', action })
      const text = textOf(issue)
      expect(text).toContain('Title: Name the thing in plain sentence case')
      expect(text).toContain(
        '- bug: needs Steps to reproduce, Expected behaviour, Actual behaviour; sections Summary, Steps to reproduce, Expected behaviour, Actual behaviour, Impact, Environment. Example:'
      )
      expect(text).toContain(
        '- task or no type: needs Objective in a description over 300 characters;'
      )
      expect(text).toContain(note)
      expect(text).not.toContain('- enhancement:')
      expect(text.includes('Required: Give a new Issue a summary.')).toBe(
        action === 'create'
      )
      const writing = (
        issue.structuredContent as {
          writing: {
            headings: Record<string, unknown>
            note?: string
          }
        }
      ).writing
      expect(Object.keys(writing.headings).sort()).toEqual([
        'issue',
        'issue:bug',
        'issue:feature',
      ])
      expect(writing.note).toBe(note)
      expect(writing.headings['issue:feature']).toMatchObject({
        needs: ['Problem or use case', 'Proposed capability'],
      })
      expect(writing.headings.issue).toMatchObject({
        needs: ['Objective'],
        needsOver: 300,
      })
    }
    const brief = textOf(
      await describeCall(g, { resource: 'brief', action: 'create' })
    )
    expect(brief).toContain('- any type: needs Target design, Tests to write;')
    const goal = await describeCall(g, { resource: 'goal', action: 'create' })
    const goalText = textOf(goal)
    expect(goalText).toContain(
      '- any type: needs Summary, Success measures, Out of scope; sections Summary, Success measures, Out of scope. Example:'
    )
    expect(goalText).toContain('Required: Give a new Goal a one-paragraph summary')
    expect(goalText).not.toContain(note)
    const goalWriting = (
      goal.structuredContent as {
        writing: {
          headings: Record<string, unknown>
          note?: string
        }
      }
    ).writing
    expect(Object.keys(goalWriting.headings)).toEqual(['goal'])
    expect(goalWriting).not.toHaveProperty('note')
    const read = textOf(
      await describeCall(g, { resource: 'issue', action: 'get' })
    )
    expect(read).not.toContain('Headings of')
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

  it('omits an operation whose feature is off', async () => {
    const g = await connectedGateway()
    close = g.close
    const off = {
      ...depsOf(g),
      getFeatures: () => ({ ...DEFAULT_FEATURES, goals: false }),
    }
    const listing = textOf(await handleDescribe(off, {}, extra))
    expect(namesIn(listing)).not.toContain('goal')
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
      '"issue" has no action "explode". Actions: '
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

  it.each([
    'issue.create',
    'issue.update',
    'goal.create',
    'goal.update',
    'issue_comment.create',
  ])(
    'shows a call for %s that the record check and the input schema accept',
    async (id) => {
      const g = await connectedGateway()
      close = g.close
      const example = OPERATION_EXAMPLES[id]!
      const { resource, action, items } = JSON.parse(
        example.slice('projects_write '.length)
      )
      expect(`${resource}.${action}`).toBe(id)
      expect(checkRecordWrite(resource, action, items[0].input)).toEqual([])
      const op = g.registry.get(id)!
      const prepared = itemInput(op, items[0])
      if ('error' in prepared) throw new Error(prepared.error)
      const checked = await g.registry.validate(id, prepared.input)
      expect(checked.ok, JSON.stringify(checked)).toBe(true)
    }
  )
})

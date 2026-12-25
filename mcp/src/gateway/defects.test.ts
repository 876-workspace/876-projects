import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { toolError } from '../format.js'
import { notAuthorized } from './messages.js'
import { selectFields } from './projection.js'
import { connectedGateway, extra, textOf } from './test-support.js'
import { handleContext } from './context.js'
import { handleSession } from './session.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

async function gateway() {
  const g = await connectedGateway()
  close = g.close
  return g
}

const list = <T>(data: T[]) =>
  ({
    data: {
      object: 'list',
      data,
      has_more: false,
      total_count: data.length,
      url: '/x',
    },
    error: null,
  }) as never

const step = {
  object: 'projects.run-step',
  id: 'impstp_123',
  tenantId: 'tnt_123',
  runId: 'imprun_1',
  key: 'phase-6-verify',
  title: 'Verify',
  descriptionMarkdown: '',
  status: 'planned',
  kind: null,
  objectiveMarkdown: null,
  completionCriteria: null,
  sourceRef: null,
  position: 0,
  startedAt: null,
  finishedAt: null,
  createdAt: 1788400000,
  updatedAt: 1788400000,
}
const run = {
  object: 'projects.run',
  id: 'imprun_1',
  tenantId: 'tnt_123',
  issueId: 'iss_123',
  projectId: 'prj_console',
  number: 1,
  title: 'MCP tool surface',
  status: 'proposed',
  strategy: 'delegated',
  baseBranch: 'main',
  workingBranch: 'feature/delivery',
  targets: [],
  startedAt: null,
  completedAt: null,
  createdByUserId: null,
  sourceRef: null,
  planId: null,
  docsStatus: null,
  planRevisionId: null,
  harnessSessionId: null,
  executionPattern: null,
  baseRevision: null,
  result: null,
  completionSummary: null,
  trackingPolicySnapshot: null,
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

describe('selectFields on list envelopes', () => {
  it('applies the fields to each record, not to the envelope', () => {
    expect(
      selectFields(
        { steps: [step, { ...step, id: 'impstp_2' }], totalCount: 2 },
        ['id', 'title', 'status']
      )
    ).toEqual({
      steps: [
        { id: 'impstp_123', title: 'Verify', status: 'planned' },
        { id: 'impstp_2', title: 'Verify', status: 'planned' },
      ],
    })
  })

  it('applies the fields inside a single wrapped record', () => {
    expect(
      selectFields(
        { run: { id: 'imprun_1', status: 'implementing', title: 'x' } },
        ['status']
      )
    ).toEqual({ run: { status: 'implementing' } })
  })

  it('still selects keys of the envelope itself', () => {
    expect(
      selectFields({ steps: [step], totalCount: 1 }, ['totalCount'])
    ).toEqual({
      totalCount: 1,
    })
  })
})

describe('gateway live findings', () => {
  it('projects fields inside run_step list records', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.delivery.steps, 'list').mockResolvedValue(list([step]))
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'run_step',
        action: 'list',
        filter: { run: 'imprun_1' },
        fields: ['id', 'title', 'status'],
      },
    })
    expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
    expect(result.structuredContent).toEqual({
      steps: [{ id: 'impstp_123', title: 'Verify', status: 'planned' }],
    })
  })

  it('returns the created record id for run_step create, not its key', async () => {
    const g = await gateway()
    vi.spyOn(g.operator.delivery.steps, 'create').mockResolvedValue({
      data: step,
      error: null,
    } as never)
    const result = await g.client.callTool({
      name: 'projects_write',
      arguments: {
        resource: 'run_step',
        action: 'create',
        items: [
          {
            input: { run: 'imprun_1', key: 'phase-6-verify', title: 'Verify' },
          },
        ],
      },
    })
    expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
    const first = textOf(result).split('\n')[0]
    expect(first).toContain('impstp_123')
    expect(first).not.toContain('phase-6-verify')
  })

  it.each([
    [
      'list',
      { filter: { issue: 'PROJ-1' } },
      'run.list',
      'imprun_1 proposed — PROJ-1 MCP tool surface (done), ',
    ],
    [
      'get',
      { refs: ['imprun_1'] },
      'run.get',
      'imprun_1 — MCP tool surface (proposed)',
    ],
  ])(
    'answers run %s with the operation line then summary lines',
    async (action, extraArgs, line, summary) => {
      const g = await gateway()
      vi.spyOn(g.operator.delivery.runs, 'listAll').mockResolvedValue(
        list([
          {
            id: 'imprun_1',
            title: 'MCP tool surface',
            status: 'proposed',
            issueKey: 'PROJ-1',
            issueTitle: 'MCP tool surface',
            issueStatus: 'done',
            projectKey: 'PROJ',
            planId: null,
            updatedAt: 1,
            openSessions: 0,
          },
        ])
      )
      vi.spyOn(g.operator.delivery.runs, 'retrieve').mockResolvedValue({
        data: run,
        error: null,
      } as never)
      const result = await g.client.callTool({
        name: 'projects_read',
        arguments: { resource: 'run', action, ...extraArgs },
      })
      expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
      const lines = textOf(result).split('\n')
      expect(lines[0]).toMatch(new RegExp(`^${line}: `))
      expect(textOf(result)).toContain(summary)
      expect(textOf(result)).not.toContain('{')
    }
  )

  it('says which context sections had nothing, and why', async () => {
    const g = await gateway()
    const emptyDir = mkdtempSync(join(tmpdir(), 'mcp-defects-no-manifest-'))
    vi.spyOn(process, 'cwd').mockReturnValue(emptyDir)
    try {
      const result = await handleContext(
        {
          registry: g.registry,
          config: g.config,
          getFeatures: () => ({}) as never,
        },
        { include: ['run', 'handoff', 'project'] },
        extra
      )
      const text = textOf(result)
      expect(text).toContain('## Run')
      expect(text).toContain('## Handoff')
      expect(text).toContain('## Project')
      expect(text).toContain('The project for this work is unknown.')
      expect(text).toMatch(/Run[\s\S]*needs a Run, which comes from a Brief/)
    } finally {
      rmSync(emptyDir, { recursive: true, force: true })
    }
  })

  it('returns an error when a section reports a rejected credential', async () => {
    const g = await gateway()
    const op = g.registry.byRegisteredName('context.assignment')!
    vi.spyOn(op, 'handler').mockResolvedValue(
      toolError({
        code: 'auth/credential-rejected',
        message: 'The delegation credential is no longer valid.',
      }) as CallToolResult as never
    )
    const result = await handleContext(
      {
        registry: g.registry,
        config: g.config,
        getFeatures: () => ({}) as never,
      },
      { brief: 'brf_1' },
      extra
    )
    expect(result.isError).toBe(true)
    expect(textOf(result)).not.toContain('Unavailable')
  })
})

describe('Not authorized text', () => {
  it('ends with one period when the reason already has one', () => {
    const text = notAuthorized('get', 'issue', undefined, 'Not allowed.')
    expect(text).toBe(
      'You may not get issue: Not allowed. To ask for access, create an access_request.'
    )
    expect(text).not.toContain('..')
  })
})

describe('projects_session start', () => {
  it('passes project and parent to session.start', async () => {
    const g = await gateway()
    const dispatch = vi
      .spyOn(g.registry, 'dispatch')
      .mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] })
    await handleSession(
      {
        registry: g.registry,
        config: g.config,
        getFeatures: () => ({}) as never,
      },
      { action: 'start', title: 'Work', project: 'PROJ', parent: 'agex_1' },
      extra
    )
    expect(dispatch).toHaveBeenCalledWith(
      'session.start',
      expect.objectContaining({ project: 'PROJ', parent: 'agex_1' }),
      extra
    )
  })
})

describe('projects_read session list with parentId filter', () => {
  it('returns direct children (including ended when requested) via projects_read', async () => {
    const g = await gateway()
    const listSpy = vi
      .spyOn(g.operator.agentSessions, 'list')
      .mockResolvedValue({
        data: {
          sessions: [
            {
              id: 'child_1',
              parentId: 'root_1',
              stage: 'implementing',
              state: 'ended',
              title: 'Finished worker',
            },
          ],
        },
        error: null,
      } as never)

    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'session',
        action: 'list',
        filter: { parentId: 'root_1', state: 'all' },
      },
    })

    expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
    expect(listSpy).toHaveBeenCalledWith(
      g.config.organizationId,
      expect.objectContaining({ parentId: 'root_1', state: 'all' })
    )
    expect(textOf(result)).toContain('child_1 — Finished worker (ended)')
    expect(result.structuredContent).toMatchObject({
      sessions: [{ id: 'child_1', title: 'Finished worker', state: 'ended' }],
    })
  })
})

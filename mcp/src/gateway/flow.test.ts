import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentSession } from '../agent-session-tools.js'
import { mockIssue } from '../handlers.test-fixtures.js'
import { connectedGateway, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
let dir: string | undefined
beforeEach(() => {
  setCurrentSession(undefined)
  for (const name of [
    'PROJECTS_BRIEF_ID',
    'PROJECTS_PROJECT_ID',
    'PROJECTS_EXECUTION_ID',
    'PROJECTS_CALLER_EXECUTION_ID',
  ])
    vi.stubEnv(name, '')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = undefined
})

const ok = (
  text: string,
  structuredContent?: Record<string, unknown>
): CallToolResult => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
})

/**
 * Plan §5 Phase 2: orient, read, write, check docs, report, end the session,
 * using only the six gateway tools (never a legacy tool name).
 */
describe('gateway flow', () => {
  it('runs context → read → write → docs.check → execution.report → session end', async () => {
    const g = await connectedGateway()
    close = g.close
    dir = await mkdtemp(join(tmpdir(), 'gateway-flow-'))
    await writeFile(join(dir, 'file.ts'), 'hello')
    vi.stubEnv('INIT_CWD', dir)

    // The one context call joins the Brief, so its inputs are stubbed.
    const stub = (name: string, result: CallToolResult) =>
      vi
        .spyOn(g.registry.byRegisteredName(name)!, 'handler')
        .mockResolvedValue(result)
    const brief = stub(
      'context.assignment',
      ok('Assignment for brf_1', {
        briefContext: {
          issue: { projectId: 'prj_1', projectKey: 'PROJ' },
          run: { id: 'run_1', planId: null },
          brief: { phaseId: null },
        },
      })
    )
    stub('context.project', ok('Project PROJ'))
    stub('context.run', ok('Run 1'))
    stub('context.guidance', ok('card: projects/process'))
    stub('guidance.get', ok('Worker defaults'))

    const call = (name: string, args: Record<string, unknown>) =>
      g.client.callTool({ name, arguments: args })

    const context = await call('projects_context', { brief: 'brf_1' })
    expect(textOf(context).split('\n')[0]).toBe(
      'context: assignment, project, run, guidance'
    )
    expect(brief).toHaveBeenCalledTimes(1)

    vi.spyOn(g.operator.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/c',
      },
      error: null,
    })
    vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const read = await call('projects_read', {
      resource: 'issue',
      refs: ['PROJ-1'],
    })
    expect(read.isError).not.toBe(true)
    expect(textOf(read)).toContain(mockIssue.title)

    const update = vi
      .spyOn(g.operator.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const write = await call('projects_write', {
      resource: 'issue',
      action: 'update',
      items: [{ ref: 'PROJ-1', input: { status: 'in_review' } }],
    })
    expect(write.isError).not.toBe(true)
    expect(update).toHaveBeenCalledTimes(1)
    expect(textOf(write)).toMatch(/^issue\.update: \S+ updated/)

    vi.spyOn(g.operator.docs, 'checkUnits').mockResolvedValue({
      data: {
        depth: 'standard',
        gate: 'off',
        profile: {
          containers: [],
          classifiedAt: '2026-10-24T00:00:00Z',
          detectorVersion: '2',
        },
        repoWrites: false,
        covered: [],
        missing: [],
        templates: {},
        owners: [],
        requirements: [],
        rejected: [],
        decisions: [],
        staleFromDecisions: [],
        releaseNotices: [],
      },
      error: null,
    } as never)
    const docs = await call('projects_workflow', {
      name: 'docs.check',
      input: { project: 'prj_1', paths: ['file.ts'] },
    })
    expect(docs.isError).not.toBe(true)
    expect(textOf(docs).split('\n')[0]).toBe('docs.check: done')

    vi.spyOn(
      g.operator.delivery.executions.reports,
      'create'
    ).mockResolvedValue({
      data: {
        object: 'projects.execution-report',
        id: 'agexrpt_1',
        tenantId: 'tnt_123',
        executionId: 'agex_1',
        sequence: 1,
        kind: 'implementation',
        status: 'final',
        result: 'completed',
        title: 'Report',
        summary: 'Done.',
        bodyMarkdown: '## Completed',
        sourceRef: null,
        artifactType: null,
        artifactMetadata: null,
        supersedesReportId: null,
        submittedAt: 1788400100,
        finalizedAt: 1788400100,
        createdAt: 1788400100,
        updatedAt: 1788400100,
      },
      error: null,
    } as never)
    vi.spyOn(g.operator.agentSessions, 'retrieveStatus').mockResolvedValue({
      data: { runId: null },
      error: null,
    } as never)
    const report = await call('projects_workflow', {
      name: 'execution.report',
      input: {
        execution: 'agex_1',
        bodyMarkdown: '## Completed',
        status: 'final',
        result: 'completed',
      },
    })
    expect(report.isError).not.toBe(true)
    expect(textOf(report).split('\n')[0]).toBe('execution.report: done')

    setCurrentSession('ses_1')
    vi.spyOn(g.operator.agentSessions, 'end').mockResolvedValue({
      data: {
        id: 'ses_1',
        title: 'Flow',
        stage: 'implementing',
        state: 'ended',
        outcome: 'completed',
        runId: null,
        identity: { role: 'agent' },
      },
      error: null,
    } as never)
    const end = await call('projects_session', {
      action: 'end',
      outcome: 'completed',
      summary: 'Done',
      changedPaths: ['file.ts'],
    })
    expect(end.isError).not.toBe(true)
    expect(textOf(end).split('\n')[0]).toBe('session.end: Flow')
  })
})

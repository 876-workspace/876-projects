import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentSession } from '../agent-session-tools.js'
import { createIdempotencyStore } from './idempotency.js'
import { handleWorkflow } from './workflow.js'
import { connectedGateway, depsOf, extra, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
let dir: string | undefined
beforeEach(() => setCurrentSession(undefined))
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = undefined
})

async function gateway() {
  const g = await connectedGateway()
  close = g.close
  return g
}

const run = (
  g: Awaited<ReturnType<typeof gateway>>,
  args: Record<string, unknown>
) => g.client.callTool({ name: 'projects_workflow', arguments: args })

const body = (result: { content?: unknown }) =>
  (result.content as { text: string }[])[0]!.text
    .split('\n')
    .slice(2)
    .join('\n')

describe('projects_workflow', () => {
  it('runs docs.check with the legacy docs_check result', async () => {
    const g = await gateway()
    dir = await mkdtemp(join(tmpdir(), 'gateway-docs-'))
    await writeFile(join(dir, 'file.ts'), 'hello')
    vi.stubEnv('INIT_CWD', dir)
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
    const input = { project: 'prj_1', paths: ['file.ts'] }
    const legacy = await g.client.callTool({
      name: 'docs_check',
      arguments: input,
    })
    const viaWorkflow = await run(g, { name: 'docs.check', input })
    expect(legacy.isError).not.toBe(true)
    expect(textOf(viaWorkflow).split('\n')[0]).toBe('docs.check: done')
    expect(body(viaWorkflow)).toBe(textOf(legacy))
    expect(viaWorkflow.structuredContent).toEqual(legacy.structuredContent)
  })

  it('runs execution.report with the legacy execution_report_submit result', async () => {
    const g = await gateway()
    const report = {
      object: 'projects.execution-report',
      id: 'agexrpt_1',
      tenantId: 'tnt_123',
      executionId: 'agex_1',
      sequence: 1,
      kind: 'implementation',
      status: 'final',
      result: 'completed',
      title: 'Variant inventory implementation',
      summary: 'Implemented inventory tracking and tests.',
      bodyMarkdown: '## Completed\n- API contracts',
      sourceRef: null,
      artifactType: null,
      artifactMetadata: null,
      supersedesReportId: null,
      submittedAt: 1788400100,
      finalizedAt: 1788400100,
      createdAt: 1788400100,
      updatedAt: 1788400100,
    }
    const create = vi
      .spyOn(g.operator.delivery.executions.reports, 'create')
      .mockResolvedValue({ data: report, error: null } as never)
    vi.spyOn(g.operator.agentSessions, 'retrieve').mockResolvedValue({
      data: { runId: null },
      error: null,
    } as never)
    const input = {
      execution: 'agex_1',
      bodyMarkdown: '## Completed\n- API contracts',
      status: 'final',
      result: 'completed',
    }
    const legacy = await g.client.callTool({
      name: 'execution_report_submit',
      arguments: input,
    })
    const viaWorkflow = await run(g, { name: 'execution.report', input })
    expect(create).toHaveBeenCalledTimes(2)
    expect(legacy.isError).not.toBe(true)
    expect(textOf(viaWorkflow).split('\n')[0]).toBe('execution.report: done')
    expect(body(viaWorkflow)).toBe(textOf(legacy))
  })

  it('answers an unknown workflow with the allowed names', async () => {
    const g = await gateway()
    const result = await run(g, { name: 'nothing.here' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(
      'Unknown workflow "nothing.here". Workflows: '
    )
    expect(textOf(result)).toContain('docs.check')
    expect(textOf(result).split('\n')[0]).toBe('nothing.here: failed')
    // A read operation is not a workflow.
    expect((await run(g, { name: 'issue.get' })).isError).toBe(true)
  })

  it('requires confirm for irreversible workflows and runs nothing without it', async () => {
    const g = await gateway()
    for (const name of [
      'delegate.cancel',
      'plan.supersede',
      'run.complete',
      'execution.report_promote',
    ]) {
      const handler = vi
        .spyOn(g.registry, 'dispatch')
        .mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] })
      const refused = await run(g, { name, input: {} })
      expect(refused.isError, name).toBe(true)
      expect(textOf(refused), name).toContain(
        'cannot be undone. Repeat the call with confirm: true if that is intended.'
      )
      expect(handler, name).not.toHaveBeenCalled()
      const confirmed = await run(g, { name, input: {}, confirm: true })
      expect(confirmed.isError, name).not.toBe(true)
      expect(handler, name).toHaveBeenCalledTimes(1)
      expect(handler.mock.calls[0]![0], name).toBe(name)
      handler.mockRestore()
    }
  })

  it('previews with a native dryRun flag, or validates only', async () => {
    const g = await gateway()
    const init = vi
      .spyOn(g.registry.get('docs.init')!, 'handler')
      .mockResolvedValue({ content: [{ type: 'text', text: 'would init' }] })
    const native = await run(g, { name: 'docs.init', input: {}, dryRun: true })
    expect(init.mock.calls[0]![0]).toMatchObject({ dryRun: true })
    expect(textOf(native)).toContain('docs.init: previewed')
    expect(textOf(native)).toContain('Dry run: nothing was written.')

    const check = vi.spyOn(g.registry.get('docs.check')!, 'handler')
    const validated = await run(g, {
      name: 'docs.check',
      dryRun: true,
      input: { project: 'prj_1', paths: ['file.ts'] },
    })
    expect(check).not.toHaveBeenCalled()
    expect(textOf(validated).split('\n')[0]).toBe('docs.check: previewed')
    expect(textOf(validated)).toContain('Dry run: nothing was written.')
    expect(textOf(validated)).toContain('"paths":["file.ts"]')
    const invalid = await run(g, {
      name: 'docs.check',
      dryRun: true,
      input: { paths: 5 },
    })
    expect(invalid.isError).toBe(true)
    expect(check).not.toHaveBeenCalled()
  })

  it('returns the earlier result for a repeated idempotencyKey', async () => {
    const g = await gateway()
    const handler = vi
      .spyOn(g.registry, 'dispatch')
      .mockResolvedValue({ content: [{ type: 'text', text: 'written' }] })
    const store = createIdempotencyStore()
    const args = {
      name: 'docs.write',
      input: { units: [] },
      idempotencyKey: 'k1',
    }
    const first = await handleWorkflow(depsOf(g), args, extra, store)
    const repeat = await handleWorkflow(depsOf(g), args, extra, store)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(textOf(first)).toBe('docs.write: done\n\nwritten')
    expect(textOf(repeat)).toContain(
      'Already applied with this idempotencyKey; returning the earlier result.'
    )
  })
})

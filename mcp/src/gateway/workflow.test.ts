import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentSession } from '../agent-session-tools.js'
import { callOperation } from '../test-support/operations.js'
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
  it('runs docs.check with the docs.check operation result', async () => {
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
    const direct = await callOperation(g.registry, 'docs.check', input)
    const viaWorkflow = await run(g, { name: 'docs.check', input })
    expect(direct.isError).not.toBe(true)
    expect(textOf(viaWorkflow).split('\n')[0]).toBe('docs.check: done')
    expect(body(viaWorkflow)).toBe(textOf(direct))
    expect(viaWorkflow.structuredContent).toEqual(direct.structuredContent)
  })

  it('runs execution.report with the execution.report operation result', async () => {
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
    vi.spyOn(g.operator.agentSessions, 'retrieveStatus').mockResolvedValue({
      data: { runId: null },
      error: null,
    } as never)
    const input = {
      execution: 'agex_1',
      bodyMarkdown: '## Completed\n- API contracts',
      status: 'final',
      result: 'completed',
    }
    const direct = await callOperation(g.registry, 'execution.report', input)
    const viaWorkflow = await run(g, { name: 'execution.report', input })
    expect(create).toHaveBeenCalledTimes(2)
    expect(direct.isError).not.toBe(true)
    expect(textOf(viaWorkflow).split('\n')[0]).toBe('execution.report: done')
    expect(body(viaWorkflow)).toBe(textOf(direct))
  })

  it('dispatches plan supersession with the documented workflow input', async () => {
    const g = await gateway()
    const lineage = {
      object: 'projects.plan-lineage' as const,
      id: 'lineage',
      successorId: 'plan_new',
      predecessorIds: ['plan_old'],
      tenantId: 'tenant',
      projectId: 'project',
      targetType: 'project' as const,
      targetId: 'project',
      reason: null,
      createdAt: 12,
      provenance: {
        principalUserId: null,
        actorKind: 'ai' as const,
        executionId: 'execution',
        runId: 'run',
        source: 'api' as const,
        attestation: 'declared' as const,
        submittedVia: {
          harness: 'codex',
          harnessVersion: null,
          provider: null,
          model: null,
        },
        draftedBy: null,
      },
    }
    const supersede = vi
      .spyOn(g.operator.plans, 'supersede')
      .mockResolvedValue({ data: lineage, error: null })
    const result = await run(g, {
      name: 'plan.supersede',
      confirm: true,
      input: {
        projectId: 'project',
        planId: 'plan_new',
        predecessorIds: ['plan_old'],
        targetType: 'project',
        targetId: 'project',
        authorExecutionId: 'execution',
      },
    })
    expect(supersede).toHaveBeenCalledWith(
      'org_test_123',
      'project',
      'plan_new',
      expect.objectContaining({
        predecessorIds: ['plan_old'],
        targetType: 'project',
        targetId: 'project',
        authorExecutionId: 'execution',
      })
    )
    expect(result.isError).not.toBe(true)
    expect(result.structuredContent).toMatchObject({ lineage })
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
      'docs.delete',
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

  it('refuses docs.delete without confirm and routes docs.archive, docs.restore and confirmed docs.delete to Phase 3a endpoints', async () => {
    const g = await gateway()
    const requests: Array<{ url: string; method?: string; body?: unknown }> = []
    g.fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/guidance/version')) {
        return Response.json({
          data: { object: 'guidance-version', channel: 'stable', version: 1 },
          error: null,
        })
      }
      if (url.includes('/docs/pages/')) {
        requests.push({
          url,
          method: init?.method,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        })
        return Response.json({
          data: { updated: ['dpg_1'], missing: ['dpg_missing'] },
          error: null,
        })
      }
      return Response.json({
        data: { object: 'list', data: [] },
        error: null,
      })
    })

    const refused = await run(g, {
      name: 'docs.delete',
      input: { project: 'PROJ', pageIds: ['dpg_1'] },
    })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('docs.delete cannot be undone')
    expect(requests).toHaveLength(0)

    const refusedFalse = await run(g, {
      name: 'docs.delete',
      confirm: false,
      input: { project: 'PROJ', pageIds: ['dpg_1'], confirm: true },
    })
    expect(refusedFalse.isError).toBe(true)
    expect(textOf(refusedFalse)).toContain('docs.delete cannot be undone')
    expect(requests).toHaveLength(0)

    const refusedInnerFalse = await run(g, {
      name: 'docs.delete',
      confirm: true,
      input: { project: 'PROJ', pageIds: ['dpg_1'], confirm: false },
    })
    expect(refusedInnerFalse.isError).toBe(true)
    expect(requests).toHaveLength(0)

    const archived = await run(g, {
      name: 'docs.archive',
      input: { project: 'PROJ', pageIds: ['dpg_1', 'dpg_missing'] },
    })
    expect(archived.isError).not.toBe(true)
    expect(textOf(archived)).toContain('docs.archive: done')
    expect(textOf(archived)).toContain('Archived 1 page(s); 1 missing.')
    expect(archived.structuredContent).toEqual({
      updated: ['dpg_1'],
      missing: ['dpg_missing'],
    })

    const restored = await run(g, {
      name: 'docs.restore',
      input: { project: 'PROJ', pageIds: ['dpg_1'] },
    })
    expect(restored.isError).not.toBe(true)
    expect(textOf(restored)).toContain('docs.restore: done')
    expect(textOf(restored)).toContain('Restored 1 page(s); 1 missing.')

    const deleted = await run(g, {
      name: 'docs.delete',
      confirm: true,
      input: { project: 'PROJ', pageIds: ['dpg_1'] },
    })
    expect(deleted.isError).not.toBe(true)
    expect(textOf(deleted)).toContain('docs.delete: done')
    expect(textOf(deleted)).toContain('Deleted 1 page(s); 1 missing.')

    expect(requests).toEqual([
      {
        url: `${g.config.apiUrl}/v1/organizations/${g.config.organizationId}/projects/PROJ/docs/pages/archive`,
        method: 'POST',
        body: { pageIds: ['dpg_1', 'dpg_missing'] },
      },
      {
        url: `${g.config.apiUrl}/v1/organizations/${g.config.organizationId}/projects/PROJ/docs/pages/restore`,
        method: 'POST',
        body: { pageIds: ['dpg_1'] },
      },
      {
        url: `${g.config.apiUrl}/v1/organizations/${g.config.organizationId}/projects/PROJ/docs/pages/delete`,
        method: 'POST',
        body: { pageIds: ['dpg_1'], confirm: true },
      },
    ])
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

  it('defaults plan.reconcile to dryRun preview and forwards dryRun: false on apply', async () => {
    const g = await gateway()
    const runSpy = vi
      .spyOn(g.operator.delivery.planReconcile, 'run')
      .mockImplementation(async (_org, projectId, body) => ({
        data: {
          object: 'projects.plan-reconcile',
          projectId,
          dryRun: body?.dryRun ?? true,
          changes: [],
          warnings: [],
        },
        error: null,
      }))

    const preview = await run(g, {
      name: 'plan.reconcile',
      input: { project: 'prj_1' },
    })
    expect(preview.isError).not.toBe(true)
    expect(runSpy).toHaveBeenCalledWith(g.config.organizationId, 'prj_1', {
      dryRun: true,
    })
    expect(textOf(preview).split('\n')[0]).toBe('plan.reconcile: previewed')
    expect(textOf(preview)).toContain('Dry run: nothing was written.')

    const applied = await run(g, {
      name: 'plan.reconcile',
      dryRun: false,
      input: { project: 'prj_1', plan: 'wpg_1' },
    })
    expect(applied.isError).not.toBe(true)
    expect(runSpy).toHaveBeenLastCalledWith(g.config.organizationId, 'prj_1', {
      plan: 'wpg_1',
      dryRun: false,
    })
    expect(textOf(applied).split('\n')[0]).toBe('plan.reconcile: done')
    expect(textOf(applied)).not.toContain('Dry run: nothing was written.')
  })
})

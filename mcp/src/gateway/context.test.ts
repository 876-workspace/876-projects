import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentSession } from '../agent-session-tools.js'
import { handleContext } from './context.js'
import { TRIMMED_SUFFIX } from './context-sections.js'
import { connectedGateway, depsOf, extra, textOf, allText } from './test-support.js'

const worker = {
  principal: {
    role: 'worker' as const,
    grant: { executionId: 'exec_own' },
    capabilities: ['execution.self.read' as const],
    expiresAt: 2_000_000_000,
  },
}

const orchestrator = {
  principal: {
    role: 'orchestrator' as const,
    grant: {},
    capabilities: null,
    expiresAt: 2_000_000_000,
  },
}

let close: (() => Promise<void>) | undefined
let cleanCwd: string | undefined
beforeEach(() => {
  setCurrentSession(undefined)
  // Isolate default cwd from the repository's `.876/project.json` (PROJ-137).
  cleanCwd = mkdtempSync(join(tmpdir(), 'mcp-ctx-cwd-'))
  vi.spyOn(process, 'cwd').mockReturnValue(cleanCwd)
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
  if (cleanCwd) {
    rmSync(cleanCwd, { recursive: true, force: true })
    cleanCwd = undefined
  }
})

const ok = (
  text: string,
  structuredContent?: Record<string, unknown>
): CallToolResult => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
})

const lines = (label: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    `${label} line ${i} `.padEnd(60, '.')
  ).join('\n')

/** Replace the handler of an operation, by the legacy tool name. */
function stub(
  g: Awaited<ReturnType<typeof connectedGateway>>,
  name: string,
  result: CallToolResult | (() => CallToolResult)
) {
  const op = g.registry.byRegisteredName(name)!
  return vi
    .spyOn(op, 'handler')
    .mockImplementation(async () =>
      typeof result === 'function' ? result() : result
    )
}

const briefContext = {
  briefContext: {
    issue: { projectId: 'prj_1', projectKey: 'PROJ' },
    run: { id: 'run_1', planId: null },
    brief: { phaseId: null },
  },
}

function stubAll(g: Awaited<ReturnType<typeof connectedGateway>>, size = 30) {
  return {
    brief: stub(
      g,
      'context.assignment',
      ok(lines('assignment', size), briefContext)
    ),
    execution: stub(
      g,
      'context.execution',
      ok(lines('assignment', size), briefContext)
    ),
    overview: stub(g, 'context.project', ok(lines('project', size))),
    runContext: stub(g, 'context.run', ok(lines('run', size))),
    resolve: stub(g, 'context.guidance', ok(lines('card', size))),
    guidance: stub(g, 'guidance.get', ok(lines('defaults', size))),
    software: stub(g, 'context.docs', ok('docs page: docs/a.md')),
    handoff: stub(g, 'context.handoff', ok(lines('handoff', size))),
  }
}

describe('projects_context', () => {
  it('joins the Brief once and returns every applicable section for a worker', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    const stubs = stubAll(g, 3)
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1' },
    })
    expect(result.isError).not.toBe(true)
    expect(stubs.brief).toHaveBeenCalledTimes(1)
    expect(stubs.brief.mock.calls[0]![0]).toEqual({ brief: 'brf_1' })
    expect(stubs.execution).not.toHaveBeenCalled()
    expect(stubs.overview.mock.calls[0]![0]).toEqual({ project: 'prj_1' })
    expect(stubs.runContext.mock.calls[0]![0]).toEqual({ run: 'run_1' })
    expect(stubs.guidance.mock.calls[0]![0]).toEqual({
      slug: 'projects/worker-defaults',
    })
    expect(stubs.handoff).not.toHaveBeenCalled()
    const text = textOf(result)
    expect(text.split('\n')[0]).toBe(
      'context: assignment, project, run, guidance'
    )
    const headings = text.split('\n').filter((l) => l.startsWith('## '))
    expect(headings).toEqual([
      '## Assignment',
      '## Project',
      '## Run',
      '## Guidance',
    ])
    expect(Object.keys(result.structuredContent as object)).toEqual([
      'assignment',
      'project',
      'run',
      'guidance',
    ])
  })

  it('serves an orchestrator without a Brief its role defaults and the project it names', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    vi.stubEnv('PROJECTS_PROJECT_ID', 'PROJ')
    const stubs = stubAll(g, 3)
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: {},
    })
    expect(stubs.brief).not.toHaveBeenCalled()
    expect(stubs.execution).not.toHaveBeenCalled()
    expect(stubs.guidance.mock.calls[0]![0]).toEqual({
      slug: 'projects/orchestrator-defaults',
    })
    expect(stubs.overview.mock.calls[0]![0]).toEqual({ project: 'PROJ' })
    expect(textOf(result).split('\n')[0]).toBe('context: project, guidance')
  })

  it('falls back to the bundled role default when the live artifact is unavailable', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    stubAll(g, 3)
    stub(g, 'guidance.get', {
      isError: true,
      content: [{ type: 'text', text: 'offline' }],
    })
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { view: 'detail' },
    })
    expect(textOf(result)).toContain('Organize before you delegate')
  })

  it('returns the docs section only for paths and passes each path', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    const stubs = stubAll(g, 3)
    const none = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1' },
    })
    expect(textOf(none)).not.toContain('## Docs')
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1', paths: ['mcp/src', 'sdk/src'] },
    })
    expect(textOf(result)).toContain('## Docs')
    expect(stubs.software.mock.calls.map((call) => call[0])).toEqual([
      { projectId: 'prj_1', path: 'mcp/src' },
      { projectId: 'prj_1', path: 'sdk/src' },
    ])
  })

  it('isolates a failing section', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    stubAll(g, 3)
    stub(g, 'context.run', {
      isError: true,
      structuredContent: {
        error: { code: 'projects/unavailable', message: 'Run service is down' },
      },
      content: [
        {
          type: 'text',
          text: 'Error [projects/unavailable]: Run service is down',
        },
      ],
    })
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1' },
    })
    expect(result.isError).not.toBe(true)
    const text = textOf(result)
    expect(text).toContain('## Run\nUnavailable: Run service is down')
    expect(text).toContain('## Assignment')
    expect(text).toContain('## Guidance')
    // A handler that throws is isolated the same way.
    stub(g, 'context.project', () => {
      throw new Error('boom')
    })
    const thrown = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1' },
    })
    expect(textOf(thrown)).toContain('## Project\nUnavailable:')
  })

  it('trims each section to its cap in summary and keeps everything in detail', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    stubAll(g, 200)
    const section = (text: string, name: string) => {
      const start = text.indexOf(`## ${name}\n`)
      const next = text.indexOf('\n## ', start + 1)
      return text.slice(start, next < 0 ? undefined : next)
    }
    const summary = textOf(
      await g.client.callTool({
        name: 'projects_context',
        arguments: { brief: 'brf_1', paths: ['mcp/src'] },
      })
    )
    const caps: Record<string, number> = {
      Assignment: 3000,
      Project: 1200,
      Run: 1200,
      Guidance: 2000,
    }
    for (const [name, cap] of Object.entries(caps)) {
      const body = section(summary, name).slice(`## ${name}\n`.length).trimEnd()
      expect(body.length, name).toBeLessThanOrEqual(cap)
      expect(body, name).toContain(TRIMMED_SUFFIX)
      // Cut at a line boundary: the last kept line is whole.
      const kept = body.split('\n').slice(-2)[0]!
      expect(kept.endsWith('.'), name).toBe(true)
    }
    const detail = textOf(
      await g.client.callTool({
        name: 'projects_context',
        arguments: { brief: 'brf_1', view: 'detail' },
      })
    )
    expect(detail).not.toContain(TRIMMED_SUFFIX)
    expect(section(detail, 'Assignment').length).toBeGreaterThan(3000)
  })

  it('keeps the default result within 8,000 characters on large sections', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    stubAll(g, 2000)
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1' },
    })
    expect(textOf(result).length).toBeLessThanOrEqual(8000)
    expect(JSON.stringify(result.structuredContent).length).toBeLessThanOrEqual(
      9000
    )
  })

  it('enforces the 8,000-char total cap when all sections including docs and handoff fill their caps', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    stubAll(g, 200)
    stub(g, 'context.docs', ok(lines('docs', 200)))

    const fiveSections = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1', paths: ['mcp/src'] },
    })
    const fiveText = textOf(fiveSections)
    expect(fiveText.length).toBeLessThanOrEqual(8000)
    expect(allText(fiveSections).length).toBeLessThanOrEqual(8000)
    expect(fiveText.split('\n')[0]).toBe(
      'context: assignment, project, run, guidance, docs'
    )
    for (const heading of [
      '## Assignment',
      '## Project',
      '## Run',
      '## Guidance',
      '## Docs',
    ])
      expect(fiveText).toContain(heading)

    const allSix = await g.client.callTool({
      name: 'projects_context',
      arguments: {
        brief: 'brf_1',
        paths: ['mcp/src'],
        include: [
          'assignment',
          'project',
          'run',
          'guidance',
          'docs',
          'handoff',
        ],
      },
    })
    const sixText = textOf(allSix)
    expect(sixText.length).toBeLessThanOrEqual(8000)
    expect(allText(allSix).length).toBeLessThanOrEqual(8000)
    expect(JSON.stringify(allSix.structuredContent).length).toBeLessThanOrEqual(
      9000
    )
    expect(sixText.split('\n')[0]).toBe(
      'context: assignment, project, run, guidance, docs, handoff'
    )
    const structured = allSix.structuredContent as Record<
      string,
      { text: string }
    >
    for (const [key, heading] of [
      ['assignment', 'Assignment'],
      ['project', 'Project'],
      ['run', 'Run'],
      ['guidance', 'Guidance'],
      ['docs', 'Docs'],
      ['handoff', 'Handoff'],
    ] as const) {
      expect(sixText).toContain(`## ${heading}\n`)
      expect(structured[key]?.text).toContain(TRIMMED_SUFFIX)
      expect(sixText).toContain(`## ${heading}\n${structured[key]!.text}`)
    }

    const detail = await g.client.callTool({
      name: 'projects_context',
      arguments: {
        brief: 'brf_1',
        paths: ['mcp/src'],
        include: [
          'assignment',
          'project',
          'run',
          'guidance',
          'docs',
          'handoff',
        ],
        view: 'detail',
      },
    })
    expect(textOf(detail).length).toBeGreaterThan(8000)
    expect(textOf(detail)).not.toContain(TRIMMED_SUFFIX)
  })

  it('keeps appended notices valid and short sections untrimmed under the 8,000-char cap', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    stubAll(g, 200)
    stub(g, 'context.docs', ok(lines('docs', 200)))
    stub(g, 'context.project', ok('short project summary'))
    stub(g, 'context.run', {
      content: [
        { type: 'text', text: 'short run summary' },
        { type: 'text', text: 'Guidance updated: projects/process.' },
      ],
    })
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: {
        brief: 'brf_1',
        paths: ['mcp/src'],
        include: [
          'assignment',
          'project',
          'run',
          'guidance',
          'docs',
          'handoff',
        ],
      },
    })
    const text = textOf(result)
    expect(text.length).toBeLessThanOrEqual(8000)
    expect(allText(result).length).toBeLessThanOrEqual(8000)
    expect(text).toContain('## Project\nshort project summary')
    expect(text).toContain('## Run\nshort run summary')
    expect((result.content as { text: string }[]).map((c) => c.text)).toContain(
      'Guidance updated: projects/process.'
    )

    // Single-line sections without newlines must not overshoot the 8,000-char total cap.
    const oneLine = 'x'.repeat(5000)
    for (const op of [
      'context.assignment',
      'context.project',
      'context.run',
      'context.guidance',
      'guidance.get',
      'context.docs',
      'context.handoff',
    ])
      stub(g, op, ok(oneLine, briefContext))
    const singleLineResult = await g.client.callTool({
      name: 'projects_context',
      arguments: {
        brief: 'brf_1',
        paths: ['mcp/src'],
        include: [
          'assignment',
          'project',
          'run',
          'guidance',
          'docs',
          'handoff',
        ],
      },
    })
    expect(textOf(singleLineResult).length).toBeLessThanOrEqual(8000)
    expect(textOf(singleLineResult).split('\n')[0]).toBe(
      'context: assignment, project, run, guidance, docs, handoff'
    )
  })

  it('returns handoff only when asked and keeps notices from the sections', async () => {
    const g = await connectedGateway(worker)
    close = g.close
    const stubs = stubAll(g, 3)
    stub(g, 'context.run', {
      content: [
        { type: 'text', text: 'run text' },
        { type: 'text', text: 'Guidance updated: projects/process.' },
      ],
    })
    const result = await handleContext(
      depsOf(g),
      { brief: 'brf_1', include: ['run', 'handoff'] },
      extra
    )
    expect(stubs.handoff).toHaveBeenCalledTimes(1)
    expect(textOf(result).split('\n')[0]).toBe('context: run, handoff')
    expect((result.content as { text: string }[]).map((c) => c.text)).toContain(
      'Guidance updated: projects/process.'
    )
  })

  it('resolves project, docs and guidance repoContract from .876/project.json and reports invalid manifests', async () => {
    const validDir = mkdtempSync(join(tmpdir(), 'mcp-ctx-valid-'))
    const missingDir = mkdtempSync(join(tmpdir(), 'mcp-ctx-missing-'))
    const invalidDir = mkdtempSync(join(tmpdir(), 'mcp-ctx-invalid-'))
    mkdirSync(join(validDir, '.876'), { recursive: true })
    writeFileSync(
      join(validDir, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_test_123',
        project: 'INV',
        profile: 'standard-development',
      })
    )
    mkdirSync(join(invalidDir, '.876'), { recursive: true })
    writeFileSync(join(invalidDir, '.876', 'project.json'), '{not-json')

    const g = await connectedGateway(orchestrator)
    close = g.close
    try {
      const stubs = stubAll(g, 3)

      // Valid manifest: project, docs and guidance resolve INV + repoContract=current.
      const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(validDir)
      const fromManifest = await g.client.callTool({
        name: 'projects_context',
        arguments: { paths: ['apps/api/src'] },
      })
      expect(fromManifest.isError).not.toBe(true)
      expect(stubs.overview).toHaveBeenLastCalledWith(
        { project: 'INV' },
        expect.anything()
      )
      expect(stubs.software).toHaveBeenLastCalledWith(
        { projectId: 'INV', path: 'apps/api/src' },
        expect.anything()
      )
      expect(stubs.resolve).toHaveBeenLastCalledWith(
        expect.objectContaining({ repoContract: 'current', projectId: 'INV' }),
        expect.anything()
      )

      // Env var overrides manifest project.
      vi.stubEnv('PROJECTS_PROJECT_ID', 'ENV_PROJ')
      await g.client.callTool({ name: 'projects_context', arguments: {} })
      expect(stubs.overview).toHaveBeenLastCalledWith(
        { project: 'ENV_PROJ' },
        expect.anything()
      )
      vi.stubEnv('PROJECTS_PROJECT_ID', '')

      // Missing manifest: docs reports PROJECT_UNKNOWN and guidance gets repoContract=missing.
      cwdSpy.mockReturnValue(missingDir)
      const fromMissing = await g.client.callTool({
        name: 'projects_context',
        arguments: { paths: ['apps/api/src'] },
      })
      expect(textOf(fromMissing)).toContain(
        'Unavailable: The project for this work is unknown.'
      )
      expect(stubs.resolve).toHaveBeenLastCalledWith(
        expect.objectContaining({ repoContract: 'missing' }),
        expect.anything()
      )
      expect(
        (stubs.resolve.mock.calls.at(-1)?.[0] as Record<string, unknown>)
          ?.projectId
      ).toBeUndefined()

      // Invalid manifest: project & docs surface explicit manifest error and guidance gets stale.
      cwdSpy.mockReturnValue(invalidDir)
      const fromInvalid = await g.client.callTool({
        name: 'projects_context',
        arguments: { paths: ['apps/api/src'] },
      })
      expect(textOf(fromInvalid)).toContain(
        '## Project\nUnavailable: Invalid project manifest ('
      )
      expect(textOf(fromInvalid)).toContain(
        '## Docs\nUnavailable: Invalid project manifest ('
      )
      expect(stubs.resolve).toHaveBeenLastCalledWith(
        expect.objectContaining({ repoContract: 'stale' }),
        expect.anything()
      )

      // Organization mismatch: never silently apply the foreign project; report the mismatch both without and with a Brief/env project.
      const mismatchDir = mkdtempSync(join(tmpdir(), 'mcp-ctx-mismatch-'))
      try {
        mkdirSync(join(mismatchDir, '.876'), { recursive: true })
        writeFileSync(
          join(mismatchDir, '.876', 'project.json'),
          JSON.stringify({
            organization: 'org_other_999',
            project: 'FOREIGN',
            profile: 'standard-development',
          })
        )
        cwdSpy.mockReturnValue(mismatchDir)
        stubs.overview.mockClear()
        const withoutProject = await g.client.callTool({
          name: 'projects_context',
          arguments: { paths: ['apps/api/src'] },
        })
        expect(stubs.overview).not.toHaveBeenCalled()
        expect(allText(withoutProject)).toContain('org_other_999')
        expect(allText(withoutProject)).toContain('org_test_123')
        expect(textOf(withoutProject)).toContain(
          '## Project\nUnavailable: Project manifest ('
        )
        expect(textOf(withoutProject)).toContain(
          '## Docs\nUnavailable: Project manifest ('
        )
        expect(stubs.resolve).toHaveBeenLastCalledWith(
          expect.objectContaining({ repoContract: 'stale' }),
          expect.anything()
        )
        expect(
          (stubs.resolve.mock.calls.at(-1)?.[0] as Record<string, unknown>)
            ?.projectId
        ).toBeUndefined()

        // Even when PROJECTS_PROJECT_ID provides the project, the manifest org mismatch is still reported.
        vi.stubEnv('PROJECTS_PROJECT_ID', 'ENV_PROJ')
        const withEnvProject = await g.client.callTool({
          name: 'projects_context',
          arguments: {},
        })
        expect(stubs.overview).toHaveBeenLastCalledWith(
          { project: 'ENV_PROJ' },
          expect.anything()
        )
        expect(allText(withEnvProject)).toContain('Warning: Project manifest (')
        expect(allText(withEnvProject)).toContain('org_other_999')
        expect(allText(withEnvProject)).toContain('org_test_123')
        expect(stubs.resolve).toHaveBeenLastCalledWith(
          expect.objectContaining({ repoContract: 'stale', projectId: 'ENV_PROJ' }),
          expect.anything()
        )
        vi.stubEnv('PROJECTS_PROJECT_ID', '')
      } finally {
        rmSync(mismatchDir, { recursive: true, force: true })
      }
    } finally {
      rmSync(validDir, { recursive: true, force: true })
      rmSync(missingDir, { recursive: true, force: true })
      rmSync(invalidDir, { recursive: true, force: true })
    }
  })
})

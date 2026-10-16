import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkRangeProvenance,
  ProvenanceInfraError,
  readProvenanceConfig,
} from './provenance.js'

let fixtureDirs: string[] = []

afterEach(async () => {
  await Promise.all(
    fixtureDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  )
  fixtureDirs = []
})

async function fixtureRepo(): Promise<string> {
  const repo = await mkdtemp(join(tmpdir(), 'agent-provenance-'))
  fixtureDirs.push(repo)
  execFileSync('git', ['init', '-q'], { cwd: repo })
  execFileSync('git', ['config', 'user.email', 'test@876.dev'], { cwd: repo })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo })
  execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repo })
  return repo
}

async function commit(
  repo: string,
  file: string,
  message: string
): Promise<string> {
  await writeFile(join(repo, file), `${message}\n`)
  execFileSync('git', ['add', file], { cwd: repo })
  execFileSync('git', ['commit', '-q', '-m', message], { cwd: repo })
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo })
    .toString()
    .trim()
}

function mockFetch(
  handler: (path: string) => { status: number; data: unknown }
): typeof fetch {
  return (async (url: unknown) => {
    const path = String(url).replace(
      /^https?:\/\/[^/]+\/v1\/organizations\/[^/]+/,
      ''
    )
    const { status, data } = handler(path)
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => ({ data }),
    }
  }) as unknown as typeof fetch
}

describe('provenance gate', () => {
  it('skips repos without an enabled config', async () => {
    const repo = await fixtureRepo()
    expect(await readProvenanceConfig(repo)).toBeNull()
    const result = await checkRangeProvenance({
      repoRoot: repo,
      base: 'HEAD~1',
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      fetchFn: mockFetch(() => {
        throw new Error('must not call the server')
      }),
    })
    expect(result).toMatchObject({ enabled: false, pass: true })
  })

  it('passes human commits and verifies stamped ones', async () => {
    const repo = await fixtureRepo()
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    await commit(repo, 'setup.txt', 'setup')
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo })
      .toString()
      .trim()
    await commit(repo, 'a.txt', 'docs: human work')
    const stamped = await commit(
      repo,
      'b.txt',
      'feat: worker change\n\n876-Execution: agex_1\n876-Admission: admitted\n'
    )
    const commitTime = Number(
      execFileSync('git', ['log', '-1', '--format=%ct', stamped], {
        cwd: repo,
      })
        .toString()
        .trim()
    )
    const seen: string[] = []
    const fetchFn = mockFetch((path) => {
      seen.push(path)
      if (path === '/delivery/executions/agex_1')
        return { status: 200, data: { id: 'agex_1', runId: 'imprun_1' } }
      if (path === '/delivery/runs/imprun_1')
        return { status: 200, data: { id: 'imprun_1', projectId: 'prj_1' } }
      if (path === '/runtime/executions/agex_1/observer')
        return { status: 200, data: { observer: { id: 'rtobs_1' } } }
      if (path === '/runtime/executions/agex_1/turns')
        return {
          status: 200,
          data: [{ startedAt: commitTime - 60 }],
        }
      throw new Error(`unexpected path ${path}`)
    })
    const result = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      fetchFn,
    })
    expect(result).toMatchObject({
      enabled: true,
      projectId: 'prj_1',
      commits: 2,
      stamped: 1,
      pass: true,
    })
    expect(result.verdicts.map((verdict) => verdict.reason).sort()).toEqual([
      'observed',
      'unstamped-human',
    ])
    // The human commit triggers no server reads.
    expect(seen).toHaveLength(4)
  })

  it('fails unknown, cross-project, and unobserved executions', async () => {
    const repo = await fixtureRepo()
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    await commit(repo, 'a.txt', 'first')
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo })
      .toString()
      .trim()
    await commit(
      repo,
      'b.txt',
      'feat: ghost work\n\n876-Execution: agex_ghost\n'
    )
    const ghost = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      fetchFn: mockFetch((path) => {
        if (path === '/delivery/executions/agex_ghost')
          return { status: 404, data: null }
        throw new Error(`unexpected path ${path}`)
      }),
    })
    expect(ghost.pass).toBe(false)
    expect(ghost.verdicts[0]).toMatchObject({
      executionId: 'agex_ghost',
      reason: 'execution-unknown',
    })

    const cross = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      fetchFn: mockFetch((path) => {
        if (path === '/delivery/executions/agex_ghost')
          return { status: 200, data: { id: 'agex_ghost', runId: 'run_x' } }
        if (path === '/delivery/runs/run_x')
          return { status: 200, data: { id: 'run_x', projectId: 'prj_other' } }
        throw new Error(`unexpected path ${path}`)
      }),
    })
    expect(cross.verdicts[0]).toMatchObject({ reason: 'cross-project' })

    const stale = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      fetchFn: mockFetch((path) => {
        if (path === '/delivery/executions/agex_ghost')
          return { status: 200, data: { id: 'agex_ghost', runId: 'run_x' } }
        if (path === '/delivery/runs/run_x')
          return { status: 200, data: { id: 'run_x', projectId: 'prj_1' } }
        if (path === '/runtime/executions/agex_ghost/observer')
          return { status: 200, data: { observer: { id: 'rtobs_1' } } }
        if (path === '/runtime/executions/agex_ghost/turns')
          return { status: 200, data: [{ startedAt: 1 }] }
        throw new Error(`unexpected path ${path}`)
      }),
    })
    expect(stale.verdicts[0]).toMatchObject({ reason: 'unobserved-window' })
  })

  it('fails closed on server outages', async () => {
    const repo = await fixtureRepo()
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    await commit(repo, 'a.txt', 'first')
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo })
      .toString()
      .trim()
    await commit(repo, 'b.txt', 'feat: x\n\n876-Execution: agex_1\n')
    await expect(
      checkRangeProvenance({
        repoRoot: repo,
        base,
        head: 'HEAD',
        organizationId: 'org_1',
        apiUrl: 'http://localhost:4030',
        secretKey: 'secret',
        fetchFn: mockFetch(() => ({ status: 500, data: null })),
      })
    ).rejects.toBeInstanceOf(ProvenanceInfraError)
  })
})

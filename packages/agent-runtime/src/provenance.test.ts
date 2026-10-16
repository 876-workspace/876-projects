import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ServiceCredential } from '@876/core/service-auth/client'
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

function stubCredential(): ServiceCredential {
  return {
    headersFor: async () => ({
      data: { authorization: 'Bearer test' },
      error: null,
    }),
  }
}

function mockFetch(
  handler: (path: string, body?: unknown) => { status: number; data: unknown }
): typeof fetch {
  return (async (url: unknown, init?: { body?: string }) => {
    const path = String(url).replace(
      /^https?:\/\/[^/]+\/v1\/organizations\/[^/]+/,
      ''
    )
    const { status, data } = handler(
      path,
      init?.body ? (JSON.parse(init.body) as unknown) : undefined
    )
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => ({ data }),
    }
  }) as unknown as typeof fetch
}

function attestedHandler(attested: Record<string, boolean>) {
  return (path: string) => {
    if (path.startsWith('/runtime/provenance/attestations')) {
      const sha = new URL(path, 'http://local').searchParams.get('commitSha')
      return { status: 200, data: { attested: attested[sha ?? ''] ?? false } }
    }
    throw new Error(`unexpected path ${path}`)
  }
}

describe('provenance gate', () => {
  it('skips repos without an enabled config', async () => {
    const repo = await fixtureRepo()
    expect(await readProvenanceConfig(repo)).toBeNull()
    const base = await commit(repo, 'a.txt', 'first')
    const result = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      credential: stubCredential(),
      fetchFn: mockFetch(() => {
        throw new Error('must not call the server')
      }),
    })
    expect(result).toMatchObject({ enabled: false, pass: true })
  })

  it('treats enrollment on the protected base as authoritative', async () => {
    const repo = await fixtureRepo()
    await writeFile(
      join(repo, '.876-provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    execFileSync('git', ['add', '.876-provenance.json'], { cwd: repo })
    const base = await commit(repo, 'a.txt', 'enroll')
    // A PR that deletes its head config cannot disable the gate: the base
    // enrollment still applies.
    await rm(join(repo, '.876-provenance.json'))
    await commit(repo, 'b.txt', 'docs: human work')
    const result = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      credential: stubCredential(),
      fetchFn: mockFetch(attestedHandler({})),
    })
    expect(result).toMatchObject({ enabled: true, projectId: 'prj_1' })
    expect(result.verdicts[0]).toMatchObject({
      reason: 'human-attestation-required',
    })
  })

  it('requires attestation for unstamped commits and verifies segments', async () => {
    const repo = await fixtureRepo()
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    const base = await commit(repo, 'setup.txt', 'setup')
    const human = await commit(repo, 'a.txt', 'docs: human work')
    await commit(
      repo,
      'b.txt',
      'feat: worker change\n\n876-Execution: agex_1\n876-Admission: aseg_1\n'
    )
    const seen: string[] = []
    const check = async (attested: Record<string, boolean>) =>
      checkRangeProvenance({
        repoRoot: repo,
        base,
        head: 'HEAD',
        organizationId: 'org_1',
        apiUrl: 'http://localhost:4030',
        secretKey: 'secret',
        credential: stubCredential(),
        fetchFn: mockFetch((path, body) => {
          seen.push(path)
          if (path.startsWith('/runtime/provenance/attestations')) {
            const sha = new URL(path, 'http://local').searchParams.get(
              'commitSha'
            )
            return {
              status: 200,
              data: { attested: attested[sha ?? ''] ?? false },
            }
          }
          if (path === '/runtime/provenance/check') {
            expect(body).toMatchObject({
              projectId: 'prj_1',
              executionId: 'agex_1',
              segmentId: 'aseg_1',
            })
            return { status: 200, data: { pass: true, reason: 'covered' } }
          }
          throw new Error(`unexpected path ${path}`)
        }),
      })
    // Every commit is attestation-checked; the unstamped commit fails
    // without an explicit human attestation instead of passing as human.
    const unattested = await check({})
    expect(unattested).toMatchObject({
      enabled: true,
      projectId: 'prj_1',
      commits: 2,
      stamped: 1,
      pass: false,
    })
    expect(unattested.verdicts.map((verdict) => verdict.reason).sort()).toEqual(
      ['covered', 'human-attestation-required']
    )
    expect(
      seen.filter((path) => path.startsWith('/runtime/provenance/attestations'))
    ).toHaveLength(2)
    const attested = await check({ [human]: true })
    expect(attested.pass).toBe(true)
    expect(attested.verdicts.map((verdict) => verdict.reason).sort()).toEqual([
      'covered',
      'human-attested',
    ])
  })

  it('fails commits without a covering admission segment', async () => {
    const repo = await fixtureRepo()
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    const base = await commit(repo, 'a.txt', 'first')
    await commit(
      repo,
      'b.txt',
      'feat: legacy stamp\n\n876-Execution: agex_1\n876-Admission: admitted\n'
    )
    const legacy = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      credential: stubCredential(),
      fetchFn: mockFetch(attestedHandler({})),
    })
    expect(legacy.pass).toBe(false)
    expect(legacy.verdicts[0]).toMatchObject({
      executionId: 'agex_1',
      reason: 'admission-segment-required',
    })

    await commit(
      repo,
      'c.txt',
      'feat: gapped work\n\n876-Execution: agex_1\n876-Admission: aseg_9\n'
    )
    const gapped = await checkRangeProvenance({
      repoRoot: repo,
      base,
      head: 'HEAD',
      organizationId: 'org_1',
      apiUrl: 'http://localhost:4030',
      secretKey: 'secret',
      credential: stubCredential(),
      fetchFn: mockFetch((path) => {
        if (path.startsWith('/runtime/provenance/attestations'))
          return { status: 200, data: { attested: false } }
        if (path === '/runtime/provenance/check')
          return { status: 200, data: { pass: false, reason: 'segment-gap' } }
        throw new Error(`unexpected path ${path}`)
      }),
    })
    expect(gapped.pass).toBe(false)
    expect(gapped.verdicts.map((verdict) => verdict.reason).sort()).toEqual([
      'admission-segment-required',
      'segment-gap',
    ])
  })

  it('fails closed on server outages', async () => {
    const repo = await fixtureRepo()
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    const base = await commit(repo, 'a.txt', 'first')
    await commit(repo, 'b.txt', 'feat: x\n\n876-Execution: agex_1\n')
    await expect(
      checkRangeProvenance({
        repoRoot: repo,
        base,
        head: 'HEAD',
        organizationId: 'org_1',
        apiUrl: 'http://localhost:4030',
        secretKey: 'secret',
        credential: stubCredential(),
        fetchFn: mockFetch(() => ({ status: 500, data: null })),
      })
    ).rejects.toBeInstanceOf(ProvenanceInfraError)
  })
})

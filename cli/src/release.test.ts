import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ChangeEntry,
  Release,
  ReleaseDetail,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects'

import type { CliOutput } from './cli.js'
import type { DelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import { commandRelease, type ReleaseCommandDeps } from './release.js'

function createOutput(): { out: CliOutput; logs: string[] } {
  const logs: string[] = []
  return {
    out: {
      log: (m) => logs.push(m),
    },
    logs,
  }
}

function makeEnv(homeDir: string): HostEnvironment {
  return {
    homeDir,
    pathDirs: [],
    platform: 'linux',
    pathSeparator: ':',
  }
}

function gitSync(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function createTempRepo(): {
  repoRoot: string
  bareRemote: string
  cleanup: () => void
} {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'eight76-release-test-'))
  const bareRemote = path.join(base, 'origin.git')
  const repoRoot = path.join(base, 'repo')

  fs.mkdirSync(bareRemote, { recursive: true })
  gitSync(['init', '--bare', '--initial-branch=main'], bareRemote)

  fs.mkdirSync(repoRoot, { recursive: true })
  gitSync(['init', '--initial-branch=main'], repoRoot)
  gitSync(['config', 'user.email', 'test@example.com'], repoRoot)
  gitSync(['config', 'user.name', 'Test User'], repoRoot)
  gitSync(['remote', 'add', 'origin', bareRemote], repoRoot)

  fs.mkdirSync(path.join(repoRoot, '.changeset'), { recursive: true })
  fs.mkdirSync(path.join(repoRoot, 'packages', 'sdk'), { recursive: true })
  fs.mkdirSync(path.join(repoRoot, 'apps', 'api'), { recursive: true })
  fs.mkdirSync(path.join(repoRoot, '.agents'), { recursive: true })

  fs.writeFileSync(
    path.join(repoRoot, 'package.json'),
    JSON.stringify({ name: 'root', private: true }, null, 2) + '\n'
  )
  fs.writeFileSync(
    path.join(repoRoot, 'packages', 'sdk', 'package.json'),
    JSON.stringify(
      { name: '@repo/sdk', version: '0.1.0', private: false },
      null,
      2
    ) + '\n'
  )
  fs.writeFileSync(
    path.join(repoRoot, 'apps', 'api', 'package.json'),
    JSON.stringify(
      { name: '@repo/api', version: '0.1.0', private: true },
      null,
      2
    ) + '\n'
  )
  fs.writeFileSync(
    path.join(repoRoot, '.changeset', 'config.json'),
    JSON.stringify({ baseBranch: 'main' }, null, 2) + '\n'
  )
  fs.writeFileSync(
    path.join(repoRoot, '.agents', '876.lock'),
    JSON.stringify(
      {
        organization: 'org_1',
        generatedAt: '2026-01-01T00:00:00.000Z',
        files: [
          {
            path: '.agents/rules/versions.md',
            slug: 'versions',
            revision: 2,
            sha256: 'abc',
          },
        ],
      },
      null,
      2
    ) + '\n'
  )

  gitSync(['add', '-A'], repoRoot)
  gitSync(['commit', '-m', 'chore: initial'], repoRoot)
  gitSync(['push', '-u', 'origin', 'main'], repoRoot)

  return {
    repoRoot,
    bareRemote,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  }
}

function makeUnit(
  overrides: Partial<ReleaseUnit> & Pick<ReleaseUnit, 'id' | 'tagPrefix'>
): ReleaseUnit {
  const { id, tagPrefix, ...rest } = overrides
  return {
    object: 'projects.release_unit',
    tenantId: 'org_1',
    id,
    projectId: 'prj_1',
    softwareEntityId: `se_${id}`,
    packageName: `@repo/${tagPrefix}`,
    repositoryId: null,
    tagPrefix,
    sourcePath: null,
    distribution: 'npm',
    releasePolicy: 'manual',
    deployConfig: null,
    notesTemplate: null,
    publicChangelog: false,
    createdAt: 1000,
    updatedAt: 1000,
    ...rest,
  }
}

function makeMockApi(options?: {
  units?: ReleaseUnit[]
  releases?: Release[]
  changeEntries?: ChangeEntry[]
  statuses?: Record<string, ReleaseUnitStatus>
  impact?: unknown
}) {
  const units = options?.units ?? [
    makeUnit({
      id: 'ru_sdk',
      tagPrefix: 'sdk',
      packageName: '@repo/sdk',
      sourcePath: 'packages/sdk',
    }),
    makeUnit({
      id: 'ru_api',
      tagPrefix: 'api',
      packageName: '@repo/api',
      sourcePath: 'apps/api',
      distribution: 'netlify',
    }),
  ]
  const releases: Release[] = [...(options?.releases ?? [])]
  const changeEntries: ChangeEntry[] = [...(options?.changeEntries ?? [])]
  const linkedIssues: Array<{ identifier: string; releaseId: string | null }> =
    []
  let nextReleaseNum = 1
  let nextEntryNum = 1

  const ok = <T>(data: T) => Promise.resolve({ data, error: null })

  const api = {
    organizationId: 'org_1',
    userId: 'usr_1',
    projects: {
      projects: {
        list: vi.fn(() =>
          ok({
            object: 'list',
            data: [{ id: 'prj_1', key: 'PRJ', name: 'Test Project' }],
            has_more: false,
          })
        ),
      },
      software: {
        list: vi.fn(() => ok({ object: 'list', data: [], has_more: false })),
      },
      goals: {
        list: vi.fn(() =>
          ok({
            object: 'list',
            data: [{ id: 'gol_1', name: 'Q1' }],
            has_more: false,
          })
        ),
      },
      issues: {
        update: vi.fn(
          (_org: string, id: string, input: { releaseId?: string | null }) => {
            linkedIssues.push({
              identifier: id,
              releaseId: input.releaseId ?? null,
            })
            return ok({
              id,
              identifier: id,
              releaseId: input.releaseId ?? null,
            })
          }
        ),
      },
      releaseUnits: {
        list: vi.fn(() => ok({ items: units })),
        status: vi.fn((_org: string, _proj: string, unitId: string) => {
          if (options?.statuses?.[unitId]) return ok(options.statuses[unitId]!)
          const u = units.find((item) => item.id === unitId)!
          const status: ReleaseUnitStatus = {
            unit: u,
            proposedVersion: '0.1.0',
            pending: changeEntries.filter(
              (e) => e.releaseUnitId === unitId && !e.releaseId
            ),
            current: [],
            consumers: [],
            readiness: null,
          }
          return ok(status)
        }),
        compare: vi.fn(() =>
          ok({
            unit: 'sdk',
            from: '0.1.0',
            to: '0.2.0',
            entries: [
              {
                id: 'ce_1',
                summary: 'add feature',
                category: 'feat',
                breaking: false,
                version: '0.2.0',
              },
            ],
            breaking: [],
            migrations: ['apps/api/prisma/migrations/001/migration.sql'],
            billOfMaterials: [
              {
                package: '@repo/sdk',
                change: 'updated',
                from: '0.1.0',
                to: '0.2.0',
              },
            ],
          })
        ),
        impact: vi.fn(() =>
          ok(
            options?.impact ?? {
              unit: 'sdk',
              consumers: [
                {
                  unit: 'api',
                  projectId: 'prj_1',
                  projectName: 'Test Project',
                  depth: 1,
                  via: 'sdk',
                  productionVersion: '0.1.0',
                  source: 'workspace',
                },
                {
                  unit: 'web',
                  projectId: 'prj_1',
                  projectName: 'Test Project',
                  depth: 2,
                  via: 'api',
                  productionVersion: null,
                  source: 'registry',
                },
              ],
            }
          )
        ),
        createImpactGoal: vi.fn(() =>
          ok({
            goalId: 'gol_impact_1',
            issues: [{ identifier: 'PRJ-42', unit: 'api' }],
          })
        ),
      },
      changeEntries: {
        list: vi.fn((_org: string, _proj: string, unitId: string) => {
          const filtered = changeEntries.filter(
            (e) => e.releaseUnitId === unitId
          )
          return ok(filtered)
        }),
        create: vi.fn(
          (
            _org: string,
            _proj: string,
            unitId: string,
            input: Record<string, unknown>
          ) => {
            const entry = {
              object: 'projects.change_entry',
              id: `ce_${nextEntryNum++}`,
              releaseUnitId: unitId,
              releaseId: null,
              issueId: null,
              commitSha: null,
              source: (input.source as string | undefined) ?? '',
              summary: String(input.summary),
              bump: (input.bump as 'minor' | 'patch') ?? 'patch',
              category: (input.category as ChangeEntry['category']) ?? 'added',
              breaking: Boolean(input.breaking),
              prUrl: (input.prUrl as string | undefined) ?? null,
              createdAt: 1000,
            } as unknown as ChangeEntry
            changeEntries.push(entry)
            return ok(entry)
          }
        ),
      },
      releases: {
        list: vi.fn(
          (
            _org: string,
            _proj: string,
            query?: { unit?: string; status?: Release['status'] }
          ) => {
            const items = releases.filter((r) => {
              if (query?.unit && r.releaseUnitId !== query.unit) return false
              if (query?.status && r.status !== query.status) return false
              return true
            })
            return ok({
              object: 'list',
              data: items,
              has_more: false,
              total_count: items.length,
            })
          }
        ),
        prepare: vi.fn(
          (
            _org: string,
            _proj: string,
            unitId: string,
            input?: { pre?: 'alpha' | 'beta' }
          ) => {
            const unattached = changeEntries.filter(
              (e) => e.releaseUnitId === unitId && !e.releaseId
            )
            const version = input?.pre ? `0.2.0-${input.pre}.0` : '0.1.0'
            const rel = {
              object: 'projects.release',
              tenantId: 'org_1',
              projectId: 'prj_1',
              id: `rel_${nextReleaseNum++}`,
              releaseUnitId: unitId,
              name: `${unitId} ${version}`,
              description: null,
              version,
              channel: input?.pre ?? 'stable',
              status: 'draft',
              tag: null,
              commitSha: null,
              artifact: null,
              billOfMaterials: null,
              notes: null,
              standardsSnapshot: null,
              releasedAt: null,
              createdAt: 1000,
              updatedAt: 1000,
              revision: 1,
            } as unknown as Release
            for (const e of unattached) e.releaseId = rel.id
            releases.unshift(rel)
            return ok(rel)
          }
        ),
        retrieve: vi.fn((_org: string, _proj: string, releaseId: string) => {
          const rel = releases.find((r) => r.id === releaseId)!
          const detail: ReleaseDetail = {
            ...rel,
            changeEntries: changeEntries.filter(
              (e) => e.releaseId === releaseId
            ),
            deployments: [],
            readiness: {
              state: rel.status === 'candidate' ? 'ready' : 'blocked',
              items: [],
            },
          }
          return ok(detail)
        }),
        update: vi.fn(
          (
            _org: string,
            _proj: string,
            releaseId: string,
            input: Record<string, unknown>
          ) => {
            const rel = releases.find((r) => r.id === releaseId)!
            Object.assign(rel, input)
            rel.revision += 1
            return ok({ ...rel })
          }
        ),
      },
    },
  }

  return {
    api: api as unknown as DelegationApi,
    mocks: api,
    releases,
    changeEntries,
    linkedIssues,
  }
}

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()!()
  }
})

describe('eight76 release CLI', () => {
  it('status shows remote + local changesets, behind consumers, and always exits 0', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'local-one.md'),
      '---\n"@repo/sdk": patch\n---\n\nAdd local helper\n'
    )

    const apiUnit = makeUnit({
      id: 'ru_api',
      tagPrefix: 'api',
      sourcePath: 'apps/api',
    })
    const { api } = makeMockApi({
      statuses: {
        ru_sdk: {
          unit: makeUnit({
            id: 'ru_sdk',
            tagPrefix: 'sdk',
            sourcePath: 'packages/sdk',
          }),
          proposedVersion: '0.1.0',
          pending: [
            {
              object: 'projects.change_entry',
              id: 'ce_remote_1',
              releaseUnitId: 'ru_sdk',
              releaseId: null,
              issueId: null,
              commitSha: null,
              source: 'remote.md:@repo/sdk',
              summary: 'Remote breaking entry',
              bump: 'minor',
              category: 'changed',
              breaking: true,
              prUrl: null,
              createdAt: 1000,
            } as unknown as ChangeEntry,
          ],
          current: [],
          consumers: [
            {
              unit: apiUnit,
              installedVersion: '0.0.9',
              behind: 2,
              breakingAvailable: true,
            },
          ],
          readiness: null,
        },
        ru_api: {
          unit: apiUnit,
          proposedVersion: '0.1.1',
          pending: [],
          current: [],
          consumers: [],
          readiness: null,
        },
      },
      releases: [
        {
          object: 'projects.release',
          tenantId: 'org_1',
          projectId: 'prj_1',
          id: 'rel_0',
          releaseUnitId: 'ru_api',
          name: 'api 0.1.0',
          description: null,
          version: '0.1.0',
          channel: 'stable',
          status: 'released',
          tag: 'api@0.1.0',
          commitSha: 'abc',
          artifact: null,
          billOfMaterials: null,
          notes: null,
          standardsSnapshot: null,
          releasedAt: 1000,
          createdAt: 1000,
          updatedAt: 1000,
          revision: 1,
        } as unknown as Release,
      ],
    })

    const { out, logs } = createOutput()
    const code = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['status', '--project', 'PRJ'],
      {
        cwd: repo.repoRoot,
        api,
        originUrl: 'https://projects.example.com',
      }
    )

    expect(code).toBe(0)
    expect(logs.join('\n')).toContain(
      'sdk  unreleased  →  0.1.0  (2 changes, breaking)'
    )
    expect(logs.join('\n')).toContain('  Add local helper (local)')
    expect(logs.join('\n')).toContain('  api runs 0.0.9 (2 behind)')

    // No creds still exits 0
    const { out: noCredsOut } = createOutput()
    const noCredsCode = await commandRelease(
      makeEnv(repo.repoRoot),
      noCredsOut,
      ['status'],
      {
        cwd: repo.repoRoot,
        api: null,
      }
    )
    expect(noCredsCode).toBe(0)
  })

  it('status supports --compare and hotfix branch commit badge', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    gitSync(['tag', '-a', 'api@0.1.0', '-m', 'api 0.1.0'], repo.repoRoot)
    gitSync(['checkout', '-b', 'release/api-0.1', 'api@0.1.0'], repo.repoRoot)
    fs.writeFileSync(
      path.join(repo.repoRoot, 'apps', 'api', 'fix.txt'),
      'fix\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'fix: hotfix commit'], repo.repoRoot)

    const { api } = makeMockApi()
    const { out, logs } = createOutput()
    const code = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['status', 'api', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(code).toBe(0)
    expect(logs.join('\n')).toContain('hotfix')

    const { out: cmpOut, logs: cmpLogs } = createOutput()
    const cmpCode = await commandRelease(
      makeEnv(repo.repoRoot),
      cmpOut,
      ['status', 'sdk', '--compare', '0.1.0', '0.2.0', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(cmpCode).toBe(0)
    expect(cmpLogs.join('\n')).toContain(
      'sdk: 0.1.0 → 0.2.0 (1 changes, 0 breaking)'
    )
  })

  it('prepare enforces clean tree and default branch guards unless --force', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    gitSync(['checkout', '-b', 'feature/x'], repo.repoRoot)
    const { api } = makeMockApi()

    const { out, logs } = createOutput()
    const branchCode = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['prepare', 'sdk', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(branchCode).toBe(1)
    expect(logs.join('\n')).toContain('feature/x')

    gitSync(['checkout', 'main'], repo.repoRoot)
    fs.writeFileSync(path.join(repo.repoRoot, 'dirty.txt'), 'dirty\n')
    const { out: dirtyOut, logs: dirtyLogs } = createOutput()
    const dirtyCode = await commandRelease(
      makeEnv(repo.repoRoot),
      dirtyOut,
      ['prepare', 'sdk', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(dirtyCode).toBe(1)
    expect(dirtyLogs.join('\n')).toContain('working tree is not clean')
  })

  it('prepare blocks local file:/link: dependencies (local dep guard)', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, 'packages', 'sdk', 'package.json'),
      JSON.stringify(
        {
          name: '@repo/sdk',
          version: '0.1.0',
          dependencies: { '@repo/local': 'file:../../../outside-local' },
        },
        null,
        2
      ) + '\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'chore: add local dep'], repo.repoRoot)

    const { api } = makeMockApi()
    const { out, logs } = createOutput()
    const code = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['prepare', 'sdk', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(code).toBe(1)
    expect(logs.join('\n')).toContain('a path outside this repository')
  })

  it('prepare syncs idempotently, isolates unchosen changesets, creates commit, links Issues, and detects migrations', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'shared.md'),
      '---\n"@repo/sdk": minor\n"@repo/api": patch\n---\n\nAdd shared endpoint\n'
    )
    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'api-only.md'),
      '---\n"@repo/api": patch\n---\n\nAPI only tweak\n'
    )
    fs.mkdirSync(
      path.join(
        repo.repoRoot,
        'packages',
        'sdk',
        'prisma',
        'migrations',
        '001_init'
      ),
      {
        recursive: true,
      }
    )
    fs.writeFileSync(
      path.join(
        repo.repoRoot,
        'packages',
        'sdk',
        'prisma',
        'migrations',
        '001_init',
        'migration.sql'
      ),
      'CREATE TABLE t (id INT);'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(
      ['commit', '-m', 'feat: add endpoint\n\nFixes PRJ-12'],
      repo.repoRoot
    )

    const loginHome = path.join(repo.repoRoot, '.git', 'login-home')
    const credentialsDir = path.join(loginHome, '.config', '876')
    fs.mkdirSync(credentialsDir, { recursive: true })
    fs.writeFileSync(
      path.join(credentialsDir, 'credentials.json'),
      JSON.stringify({
        version: 2,
        active: 'login',
        apiKey: 'a'.repeat(64),
        organizationId: 'org_local',
        apiUrl: 'http://localhost:4030',
        connect: {
          origin: 'https://old-connect.example.test',
          tokens: { accessToken: 'fixture-token', expiresAt: 1_800_000_000 },
        },
      })
    )

    const { api, mocks, linkedIssues, releases } = makeMockApi()
    const execMock: ReleaseCommandDeps['exec'] = vi.fn(
      async (_cmd, execArgs) => {
        if (execArgs[0] === 'changeset' && execArgs[1] === 'version') {
          // Assert unchosen api-only.md was isolated out and shared.md split to @repo/sdk only
          expect(
            fs.existsSync(path.join(repo.repoRoot, '.changeset', 'api-only.md'))
          ).toBe(false)
          const sharedText = fs.readFileSync(
            path.join(repo.repoRoot, '.changeset', 'shared.md'),
            'utf8'
          )
          expect(sharedText).toContain('"@repo/sdk"')
          expect(sharedText).not.toContain('"@repo/api"')
          fs.unlinkSync(path.join(repo.repoRoot, '.changeset', 'shared.md'))
          fs.writeFileSync(
            path.join(repo.repoRoot, 'packages', 'sdk', 'package.json'),
            JSON.stringify(
              { name: '@repo/sdk', version: '0.2.0', private: false },
              null,
              2
            ) + '\n'
          )
          fs.writeFileSync(
            path.join(repo.repoRoot, 'packages', 'sdk', 'CHANGELOG.md'),
            '# @repo/sdk\n\n## 0.2.0\n\n- Add shared endpoint\n'
          )
          return { stdout: '', stderr: '', exitCode: 0 }
        }
        return { stdout: '', stderr: '', exitCode: 0 }
      }
    )

    const { out, logs } = createOutput()
    const code = await commandRelease(
      makeEnv(loginHome),
      out,
      ['prepare', 'sdk', '--version', '0.2.0', '--commit', '--project', 'PRJ'],
      {
        cwd: repo.repoRoot,
        api,
        env: { PROJECTS_PUBLIC_URL: 'https://projects.example.test/' },
        exec: execMock,
      }
    )

    expect(code).toBe(0)
    // Restored unchosen api-only.md
    expect(
      fs.existsSync(path.join(repo.repoRoot, '.changeset', 'api-only.md'))
    ).toBe(true)
    // Issue linked via commit magic word
    expect(linkedIssues).toContainEqual({
      identifier: 'PRJ-12',
      releaseId: releases[0]!.id,
    })
    // Change entry created once for sdk only
    expect(mocks.projects.changeEntries.create).toHaveBeenCalledTimes(1)
    expect(logs.join('\n')).toContain('Prepared sdk 0.2.0')
    expect(logs.join('\n')).toContain(
      `Candidate: https://projects.example.test/projects/prj_1/releases/${releases[0]!.id}`
    )
    expect(logs.join('\n')).toContain('Linked 1 Issues')
    expect(logs.join('\n')).toContain('This release includes 1 migrations:')
    // Commit created
    expect(gitSync(['log', '-1', '--format=%s'], repo.repoRoot)).toBe(
      'release: sdk@0.2.0'
    )
    expect(releases[0]!.status).toBe('candidate')
  })

  it('prepare --pre alpha passes prerelease option, and second run promotes matching draft commit', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'feat.md'),
      '---\n"@repo/sdk": minor\n---\n\nAlpha work\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'feat: alpha work'], repo.repoRoot)

    const { api, releases } = makeMockApi()
    const execMock: ReleaseCommandDeps['exec'] = vi.fn(
      async (_cmd, execArgs) => {
        if (execArgs[0] === 'changeset' && execArgs[1] === 'version') {
          fs.writeFileSync(
            path.join(repo.repoRoot, 'packages', 'sdk', 'package.json'),
            JSON.stringify(
              { name: '@repo/sdk', version: '0.2.0-alpha.0', private: false },
              null,
              2
            ) + '\n'
          )
        }
        return {
          stdout: '',
          stderr: '',
          exitCode: 0,
        }
      }
    )

    // First run without --commit leaves draft and dirty files (we simulate user committing release commit)
    const { out: out1, logs: logs1 } = createOutput()
    const code1 = await commandRelease(
      makeEnv(repo.repoRoot),
      out1,
      ['prepare', 'sdk', '--pre', 'alpha', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execMock }
    )
    expect(code1).toBe(0)
    expect(releases[0]!.version).toBe('0.2.0-alpha.0')
    expect(releases[0]!.status).toBe('draft')
    expect(logs1.join('\n')).toContain(
      'git commit -m "release: sdk@0.2.0-alpha.0"'
    )

    // User makes the release commit; second run promotes draft -> candidate
    fs.writeFileSync(
      path.join(repo.repoRoot, 'packages', 'sdk', 'CHANGELOG.md'),
      '## 0.2.0-alpha.0\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'release: sdk@0.2.0-alpha.0'], repo.repoRoot)

    const { out: out2, logs: logs2 } = createOutput()
    const code2 = await commandRelease(
      makeEnv(repo.repoRoot),
      out2,
      ['prepare', 'sdk', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execMock }
    )
    expect(code2).toBe(0)
    expect(releases[0]!.status).toBe('candidate')
    expect(logs2.join('\n')).toContain('Prepared sdk 0.2.0-alpha.0')
  })

  it('prepare restores changesets even if changeset version fails', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'sdk.md'),
      '---\n"@repo/sdk": patch\n---\n\nFix\n'
    )
    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'api.md'),
      '---\n"@repo/api": patch\n---\n\nAPI fix\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'fix: both'], repo.repoRoot)

    const { api } = makeMockApi()
    const execFail: ReleaseCommandDeps['exec'] = vi.fn(async () => ({
      stdout: '',
      stderr: 'changeset crash',
      exitCode: 1,
    }))

    const { out } = createOutput()
    const code = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['prepare', 'sdk', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execFail }
    )
    expect(code).toBe(1)
    expect(
      fs.existsSync(path.join(repo.repoRoot, '.changeset', 'api.md'))
    ).toBe(true)
    expect(
      fs.existsSync(path.join(repo.repoRoot, '.changeset', 'sdk.md'))
    ).toBe(true)
  })

  it('prepare --at <sha> cuts release from an earlier commit via temporary worktree', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, '.changeset', 'cut.md'),
      '---\n"@repo/sdk": patch\n---\n\nEarlier cut\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'feat: cut target'], repo.repoRoot)
    const cutSha = gitSync(['rev-parse', 'HEAD'], repo.repoRoot)

    fs.writeFileSync(path.join(repo.repoRoot, 'later.txt'), 'later\n')
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'chore: later'], repo.repoRoot)
    const headBefore = gitSync(['rev-parse', 'HEAD'], repo.repoRoot)

    const { api, releases } = makeMockApi()
    const execMock: ReleaseCommandDeps['exec'] = vi.fn(
      async (_cmd, execArgs) => {
        if (execArgs[0] === 'changeset' && execArgs[1] === 'version') {
          fs.writeFileSync(
            path.join(repo.repoRoot, 'packages', 'sdk', 'package.json'),
            JSON.stringify(
              { name: '@repo/sdk', version: '0.2.0-alpha.0', private: false },
              null,
              2
            ) + '\n'
          )
        }
        return {
          stdout: '',
          stderr: '',
          exitCode: 0,
        }
      }
    )

    const { out, logs } = createOutput()
    const code = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['prepare', 'sdk', '--at', cutSha, '--commit', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execMock }
    )
    expect(code).toBe(0)
    expect(gitSync(['rev-parse', 'HEAD'], repo.repoRoot)).toBe(headBefore)
    expect(releases[0]!.commitSha).not.toBe(headBefore)
    expect(logs.join('\n')).toContain('Prepared sdk')
  })

  it('publish records BOM, artifact, standards snapshot, tags/pushes idempotently, gates --npm, and reads CHANGELOG', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    fs.writeFileSync(
      path.join(repo.repoRoot, 'packages', 'sdk', 'CHANGELOG.md'),
      '# @repo/sdk\n\n## 0.1.0\n\n- Initial release\n'
    )
    gitSync(['add', '-A'], repo.repoRoot)
    gitSync(['commit', '-m', 'release: sdk@0.1.0'], repo.repoRoot)
    const headSha = gitSync(['rev-parse', 'HEAD'], repo.repoRoot)

    const candidate = {
      object: 'projects.release',
      tenantId: 'org_1',
      projectId: 'prj_1',
      id: 'rel_pub_1',
      releaseUnitId: 'ru_sdk',
      name: 'sdk 0.1.0',
      description: null,
      version: '0.1.0',
      channel: 'stable',
      status: 'candidate',
      tag: null,
      commitSha: headSha,
      artifact: null,
      billOfMaterials: null,
      notes: null,
      standardsSnapshot: null,
      releasedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
      revision: 1,
    } as unknown as Release
    const { api, mocks, releases } = makeMockApi({ releases: [candidate] })

    const npmPublishCalls: string[][] = []
    const execMock: ReleaseCommandDeps['exec'] = vi.fn(async (cmd, args) => {
      if (cmd === 'pnpm' && args[0] === 'list') {
        return { stdout: '[]', stderr: '', exitCode: 0 }
      }
      if (cmd === 'pnpm' && args[0] === 'pack') {
        const dest = args[args.indexOf('--pack-destination') + 1]!
        fs.writeFileSync(path.join(dest, 'repo-sdk-0.1.0.tgz'), 'tarball-bytes')
        return { stdout: 'repo-sdk-0.1.0.tgz\n', stderr: '', exitCode: 0 }
      }
      if (cmd === 'pnpm' && args[0] === 'publish') {
        npmPublishCalls.push(args)
        return { stdout: '', stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    })

    // First publish without --npm
    const { out, logs } = createOutput()
    const code1 = await commandRelease(
      makeEnv(repo.repoRoot),
      out,
      ['publish', 'sdk', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execMock }
    )
    expect(code1).toBe(0)
    expect(npmPublishCalls).toHaveLength(0)
    expect(gitSync(['tag', '-l', 'sdk@0.1.0'], repo.repoRoot)).toBe('sdk@0.1.0')
    expect(releases[0]!.status).toBe('released')
    expect(releases[0]!.standardsSnapshot).toMatchObject({
      organization: 'org_1',
    })
    expect(releases[0]!.notes).toMatchObject({
      changelog: {
        state: 'approved',
        markdown: expect.stringContaining('Initial release'),
      },
    })
    expect(logs.join('\n')).toMatch(
      /Published sdk 0\.1\.0: tag sdk@0\.1\.0, sha256 [a-f0-9]{12}\. Not deployed\./
    )

    // Scenario G: reset status back to candidate (as if PATCH failed mid-publish) and re-run with --npm
    releases[0]!.status = 'candidate'
    const { out: out2 } = createOutput()
    const code2 = await commandRelease(
      makeEnv(repo.repoRoot),
      out2,
      ['publish', 'sdk', '--npm', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execMock }
    )
    expect(code2).toBe(0)
    expect(npmPublishCalls).toHaveLength(1)
    expect(mocks.projects.releases.update).toHaveBeenCalled()
  })

  it('hotfix, impact [--create-goal], and verify output expected text', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    gitSync(['tag', '-a', 'api@0.2.0', '-m', 'api 0.2.0'], repo.repoRoot)
    const released = {
      object: 'projects.release',
      tenantId: 'org_1',
      projectId: 'prj_1',
      id: 'rel_v1',
      releaseUnitId: 'ru_sdk',
      name: 'sdk 0.1.0',
      description: null,
      version: '0.1.0',
      channel: 'stable',
      status: 'released',
      tag: 'sdk@0.1.0',
      commitSha: 'abc123',
      artifact: {
        kind: 'tarball',
        location: 'repo-sdk-0.1.0.tgz',
        sha256: 'a'.repeat(64),
        builtAt: 1000,
        builder: { machine: 'm', actor: 'u' },
      },
      billOfMaterials: null,
      notes: null,
      standardsSnapshot: null,
      releasedAt: 1000,
      createdAt: 1000,
      updatedAt: 1000,
      revision: 1,
    } as unknown as Release
    const { api } = makeMockApi({ releases: [released] })

    const { out: hfOut, logs: hfLogs } = createOutput()
    const hfCode = await commandRelease(
      makeEnv(repo.repoRoot),
      hfOut,
      ['hotfix', 'api', '--from', 'api@0.2.0', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(hfCode).toBe(0)
    expect(gitSync(['branch', '--show-current'], repo.repoRoot)).toBe(
      'release/api-0.2'
    )
    expect(hfLogs[0]).toBe(
      'Hotfix branch release/api-0.2 from api@0.2.0. Make the fix, then run eight76 release prepare api --commit. Remember to cherry-pick the fix to main.'
    )

    const { out: impOut, logs: impLogs } = createOutput()
    const impCode = await commandRelease(
      makeEnv(repo.repoRoot),
      impOut,
      ['impact', 'sdk', '--create-goal', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(impCode).toBe(0)
    expect(impLogs).toContain(
      'sdk is used by 2 units (1 direct, 1 transitive):'
    )
    expect(impLogs).toContain(
      '  api (Test Project) runs 0.1.0 in production [workspace]'
    )
    expect(impLogs).toContain(
      '  web (Test Project) runs unreleased in production [registry]'
    )

    const { out: verOut, logs: verLogs } = createOutput()
    const verCode = await commandRelease(
      makeEnv(repo.repoRoot),
      verOut,
      ['verify', 'sdk', '0.1.0', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api }
    )
    expect(verCode).toBe(0)
    expect(verLogs).toEqual([
      'shasum -a 256 repo-sdk-0.1.0.tgz',
      `expected: ${'a'.repeat(64)}`,
    ])
  })
})

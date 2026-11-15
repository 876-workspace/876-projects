import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  Deployment,
  Release,
  ReleaseDetail,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects'

import type { CliOutput } from './cli.js'
import type { DelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import { commandDeploy, type DeployCommandDeps } from './deploy.js'

function createOutput(): { out: CliOutput; logs: string[] } {
  const logs: string[] = []
  return {
    out: { log: (m) => logs.push(m) },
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
  headSha: string
  cleanup: () => void
} {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'eight76-deploy-test-'))
  const bareRemote = path.join(base, 'origin.git')
  const repoRoot = path.join(base, 'repo')

  fs.mkdirSync(bareRemote, { recursive: true })
  gitSync(['init', '--bare', '--initial-branch=main'], bareRemote)

  fs.mkdirSync(repoRoot, { recursive: true })
  gitSync(['init', '--initial-branch=main'], repoRoot)
  gitSync(['config', 'user.email', 'test@example.com'], repoRoot)
  gitSync(['config', 'user.name', 'Test User'], repoRoot)
  gitSync(['remote', 'add', 'origin', bareRemote], repoRoot)

  fs.mkdirSync(path.join(repoRoot, 'apps', 'web'), { recursive: true })
  fs.writeFileSync(path.join(repoRoot, 'apps', 'web', 'index.html'), '<h1>v1</h1>\n')
  gitSync(['add', '-A'], repoRoot)
  gitSync(['commit', '-m', 'chore: v1'], repoRoot)
  gitSync(['tag', '-a', 'web@0.1.0', '-m', 'web 0.1.0'], repoRoot)

  fs.writeFileSync(path.join(repoRoot, 'apps', 'web', 'index.html'), '<h1>v2</h1>\n')
  gitSync(['add', '-A'], repoRoot)
  gitSync(['commit', '-m', 'chore: v2'], repoRoot)
  gitSync(['tag', '-a', 'web@0.2.0', '-m', 'web 0.2.0'], repoRoot)
  gitSync(['push', '-u', 'origin', 'main', '--tags'], repoRoot)

  const headSha = gitSync(['rev-parse', 'HEAD'], repoRoot)

  return {
    repoRoot,
    bareRemote,
    headSha,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  }
}

function makeUnit(overrides: Record<string, unknown> & { id: string; tagPrefix: string }): ReleaseUnit {
  return {
    object: 'projects.release_unit',
    tenantId: 'org_1',
    projectId: 'prj_1',
    softwareEntityId: `se_${overrides.id}`,
    packageName: `@repo/${overrides.tagPrefix}`,
    repositoryId: null,
    sourcePath: 'apps/web',
    distribution: 'netlify',
    deployConfig: {
      command: 'netlify deploy --dir dist',
      site: 'site_123',
    },
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  } as unknown as ReleaseUnit
}

function makeRelease(overrides: Record<string, unknown> & { id: string; version: string; status: Release['status'] }): Release {
  return {
    object: 'projects.release',
    tenantId: 'org_1',
    projectId: 'prj_1',
    releaseUnitId: 'ru_web',
    name: `web ${overrides.version}`,
    description: null,
    channel: 'stable',
    tag: `web@${overrides.version}`,
    commitSha: null,
    artifact: null,
    billOfMaterials: null,
    notes: null,
    standardsSnapshot: null,
    releasedAt: overrides.status === 'released' ? 1000 : null,
    releasedBy: overrides.status === 'released' ? 'usr_1' : null,
    createdAt: 1000,
    updatedAt: 1000,
    revision: 1,
    ...overrides,
  } as unknown as Release
}

function makeMockApi(options: {
  units: ReleaseUnit[]
  releases: Release[]
  current?: ReleaseUnitStatus['current']
  freezeBlock?: boolean
  freezeWarning?: string
}) {
  const deployments: Deployment[] = []
  const verifications: Array<Record<string, unknown>> = []
  let depSeq = 1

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
      releaseUnits: {
        list: vi.fn(() => ok({ items: options.units })),
        status: vi.fn((_org: string, _proj: string, unitId: string) => {
          const u = options.units.find((item) => item.id === unitId)!
          return ok({
            unit: u,
            latestReleased: options.releases.find((r) => r.status === 'released') ?? null,
            proposedVersion: '0.3.0',
            unreleasedCount: 0,
            hasBreaking: false,
            current: options.current ?? [],
            consumersBehind: [],
          })
        }),
        rollback: vi.fn((_org: string, _proj: string, _unitId: string, input: Record<string, unknown>) => {
          const toVer = (input.toVersion as string | undefined) ?? '0.1.0'
          const dep = {
            object: 'projects.deployment',
            id: `dep_rb_${depSeq++}`,
            releaseId: 'rel_1',
            environment: input.environment,
            edition: 'none',
            provider: 'netlify',
            providerDeployId: null,
            url: null,
            status: 'started',
            replacesDeploymentId: 'dep_prev',
            verificationId: null,
            startedAt: 1000,
            finishedAt: null,
            createdAt: 1000,
            updatedAt: 1000,
          } as unknown as Deployment
          deployments.push(dep)
          return ok({
            deployment: dep,
            fromVersion: '0.2.0',
            toVersion: toVer,
            rolledBackDeploymentId: 'dep_prev',
            withdrawn: Boolean(input.withdraw),
          })
        }),
      },
      releases: {
        list: vi.fn((_org: string, _proj: string, query?: { unit?: string }) => {
          const items = options.releases.filter((r) => !query?.unit || r.releaseUnitId === query.unit)
          return ok({ object: 'list', data: items, has_more: false, total_count: items.length })
        }),
        retrieve: vi.fn((_org: string, _proj: string, releaseId: string) => {
          const rel = options.releases.find((r) => r.id === releaseId)!
          const detail: ReleaseDetail = {
            ...rel,
            changeEntries: [],
            deployments: [],
            readiness: { state: 'ready', items: [] },
          }
          return ok(detail)
        }),
      },
      deployments: {
        record: vi.fn(
          (_org: string, _proj: string, releaseId: string, input: Record<string, unknown>) => {
            if (options.freezeBlock && !input.overrideReason) {
              return Promise.resolve({
                data: null,
                error: {
                  code: 'projects/deploy-freeze',
                  message:
                    'Deploy freeze for production until 2026-12-01: Freeze active. Pass --override-reason to bypass.',
                },
              })
            }
            const dep = {
              object: 'projects.deployment',
              id: `dep_${depSeq++}`,
              releaseId,
              environment: input.environment,
              edition: input.edition ?? 'none',
              provider: input.provider,
              providerDeployId: input.providerDeployId ?? null,
              url: input.url ?? null,
              status: input.status ?? 'started',
              replacesDeploymentId: input.replacesDeploymentId ?? null,
              verificationId: input.verificationId ?? null,
              startedAt: input.startedAt ?? 1000,
              finishedAt: input.finishedAt ?? null,
              createdAt: 1000,
              updatedAt: 1000,
              ...(options.freezeWarning ? { warning: options.freezeWarning } : {}),
            } as unknown as Deployment
            deployments.push(dep)
            return ok(dep)
          }
        ),
        update: vi.fn((_org: string, _proj: string, deploymentId: string, input: Record<string, unknown>) => {
          const dep = deployments.find((d) => d.id === deploymentId)!
          Object.assign(dep, input)
          return ok({ ...dep })
        }),
      },
      delivery: {
        executions: {
          retrieve: vi.fn(() => ok({ id: 'exec_1', runId: 'run_from_exec' })),
        },
        verifications: {
          create: vi.fn((_org: string, _runId: string, input: Record<string, unknown>) => {
            const v = { id: 'ver_1', ...input }
            verifications.push(v)
            return ok(v)
          }),
        },
      },
    },
  }

  return {
    api: api as unknown as DelegationApi,
    mocks: api,
    deployments,
    verifications,
  }
}

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()!()
  }
})

describe('eight76 deploy CLI', () => {
  it('enforces --prod, released status for production, deployable distribution, and configured deploy command', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    const webUnit = makeUnit({ id: 'ru_web', tagPrefix: 'web' })
    const sdkUnit = makeUnit({ id: 'ru_sdk', tagPrefix: 'sdk', distribution: 'npm', deployConfig: null })
    const containerUnit = makeUnit({ id: 'ru_worker', tagPrefix: 'worker', distribution: 'container', deployConfig: null })
    const candRelease = makeRelease({ id: 'rel_2', version: '0.2.0', status: 'candidate', commitSha: repo.headSha })

    const { api } = makeMockApi({
      units: [webUnit, sdkUnit, containerUnit],
      releases: [candRelease],
    })

    // Missing --prod
    const { out: out1, logs: logs1 } = createOutput()
    expect(
      await commandDeploy(makeEnv(repo.repoRoot), out1, ['web', '--env', 'production', '--project', 'PRJ'], {
        cwd: repo.repoRoot,
        api,
      })
    ).toBe(1)
    expect(logs1[0]).toContain('--prod')

    // Candidate cannot deploy to production
    const { out: out2, logs: logs2 } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        out2,
        ['web', '--env', 'production', '--prod', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api }
      )
    ).toBe(1)
    expect(logs2[0]).toBe('Only a released Release can be deployed to production. web 0.2.0 is candidate.')

    // Non-deployable npm distribution refused
    const { out: out3, logs: logs3 } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        out3,
        ['sdk', '--env', 'staging', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api }
      )
    ).toBe(1)
    expect(logs3[0]).toContain('not deployable')

    // Container without deployConfig.command suggests deploy record
    const { out: out4, logs: logs4 } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        out4,
        ['worker', '--env', 'staging', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api }
      )
    ).toBe(1)
    expect(logs4[0]).toBe('No deploy command for worker; use eight76 deploy record.')
  })

  it('deploys Netlify to staging without --prod and production with --prod, migrations reminder, and freeze warning', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    const webUnit = makeUnit({
      id: 'ru_web',
      tagPrefix: 'web',
      deployConfig: { command: 'netlify deploy --dir=dist', site: 'site_xyz' },
    })
    const rel = makeRelease({
      id: 'rel_2',
      version: '0.2.0',
      status: 'released',
      commitSha: repo.headSha,
      artifact: {
        kind: 'commit',
        location: repo.headSha,
        sha256: 'a'.repeat(64),
        builtAt: 1000,
        builder: { machine: 'm', actor: 'u' },
        migrations: [
          'apps/web/prisma/migrations/001/migration.sql',
          'apps/web/prisma/migrations/002/migration.sql',
        ],
      },
    })

    const { api, deployments } = makeMockApi({
      units: [webUnit],
      releases: [rel],
      current: [
        {
          environment: 'production',
          edition: 'none',
          version: '0.1.0',
          releaseId: 'rel_1',
          deployment: { id: 'dep_old' } as Deployment,
        },
      ],
      freezeWarning: 'Deploy freeze for production until 2026-12-01: Holiday.',
    })

    const commandsSeen: Array<{ cmd: string; ci: string | undefined; site: string | undefined }> = []
    const execMock: DeployCommandDeps['exec'] = vi.fn(async (cmd, _args, opts) => {
      commandsSeen.push({
        cmd,
        ci: opts.env?.CI,
        site: opts.env?.NETLIFY_SITE_ID,
      })
      // Verify worktree checked out at v2
      expect(fs.readFileSync(path.join(opts.cwd, 'index.html'), 'utf8')).toContain('v2')
      return {
        stdout: JSON.stringify({
          deploy_id: 'nf_123',
          ssl_url: cmd.includes('--prod')
            ? 'https://prod.example.com'
            : 'https://staging.example.com',
        }),
        stderr: '',
        exitCode: 0,
      }
    })

    // Staging
    const { out: outStage, logs: logsStage } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        outStage,
        ['web', '--env', 'staging', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api, exec: execMock }
      )
    ).toBe(0)
    expect(commandsSeen[0]!.cmd).not.toContain('--prod')
    expect(commandsSeen[0]!.cmd).toContain('--json')
    expect(commandsSeen[0]!.ci).toBe('1')
    expect(commandsSeen[0]!.site).toBe('site_xyz')
    expect(logsStage.join('\n')).toContain(
      'Deployed web 0.2.0 to staging (netlify): https://staging.example.com'
    )

    // Production
    const { out: outProd, logs: logsProd } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        outProd,
        ['web', '--env', 'production', '--prod', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api, exec: execMock }
      )
    ).toBe(0)
    expect(commandsSeen[1]!.cmd).toContain('--prod')
    expect(logsProd).toContain(
      'This release includes 2 migrations: apps/web/prisma/migrations/001/migration.sql, …. Run them before deploying the service.'
    )
    expect(logsProd).toContain('Deploy freeze for production until 2026-12-01: Holiday.')
    expect(logsProd).toContain(
      'Deployed web 0.2.0 to production (netlify): https://prod.example.com'
    )
    expect(deployments.at(-1)!.status).toBe('succeeded')
    expect(deployments.at(-1)!.replacesDeploymentId).toBe('dep_old')
  })

  it('Scenario H: records failed provider deploy while keeping previous live version intact', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    const webUnit = makeUnit({ id: 'ru_web', tagPrefix: 'web' })
    const rel = makeRelease({ id: 'rel_2', version: '0.2.0', status: 'released', commitSha: repo.headSha })

    const { api, deployments } = makeMockApi({
      units: [webUnit],
      releases: [rel],
      current: [
        {
          environment: 'production',
          edition: 'none',
          version: '0.1.0',
          releaseId: 'rel_1',
          deployment: { id: 'dep_prev' } as Deployment,
        },
      ],
    })

    const execFail: DeployCommandDeps['exec'] = vi.fn(async () => ({
      stdout: '',
      stderr: 'build error',
      exitCode: 1,
    }))

    const { out, logs } = createOutput()
    const code = await commandDeploy(
      makeEnv(repo.repoRoot),
      out,
      ['web', '--env', 'production', '--prod', '--project', 'PRJ'],
      { cwd: repo.repoRoot, api, exec: execFail }
    )
    expect(code).toBe(1)
    expect(deployments[0]!.status).toBe('failed')
    expect(logs[0]).toBe(
      'Deploy of web 0.2.0 to production failed: build error. Recorded as failed; production still runs 0.1.0.'
    )
  })

  it('respects blocking deploy freeze and --override-reason bypass', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    const webUnit = makeUnit({ id: 'ru_web', tagPrefix: 'web' })
    const rel = makeRelease({ id: 'rel_2', version: '0.2.0', status: 'released', commitSha: repo.headSha })
    const { api } = makeMockApi({
      units: [webUnit],
      releases: [rel],
      freezeBlock: true,
    })

    const execMock: DeployCommandDeps['exec'] = vi.fn(async () => ({
      stdout: JSON.stringify({ deploy_id: 'd1', ssl_url: 'https://ok.example.com' }),
      stderr: '',
      exitCode: 0,
    }))

    const { out: blockedOut, logs: blockedLogs } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        blockedOut,
        ['web', '--env', 'production', '--prod', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api, exec: execMock }
      )
    ).toBe(1)
    expect(blockedLogs[0]).toContain('Deploy freeze for production')
    expect(execMock).not.toHaveBeenCalled()

    const { out: okOut, logs: okLogs } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        okOut,
        [
          'web',
          '--env',
          'production',
          '--prod',
          '--override-reason',
          'critical security patch',
          '--project',
          'PRJ',
        ],
        { cwd: repo.repoRoot, api, exec: execMock }
      )
    ).toBe(0)
    expect(okLogs.join('\n')).toContain('Deployed web 0.2.0 to production')
  })

  it('deploys Vercel by pushing release branch and polling, never leaking VERCEL_TOKEN', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    const webUnit = makeUnit({
      id: 'ru_web',
      tagPrefix: 'web',
      distribution: 'vercel',
      deployConfig: { app: 'my-vercel-app' },
    })
    const rel = makeRelease({ id: 'rel_2', version: '0.2.0', status: 'released', commitSha: repo.headSha })
    const { api, deployments } = makeMockApi({ units: [webUnit], releases: [rel] })

    let polls = 0
    const fetchMock: DeployCommandDeps['fetch'] = vi.fn(async (_url, init) => {
      polls++
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization
      expect(auth).toBe('Bearer super-secret-vercel-token')
      return {
        ok: true,
        status: 200,
        json: async () => ({
          deployments: [
            {
              uid: 'vdp_1',
              url: 'my-vercel-app-abc.vercel.app',
              readyState: polls >= 2 ? 'READY' : 'BUILDING',
              meta: { githubCommitSha: repo.headSha },
            },
          ],
        }),
        text: async () => '',
      }
    })

    const { out, logs } = createOutput()
    const code = await commandDeploy(
      makeEnv(repo.repoRoot),
      out,
      ['web', '--env', 'production', '--prod', '--project', 'PRJ'],
      {
        cwd: repo.repoRoot,
        api,
        env: { VERCEL_TOKEN: 'super-secret-vercel-token' },
        fetch: fetchMock,
        sleep: async () => {},
        pollIntervalMs: 1,
      }
    )

    expect(code).toBe(0)
    expect(polls).toBe(2)
    expect(gitSync(['ls-remote', '--heads', 'origin', 'release/my-vercel-app'], repo.repoRoot)).toContain(
      repo.headSha
    )
    expect(deployments[0]!.url).toBe('https://my-vercel-app-abc.vercel.app')
    expect(logs.join('\n')).toContain(
      'Deployed web 0.2.0 to production (vercel): https://my-vercel-app-abc.vercel.app'
    )
    expect(logs.join('\n')).not.toContain('super-secret-vercel-token')
  })

  it('supports deploy record, smoke checks with Verification linkage, and deploy rollback', async () => {
    const repo = createTempRepo()
    cleanups.push(repo.cleanup)

    const webUnit = makeUnit({
      id: 'ru_web',
      tagPrefix: 'web',
      deployConfig: { command: 'netlify deploy', smoke: '/health' },
    })
    const rel1 = makeRelease({ id: 'rel_1', version: '0.1.0', status: 'released', tag: 'web@0.1.0' })
    const rel2 = makeRelease({
      id: 'rel_2',
      version: '0.2.0',
      status: 'released',
      tag: 'web@0.2.0',
      commitSha: repo.headSha,
    })
    const { api, deployments, verifications } = makeMockApi({
      units: [webUnit],
      releases: [rel1, rel2],
    })

    // deploy record
    const { out: recOut, logs: recLogs } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        recOut,
        [
          'record',
          '--release',
          'rel_2',
          '--env',
          'production',
          '--provider',
          'other',
          '--url',
          'https://custom.example.com',
          '--status',
          'succeeded',
          '--project',
          'PRJ',
        ],
        { cwd: repo.repoRoot, api }
      )
    ).toBe(0)
    expect(recLogs[0]).toContain('Recorded succeeded deployment')

    // Smoke check failure triggers rollback instruction
    const execOk: DeployCommandDeps['exec'] = vi.fn(async () => ({
      stdout: JSON.stringify({ deploy_id: 'd_smoke', ssl_url: 'https://smoke.example.com' }),
      stderr: '',
      exitCode: 0,
    }))
    let smokeStatus = 500
    const fetchSmoke: DeployCommandDeps['fetch'] = vi.fn(async (url) => {
      expect(url).toBe('https://smoke.example.com/health')
      return {
        ok: smokeStatus === 200,
        status: smokeStatus,
        json: async () => ({}),
        text: async () => '',
      }
    })

    const { out: smokeFailOut, logs: smokeFailLogs } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        smokeFailOut,
        ['web', '--env', 'production', '--prod', '--run', 'run_123', '--project', 'PRJ'],
        { cwd: repo.repoRoot, api, exec: execOk, fetch: fetchSmoke }
      )
    ).toBe(1)
    expect(verifications[0]).toMatchObject({ kind: 'runtime', status: 'failed' })
    expect(smokeFailLogs.join('\n')).toContain('Smoke check https://smoke.example.com/health: 500')
    expect(smokeFailLogs.join('\n')).toContain('(failed).')
    expect(smokeFailLogs.join('\n')).toContain(
      'Roll back with: eight76 deploy rollback web --env production --reason "smoke check failed"'
    )

    // Rollback to 0.1.0 with --withdraw succeeds when smoke check passes
    smokeStatus = 200
    const { out: rbOut, logs: rbLogs } = createOutput()
    expect(
      await commandDeploy(
        makeEnv(repo.repoRoot),
        rbOut,
        [
          'rollback',
          'web',
          '--env',
          'production',
          '--to',
          '0.1.0',
          '--reason',
          'smoke check failed',
          '--withdraw',
          '--project',
          'PRJ',
        ],
        { cwd: repo.repoRoot, api, exec: execOk, fetch: fetchSmoke }
      )
    ).toBe(0)
    expect(deployments.at(-1)!.status).toBe('succeeded')
    expect(rbLogs.join('\n')).toContain(
      'Rolled back web in production from 0.2.0 to 0.1.0. Recorded; 0.2.0 marked withdrawn.'
    )
  })
})

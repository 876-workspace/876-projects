import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from './test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from './client.js'
import {
  buildRemoteHeavyPnpmArgs,
  daemonCommandSchema,
  isTerminalDaemonCommandStatus,
  reportDaemonCommandResultSchema,
  submitDelegateStartSchema,
  submitHeavyJobSchema,
} from './daemon-commands.js'

const VALID_SHA40 = 'A1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const VALID_SHA64 = 'a'.repeat(64)

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('daemon command schemas and remote heavy job validation', () => {
  it('accepts valid allowlisted remote heavy jobs across 40/64-hex SHAs and safe filters', () => {
    const checkJob = submitHeavyJobSchema.parse({
      machine: 'hz-build',
      repositoryUrl: 'https://github.com/876/projects.git',
      commitSha: VALID_SHA40,
      script: 'typecheck',
      workspaceFilter: './sdk',
      key: 'typecheck:sdk',
      maxWaitMs: 300_000,
    })
    expect(checkJob.kind).toBe('heavy_job')
    expect(checkJob.commitSha).toBe(VALID_SHA40.toLowerCase())
    expect(checkJob.workspaceFilter).toBe('./sdk')

    const testJob = submitHeavyJobSchema.parse({
      machine: 'mach_1',
      repositoryId: 'repo_1',
      repositoryUrl: 'git@github.com:876/projects.git',
      commitSha: VALID_SHA64,
      script: 'test',
      jobClass: 'test',
      workspaceFilter: '@876/projects-api',
      targets: ['src/modules/delivery/__tests__/delivery.machine.test.ts'],
    })
    expect(testJob.targets).toEqual([
      'src/modules/delivery/__tests__/delivery.machine.test.ts',
    ])
  })

  it('builds shell-free pnpm argument vectors', () => {
    expect(
      buildRemoteHeavyPnpmArgs({
        repositoryId: null,
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'typecheck',
        jobClass: 'check',
        workspaceFilter: null,
        targets: [],
        key: 'remote:typecheck',
        maxWaitMs: 60_000,
      })
    ).toEqual(['run', 'typecheck'])

    expect(
      buildRemoteHeavyPnpmArgs({
        repositoryId: 'repo_1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        jobClass: 'test',
        workspaceFilter: './sdk',
        targets: ['src/machines.test.ts', 'src/daemon-commands.test.ts'],
        key: 'test:sdk',
        maxWaitMs: 60_000,
      })
    ).toEqual([
      '--filter',
      './sdk',
      'test',
      '--',
      'src/machines.test.ts',
      'src/daemon-commands.test.ts',
    ])
  })

  it.each([
    [
      'disallowed script deploy',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'deploy',
      },
    ],
    [
      'disallowed script migrate',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'migrate',
      },
    ],
    [
      'disallowed jobClass deploy',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'build',
        jobClass: 'deploy',
      },
    ],
    [
      'unknown extra shell field',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'build',
        command: 'rm -rf /',
      },
    ],
    [
      'short commitSha',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'abcdef',
        script: 'build',
      },
    ],
    [
      'non-hex commitSha',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'z'.repeat(40),
        script: 'build',
      },
    ],
    [
      'missing repositoryId and repositoryUrl',
      {
        machine: 'hz-1',
        commitSha: 'a'.repeat(40),
        script: 'build',
      },
    ],
    [
      'unsafe ext:: repositoryUrl',
      {
        machine: 'hz-1',
        repositoryUrl: 'ext::sh -c whoami% ',
        commitSha: 'a'.repeat(40),
        script: 'build',
      },
    ],
    [
      'unsafe file:// repositoryUrl',
      {
        machine: 'hz-1',
        repositoryUrl: 'file:///etc/passwd',
        commitSha: 'a'.repeat(40),
        script: 'build',
      },
    ],
    [
      'git option injection in repositoryUrl',
      {
        machine: 'hz-1',
        repositoryUrl: '--upload-pack=evil',
        commitSha: 'a'.repeat(40),
        script: 'build',
      },
    ],
    [
      'parent traversal workspaceFilter',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        workspaceFilter: '../secrets',
      },
    ],
    [
      'shell injection workspaceFilter',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        workspaceFilter: 'sdk;whoami',
      },
    ],
    [
      'flag injection target',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        targets: ['--eval=process.exit(1)'],
      },
    ],
    [
      'path traversal target',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        targets: ['../../etc/passwd'],
      },
    ],
    [
      'targets passed to non-test script',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'typecheck',
        targets: ['src/index.ts'],
      },
    ],
  ])('rejects invalid input (%s)', (_label, input) => {
    expect(submitHeavyJobSchema.safeParse(input).success).toBe(false)
  })

  it('validates discriminated union commands and result transition constraints', () => {
    const resume = daemonCommandSchema.parse({
      object: 'daemon-command',
      id: 'dcmd_1',
      kind: 'resume',
      machineId: 'mach_1',
      machineLabel: 'hz-1',
      status: 'pending',
      executionId: 'agex_1',
      runId: 'imprun_1',
      requestedByExecutionId: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 700,
    })
    expect(resume.kind).toBe('resume')
    expect(isTerminalDaemonCommandStatus(resume.status)).toBe(false)

    const heavy = daemonCommandSchema.parse({
      object: 'daemon-command',
      id: 'dcmd_2',
      kind: 'heavy_job',
      machineId: 'mach_1',
      machineLabel: 'hz-1',
      status: 'busy',
      requestedByExecutionId: 'agex_root',
      payload: {
        repositoryId: 'repo_1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        jobClass: 'test',
        workspaceFilter: './sdk',
        targets: ['src/machines.test.ts'],
        key: 'test:sdk',
        maxWaitMs: 300_000,
      },
      result: {
        exitCode: 75,
        busy: true,
        outputTail: 'queue wait limit reached',
        worktreeRemoved: true,
        error: 'target machine heavy queue saturated',
      },
      createdAt: 100,
      acknowledgedAt: 101,
      startedAt: null,
      finishedAt: 105,
      expiresAt: 700,
    })
    expect(heavy.kind).toBe('heavy_job')
    expect(isTerminalDaemonCommandStatus(heavy.status)).toBe(true)

    expect(
      reportDaemonCommandResultSchema.safeParse({
        status: 'succeeded',
        exitCode: 1,
      }).success
    ).toBe(false)
    expect(
      reportDaemonCommandResultSchema.safeParse({
        status: 'running',
        exitCode: 0,
      }).success
    ).toBe(false)

    const delegateSubmit = submitDelegateStartSchema.parse({
      kind: 'delegate_start',
      machine: 'foxy-boxy',
      executionId: 'agex_remote_1',
      runId: 'imprun_1',
      cwd: '/root/projects/remote',
      worktree: true,
      worktreeSetup: { branch: 'worker/phase-1', base: 'origin/main', planFolder: 'plans/rollout' },
      grants: ['issue.update'],
      requestedByExecutionId: 'agex_parent_1',
    })
    expect(delegateSubmit.machine).toBe('foxy-boxy')
    expect(delegateSubmit.worktreeSetup).toEqual({
      branch: 'worker/phase-1', base: 'origin/main', planFolder: 'plans/rollout',
    })
    expect(submitDelegateStartSchema.safeParse({
      ...delegateSubmit, worktreeSetup: { planFolder: 'plans/../private' },
    }).success).toBe(false)

    const delegateCmd = daemonCommandSchema.parse({
      object: 'daemon-command',
      id: 'dcmd_del_1',
      kind: 'delegate_start',
      machineId: 'mach_2',
      machineLabel: 'foxy-boxy',
      status: 'succeeded',
      executionId: 'agex_remote_1',
      runId: 'imprun_1',
      requestedByExecutionId: 'agex_parent_1',
      payload: {
        executionId: 'agex_remote_1',
        cwd: '/root/projects/remote',
        worktree: true,
        worktreeSetup: delegateSubmit.worktreeSetup,
      },
      result: {
        exitCode: 0,
        busy: false,
        outputTail: null,
        worktreeRemoved: null,
        error: null,
        delegation: {
          ok: true,
          executionId: 'agex_remote_1',
          profile: 'codex',
          state: 'queued',
          queuedReason: 'MACHINE_AT_CAPACITY: 2 workers running (limit 2)',
        },
      },
      createdAt: 100,
      acknowledgedAt: 101,
      startedAt: 101,
      finishedAt: 102,
      expiresAt: 400,
    })
    expect(delegateCmd.kind).toBe('delegate_start')
    if (delegateCmd.kind !== 'delegate_start') throw new Error('unreachable')
    expect(delegateCmd.payload.worktreeSetup).toEqual(delegateSubmit.worktreeSetup)
    expect(delegateCmd.result?.delegation).toMatchObject({
      ok: true,
      state: 'queued',
    })
  })
})

describe('resources — delivery daemonCommands', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('submits, lists, acknowledges, reports, and retrieves daemon commands', async () => {
    const command = {
      object: 'daemon-command' as const,
      id: 'dcmd_1',
      kind: 'heavy_job' as const,
      machineId: 'mach_1',
      machineLabel: 'hz-1',
      status: 'pending' as const,
      requestedByExecutionId: null,
      payload: {
        repositoryId: null,
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'b'.repeat(40),
        script: 'build' as const,
        jobClass: 'build' as const,
        workspaceFilter: null,
        targets: [],
        key: 'remote:build',
        maxWaitMs: 1_200_000,
      },
      result: null,
      createdAt: 1000,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 2320,
    }

    fetch.mockResolvedValueOnce(jsonResponse(command, 201))
    const submitted = await client.delivery.daemonCommands.submitHeavyJob(
      'org_1',
      {
        machine: 'hz-1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'b'.repeat(40),
        script: 'build',
      }
    )
    expect(submitted.data).toEqual(command)
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/daemon/commands',
      expect.objectContaining({ method: 'POST' })
    )

    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [command],
        has_more: false,
        total_count: 1,
      })
    )
    const listed = await client.delivery.daemonCommands.listForMachine(
      'org_1',
      'mach_1'
    )
    expect(listed.data?.data).toEqual([command])
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/daemon/commands?machineId=mach_1',
      expect.objectContaining({ method: 'GET' })
    )

    const acked = { ...command, status: 'acknowledged' as const, acknowledgedAt: 1001 }
    fetch.mockResolvedValueOnce(
      jsonResponse({ acknowledged: true, command: acked })
    )
    const ackRes = await client.delivery.daemonCommands.ack('org_1', 'dcmd_1', {
      machineId: 'mach_1',
    })
    expect(ackRes.data).toEqual({ acknowledged: true, command: acked })

    const finished = {
      ...acked,
      status: 'succeeded' as const,
      startedAt: 1002,
      finishedAt: 1020,
      result: {
        exitCode: 0,
        busy: false,
        outputTail: 'build ok',
        worktreeRemoved: true,
        error: null,
      },
    }
    fetch.mockResolvedValueOnce(jsonResponse(finished))
    const repRes = await client.delivery.daemonCommands.reportResult(
      'org_1',
      'dcmd_1',
      {
        machineId: 'mach_1',
        status: 'succeeded',
        exitCode: 0,
        outputTail: 'build ok',
        worktreeRemoved: true,
      }
    )
    expect(repRes.data).toEqual(finished)

    fetch.mockResolvedValueOnce(jsonResponse(finished))
    const fetched = await client.delivery.daemonCommands.retrieve(
      'org_1',
      'dcmd_1'
    )
    expect(fetched.data).toEqual(finished)

    const delegateCommand = {
      object: 'daemon-command' as const,
      id: 'dcmd_del_2',
      kind: 'delegate_start' as const,
      machineId: 'mach_2',
      machineLabel: 'foxy-boxy',
      status: 'pending' as const,
      executionId: 'agex_remote_2',
      runId: 'imprun_2',
      requestedByExecutionId: 'agex_parent_2',
      payload: {
        executionId: 'agex_remote_2',
        cwd: '/root/projects/remote',
      },
      result: null,
      createdAt: 2000,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 2300,
    }
    fetch.mockResolvedValueOnce(jsonResponse(delegateCommand, 201))
    const submittedDelegate =
      await client.delivery.daemonCommands.submitDelegateStart('org_1', {
        machine: 'foxy-boxy',
        executionId: 'agex_remote_2',
        runId: 'imprun_2',
        cwd: '/root/projects/remote',
        requestedByExecutionId: 'agex_parent_2',
      })
    expect(submittedDelegate.data).toEqual(delegateCommand)
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/daemon/commands',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"kind":"delegate_start"'),
      })
    )
  })
})

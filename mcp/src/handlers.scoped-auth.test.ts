import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  Execution,
  Decision,
  RunStep,
  Verification,
} from '@876/projects/contracts'

import {
  CALLER_EXECUTION_ENV,
  WORKER_ISSUES_ENV,
  WORKER_PROJECT_ENV,
  WORKER_RUN_ENV,
} from './authorization.js'
import {
  config,
  createClient,
  mockComment,
  mockIssue,
} from './handlers.test-fixtures.js'
import {
  handleExecutionContext,
  handleExecutionCreate,
  handleExecutionDelegate,
  handleDelegationTokenCreate,
  handleDelegationTokenRevoke,
  handleExecutionReportSubmit,
  handleExecutionUpdate,
  handleDecisionsCreate,
  handleRunStepsUpdate,
  handleIssueComment,
  handleIssueUpdate,
  handleIssueDevelopmentLink,
  handleVerificationCreate,
  handleVerificationUpdate,
} from './handlers.js'
import { registerSoftwareTools } from './software-tools.js'
import type { Config } from './config.js'

const { client } = createClient()

const workerConfig = {
  ...config,
  profile: 'worker' as const,
  defaultUserId: 'usr_worker',
}

function grantEnv(overrides: Record<string, string> = {}) {
  vi.stubEnv(CALLER_EXECUTION_ENV, 'exec_own')
  vi.stubEnv(WORKER_PROJECT_ENV, 'prj_own')
  vi.stubEnv(WORKER_RUN_ENV, 'run_own')
  vi.stubEnv(WORKER_ISSUES_ENV, 'iss_123')
  for (const [key, value] of Object.entries(overrides)) {
    vi.stubEnv(key, value)
  }
}

function errorCode(result: unknown): string {
  return JSON.stringify(result)
}

function mockStep(overrides: Partial<RunStep> = {}) {
  return {
    object: 'projects.run_step',
    id: 'stp_1',
    runId: 'run_own',
    key: 's1',
    title: 'Step one',
    status: 'pending',
    ...overrides,
  } as RunStep
}

function mockCheck(overrides: Partial<Verification> = {}) {
  return {
    object: 'projects.verification',
    id: 'chk_1',
    runId: 'run_own',
    executionId: 'exec_own',
    name: 'check',
    status: 'pending',
    ...overrides,
  } as Verification
}

function mockExecution(overrides: Partial<Execution> = {}) {
  return {
    object: 'projects.execution',
    id: 'exec_own',
    status: 'running',
    ...overrides,
  } as Execution
}

describe('worker resource scoping', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('limits worker updates to assigned issue progress', async () => {
    grantEnv()
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const update = vi
      .spyOn(client.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const run = (args: object) => handleIssueUpdate(client, workerConfig, args)
    expect(
      errorCode(await run({ issue: 'CONSOLE-12', status: 'in_review' }))
    ).not.toContain('auth/')
    expect(update).toHaveBeenCalledWith(config.organizationId, 'CONSOLE-12', {
      status: 'in_review',
    })
    expect(
      errorCode(await run({ issue: 'CONSOLE-12', status: 'done' }))
    ).toContain('auth/forbidden-capability')
    expect(
      errorCode(
        await run({
          issue: 'CONSOLE-12',
          status: 'in_progress',
          title: 'changed',
        })
      )
    ).toContain('auth/forbidden-capability')
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: { ...mockIssue, id: 'iss_other', identifier: 'OTHER-1' },
      error: null,
    })
    expect(
      errorCode(await run({ issue: 'OTHER-1', status: 'in_progress' }))
    ).toContain('auth/forbidden-capability')
    expect(update).toHaveBeenCalledTimes(1)
  })
  it('allows an explicitly granted transition on the exact issue', async () => {
    const scoped: Config = {
      ...workerConfig,
      principal: {
        role: 'worker',
        scopeVersion: 2,
        grant: { executionId: 'exec_own', runId: 'run_own', issueIds: [] },
        capabilities: ['issue.read'],
        extraIssueGrants: [
          { issueId: mockIssue.id, capability: 'issue.transition' },
        ],
        expiresAt: 9999999999,
      },
    }
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const update = vi
      .spyOn(client.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    const result = await handleIssueUpdate(client, scoped, {
      issue: mockIssue.identifier,
      status: 'done',
    })
    expect(result.isError).not.toBe(true)
    expect(update).toHaveBeenCalledWith(
      config.organizationId,
      mockIssue.identifier,
      { status: 'done' }
    )
  })

  it('lets a worker comment on an assigned issue but not elsewhere', async () => {
    grantEnv()
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const create = vi
      .spyOn(client.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })

    const allowed = await handleIssueComment(client, workerConfig, {
      issue: 'CONSOLE-12',
      body: 'progress note',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(create).toHaveBeenCalledTimes(1)

    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: { ...mockIssue, id: 'iss_other', identifier: 'OTHER-1' },
      error: null,
    })
    const denied = await handleIssueComment(client, workerConfig, {
      issue: 'OTHER-1',
      body: 'off-assignment note',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('accepts identifier-form issue grants', async () => {
    grantEnv({ [WORKER_ISSUES_ENV]: 'CONSOLE-12' })
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const create = vi
      .spyOn(client.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })

    const result = await handleIssueComment(client, workerConfig, {
      issue: 'CONSOLE-12',
      body: 'progress note',
    })
    expect(errorCode(result)).not.toContain('auth/')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('scopes development links to assigned issues', async () => {
    grantEnv()
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const create = vi
      .spyOn(client.developmentLinks, 'create')
      .mockResolvedValue({
        data: { kind: 'branch', url: 'https://example.test/b' } as never,
        error: null,
      })

    const allowed = await handleIssueDevelopmentLink(client, workerConfig, {
      ref: 'iss_123',
      kind: 'branch',
      url: 'https://example.test/b',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(create).toHaveBeenCalledTimes(1)

    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: { ...mockIssue, id: 'iss_other', identifier: 'OTHER-1' },
      error: null,
    })
    const denied = await handleIssueDevelopmentLink(client, workerConfig, {
      ref: 'OTHER-1',
      kind: 'branch',
      url: 'https://example.test/b',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('scopes step updates to the granted run', async () => {
    grantEnv()
    vi.spyOn(client.delivery.steps, 'retrieve').mockResolvedValue({
      data: mockStep(),
      error: null,
    })
    const update = vi
      .spyOn(client.delivery.steps, 'update')
      .mockResolvedValue({ data: mockStep(), error: null })

    const allowed = await handleRunStepsUpdate(client, workerConfig, {
      step: 'stp_1',
      status: 'running',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(update).toHaveBeenCalledTimes(1)

    vi.spyOn(client.delivery.steps, 'retrieve').mockResolvedValue({
      data: mockStep({ runId: 'run_other' }),
      error: null,
    })
    const denied = await handleRunStepsUpdate(client, workerConfig, {
      step: 'stp_1',
      status: 'running',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('scopes decision proposals to the granted run', async () => {
    grantEnv()
    const create = vi
      .spyOn(client.delivery.decisions, 'create')
      .mockResolvedValue({
        data: { id: 'dec_1', title: 'd' } as Decision,
        error: null,
      })

    const allowed = await handleDecisionsCreate(client, workerConfig, {
      run: 'run_own',
      title: 'chose X',
      decisionMarkdown: 'because',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(create).toHaveBeenCalledTimes(1)

    const denied = await handleDecisionsCreate(client, workerConfig, {
      run: 'run_other',
      title: 'chose Y',
      decisionMarkdown: 'because',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('requires workers to attribute verification checks to themselves', async () => {
    grantEnv()
    const create = vi
      .spyOn(client.delivery.verifications, 'create')
      .mockResolvedValue({ data: mockCheck(), error: null })

    const unattributed = await handleVerificationCreate(client, workerConfig, {
      run: 'run_own',
      name: 'n',
      kind: 'unit-test',
      level: 'worker',
    })
    expect(errorCode(unattributed)).toContain('auth/missing-resource')

    const foreign = await handleVerificationCreate(client, workerConfig, {
      run: 'run_own',
      name: 'n',
      kind: 'unit-test',
      level: 'worker',
      executionId: 'exec_other',
    })
    expect(errorCode(foreign)).toContain('auth/forbidden-capability')

    const allowed = await handleVerificationCreate(client, workerConfig, {
      run: 'run_own',
      name: 'n',
      kind: 'unit-test',
      level: 'worker',
      executionId: 'exec_own',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('scopes verification updates to owned checks in the granted run', async () => {
    grantEnv()
    vi.spyOn(client.delivery.verifications, 'retrieve').mockResolvedValue({
      data: mockCheck(),
      error: null,
    })
    const update = vi
      .spyOn(client.delivery.verifications, 'update')
      .mockResolvedValue({ data: mockCheck(), error: null })

    const allowed = await handleVerificationUpdate(client, workerConfig, {
      check: 'chk_1',
      status: 'passed',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(update).toHaveBeenCalledTimes(1)

    vi.spyOn(client.delivery.verifications, 'retrieve').mockResolvedValue({
      data: mockCheck({ executionId: 'exec_other' }),
      error: null,
    })
    const denied = await handleVerificationUpdate(client, workerConfig, {
      check: 'chk_1',
      status: 'passed',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('lets a worker update and report on its own execution only', async () => {
    grantEnv()
    const update = vi
      .spyOn(client.delivery.executions, 'update')
      .mockResolvedValue({ data: mockExecution(), error: null })
    const report = vi
      .spyOn(client.delivery.executions.reports, 'create')
      .mockResolvedValue({ data: { id: 'rep_1' } as never, error: null })

    const ownUpdate = await handleExecutionUpdate(client, workerConfig, {
      execution: 'exec_own',
      status: 'running',
    })
    expect(errorCode(ownUpdate)).not.toContain('auth/')
    expect(update).toHaveBeenCalledTimes(1)

    const otherUpdate = await handleExecutionUpdate(client, workerConfig, {
      execution: 'exec_other',
      status: 'running',
    })
    expect(errorCode(otherUpdate)).toContain('auth/forbidden-capability')
    expect(update).toHaveBeenCalledTimes(1)

    const ownReport = await handleExecutionReportSubmit(client, workerConfig, {
      execution: 'exec_own',
      bodyMarkdown: 'done',
    })
    expect(errorCode(ownReport)).not.toContain('auth/')
    expect(report).toHaveBeenCalledTimes(1)

    const otherReport = await handleExecutionReportSubmit(
      client,
      workerConfig,
      { execution: 'exec_other', bodyMarkdown: 'done' }
    )
    expect(errorCode(otherReport)).toContain('auth/forbidden-capability')
    expect(report).toHaveBeenCalledTimes(1)
  })

  it('denies execution writes for workers without caller identity', async () => {
    vi.stubEnv(WORKER_RUN_ENV, 'run_own')
    const update = vi.spyOn(client.delivery.executions, 'update')

    const denied = await handleExecutionUpdate(client, workerConfig, {
      execution: 'exec_own',
      status: 'running',
    })
    expect(errorCode(denied)).toContain('auth/missing-caller-identity')
    expect(update).not.toHaveBeenCalled()
  })

  it('lets a worker delegate children of its own execution only', async () => {
    grantEnv()
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: mockExecution({ runId: 'run_own', delegationDepth: 1 }),
      error: null,
    })
    const create = vi
      .spyOn(client.delivery.executions, 'create')
      .mockResolvedValue({
        data: mockExecution({ id: 'exec_child', runId: 'run_own' }),
        error: null,
      })

    const allowed = await handleExecutionDelegate(client, workerConfig, {
      parentExecutionId: 'exec_own',
      role: 'implementer',
    })
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(create).toHaveBeenCalledWith(
      'org_test_123',
      'run_own',
      expect.objectContaining({
        parentExecutionId: 'exec_own',
        role: 'implementer',
      })
    )

    const foreignParent = await handleExecutionDelegate(client, workerConfig, {
      parentExecutionId: 'exec_other',
      role: 'implementer',
    })
    expect(errorCode(foreignParent)).toContain('auth/forbidden-capability')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('denies delegation without caller identity or beyond max depth', async () => {
    vi.stubEnv(WORKER_RUN_ENV, 'run_own')
    const create = vi.spyOn(client.delivery.executions, 'create')

    const noIdentity = await handleExecutionDelegate(client, workerConfig, {
      parentExecutionId: 'exec_own',
      role: 'implementer',
    })
    expect(errorCode(noIdentity)).toContain('auth/missing-caller-identity')
    expect(create).not.toHaveBeenCalled()

    grantEnv()
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: mockExecution({ runId: 'run_own', delegationDepth: 4 }),
      error: null,
    })
    const tooDeep = await handleExecutionDelegate(client, workerConfig, {
      parentExecutionId: 'exec_own',
      role: 'implementer',
    })
    expect(errorCode(tooDeep)).toContain('projects/execution-max-depth')
    expect(create).not.toHaveBeenCalled()
  })

  it('confines delegated children to the granted run scope', async () => {
    grantEnv()
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: mockExecution({ runId: 'run_other', delegationDepth: 0 }),
      error: null,
    })
    const create = vi.spyOn(client.delivery.executions, 'create')

    const wrongRun = await handleExecutionDelegate(client, workerConfig, {
      parentExecutionId: 'exec_own',
      role: 'implementer',
    })
    expect(errorCode(wrongRun)).toContain('auth/forbidden-capability')
    expect(create).not.toHaveBeenCalled()

    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: mockExecution({ runId: 'run_own', delegationDepth: 0 }),
      error: null,
    })
    vi.spyOn(client.delivery.steps, 'retrieve').mockResolvedValue({
      data: mockStep({ runId: 'run_other' }),
      error: null,
    })
    const wrongStep = await handleExecutionDelegate(client, workerConfig, {
      parentExecutionId: 'exec_own',
      role: 'implementer',
      stepId: 'stp_1',
    })
    expect(errorCode(wrongStep)).toContain('auth/forbidden-capability')
    expect(create).not.toHaveBeenCalled()
  })

  it('denies token minting to workers even when self-targeted', async () => {
    grantEnv()
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: mockExecution({ runId: 'run_own', delegationDepth: 0 }),
      error: null,
    })
    const issue = vi.spyOn(client.delivery.delegation, 'issue')
    const revoke = vi.spyOn(client.delivery.delegation, 'revoke')

    const denied = await handleDelegationTokenCreate(client, workerConfig, {
      execution: 'exec_own',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(issue).not.toHaveBeenCalled()

    const revokeDenied = await handleDelegationTokenRevoke(
      client,
      workerConfig,
      { tokenId: 'delt_1' }
    )
    expect(errorCode(revokeDenied)).toContain('auth/forbidden-capability')
    expect(revoke).not.toHaveBeenCalled()
  })

  it('denies execution creation to workers', async () => {
    grantEnv()
    const create = vi.spyOn(client.delivery.executions, 'create')

    const denied = await handleExecutionCreate(client, workerConfig, {
      run: 'run_own',
      role: 'implementer',
    })
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(create).not.toHaveBeenCalled()
  })

  it('scopes reconciliation to the granted project and run', async () => {
    grantEnv()
    const handlers = new Map<string, (args: never) => Promise<unknown>>()
    registerSoftwareTools(
      {
        registerTool: (
          name: string,
          _definition: unknown,
          handler: (args: never) => Promise<unknown>
        ) => {
          handlers.set(name, handler)
        },
      } as never,
      client,
      workerConfig
    )
    const reconcile = vi.spyOn(client.software, 'reconcile').mockResolvedValue({
      data: {
        runId: 'run_own',
        docsStatus: 'ok',
        staleBindings: 0,
        warnings: [],
      } as never,
      error: null,
    })
    const upsert = vi.spyOn(client.software, 'upsert')
    const seed = vi.spyOn(client.software, 'seed')
    const observe = vi.spyOn(client.software, 'observeSource')
    const docsCollect = vi.spyOn(client.docs, 'collect')

    const reconcileHandler = handlers.get('development_reconcile')
    expect(reconcileHandler).toBeDefined()
    const allowed = await reconcileHandler?.({
      projectId: 'prj_own',
      input: { runId: 'run_own', sourceRef: 'test:1' },
    } as never)
    expect(errorCode(allowed)).not.toContain('auth/')
    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(observe).not.toHaveBeenCalled()
    expect(docsCollect).not.toHaveBeenCalled()

    const denied = await reconcileHandler?.({
      projectId: 'prj_own',
      input: { runId: 'run_other', sourceRef: 'test:2' },
    } as never)
    expect(errorCode(denied)).toContain('auth/forbidden-capability')
    expect(reconcile).toHaveBeenCalledTimes(1)

    const upsertHandler = handlers.get('software_entity_upsert')
    expect(upsertHandler).toBeDefined()
    const upsertDenied = await upsertHandler?.({
      projectId: 'prj_own',
      entity: { key: 'svc', name: 'svc' },
    } as never)
    expect(errorCode(upsertDenied)).toContain('auth/forbidden-capability')
    expect(upsert).not.toHaveBeenCalled()

    const seedHandler = handlers.get('software_structural_seed')
    expect(seedHandler).toBeDefined()
    const seedDenied = await seedHandler?.({
      projectId: 'prj_own',
      seed: {
        repositoryId: 'repo_1',
        application: { key: 'acme-app', name: 'Acme' },
        roots: [],
      },
    } as never)
    expect(errorCode(seedDenied)).toContain('auth/forbidden-capability')
    expect(seed).not.toHaveBeenCalled()
  })

  it('bootstraps a worker with its full assignment context', async () => {
    grantEnv()
    vi.spyOn(client.delivery.executions, 'retrieve').mockImplementation(
      async (_org, id) => ({
        data: mockExecution({
          id,
          runId: 'run_own',
          delegationDepth: 1,
          briefId: id === 'exec_own' ? 'brf_1' : null,
          stepId: id === 'exec_own' ? 'stp_1' : null,
          parentExecutionId: id === 'exec_own' ? 'exec_parent' : null,
        }),
        error: null,
      })
    )
    vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
      data: {
        id: 'run_own',
        number: 1,
        title: 'M3',
        issueId: 'iss_123',
      } as never,
      error: null,
    })
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    vi.spyOn(client.delivery.briefs, 'retrieve').mockResolvedValue({
      data: { id: 'brf_1', title: 'Build it' } as never,
      error: null,
    })
    vi.spyOn(client.delivery.steps, 'retrieve').mockResolvedValue({
      data: mockStep(),
      error: null,
    })

    const result = await handleExecutionContext(client, workerConfig, {})
    expect(errorCode(result)).not.toContain('auth/')
    expect(errorCode(result)).toContain('CONSOLE-12')
    expect(errorCode(result)).toContain('exec_parent')

    const delegated = await handleExecutionContext(
      client,
      {
        ...config,
        profile: 'full',
        principal: {
          role: 'worker',
          grant: { executionId: 'exec_own' },
          capabilities: ['execution.self.read'],
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      {}
    )
    expect(delegated.structuredContent).toMatchObject({
      context: { allowedCapabilities: ['execution.self.read'] },
    })
  })

  it('confines context loading to the caller for non-orchestrators', async () => {
    grantEnv()
    const retrieve = vi.spyOn(client.delivery.executions, 'retrieve')

    const foreign = await handleExecutionContext(client, workerConfig, {
      execution: 'exec_other',
    })
    expect(errorCode(foreign)).toContain('auth/forbidden-capability')
    expect(retrieve).not.toHaveBeenCalled()
  })

  it('keeps the orchestrator unrestricted on scoped tools', async () => {
    const orchestratorConfig = {
      ...config,
      profile: 'orchestrator' as const,
      defaultUserId: 'usr_root',
    }
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: { ...mockIssue, id: 'iss_other', identifier: 'OTHER-1' },
      error: null,
    })
    const create = vi
      .spyOn(client.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })

    const result = await handleIssueComment(client, orchestratorConfig, {
      issue: 'OTHER-1',
      body: 'root note',
    })
    expect(errorCode(result)).not.toContain('auth/')
    expect(create).toHaveBeenCalledTimes(1)
  })
})

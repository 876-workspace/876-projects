import { parseNativeRef } from '@876/projects/agent-lineage'
import type { AgentSession, Brief } from '@876/projects'

import { describeApiError } from '../api-error.js'
import type { HostEnvironment } from '../env.js'
import { buildDelegatedHarnessCommand, forwardCodexMcpEnv } from '../harnesses/command.js'
import { launchHarnessId } from '../harness.js'
import { RexClient } from '../runtimes/rex-client.js'
import { runInRex, type RexLaunch } from '../runtimes/rex-runner.js'
import { buildChildEnv } from './child-env.js'
import { readMachineId } from './machine.js'
import { nonInteractiveGitEnv } from './git-env.js'
import { headlessInstallEnv } from './root-sandbox.js'
import { buildResumeMetadata, type ResumeMetadata } from './resume.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'
import { buildWorkerPreamble } from './launch/worker-prompt.js'

export type RestartOutput = { log: (message: string) => void }

export type RestartDeps = {
  api?: DelegationApi | null
  runInRex?: (launch: RexLaunch, client: RexClient) => Promise<{ blockRef: string; pid: number | null }>
  rexClient?: RexClient
  env?: Record<string, string | undefined>
  cwd?: string
}

export const RESTART_USAGE =
  'Usage: eight76 restart --execution <id> [--reason <text>] [--json]'

const READY_PROCESS_STATUSES = new Set(['starting', 'connected', 'running'])

export function shouldRefuseRestart(session: AgentSession): string | null {
  if (session.executionStatus === 'running') {
    return `Execution ${session.id} is already running and cannot be restarted.`
  }
  if (
    session.processStatus &&
    READY_PROCESS_STATUSES.has(session.processStatus)
  ) {
    return `Execution ${session.id} is already ${session.processStatus} and cannot be restarted.`
  }
  if (
    session.executionStatus === 'completed' ||
    session.outcome === 'completed' ||
    session.outcome === 'handed_off'
  ) {
    return `Execution ${session.id} finished successfully and cannot be restarted.`
  }
  return null
}

function recordedResume(session: AgentSession): ResumeMetadata | null {
  const raw = session.runtime?.metadata?.resume
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const candidate = raw as Partial<ResumeMetadata>
  if (
    typeof candidate.harness !== 'string' ||
    typeof candidate.nativeSessionId !== 'string' ||
    typeof candidate.cwd !== 'string' ||
    !Array.isArray(candidate.command) ||
    candidate.command.length === 0 ||
    !candidate.command.every((part) => typeof part === 'string')
  ) {
    return null
  }
  return {
    harness: candidate.harness,
    nativeSessionId: candidate.nativeSessionId,
    cwd: candidate.cwd,
    command: candidate.command,
  }
}

function freshResumeMetadata(
  session: AgentSession,
  cwd: string
): ResumeMetadata | null {
  if (!session.nativeRef) return null
  const parsed = parseNativeRef(session.nativeRef)
  if (!parsed) return null
  return buildResumeMetadata(
    { harness: parsed.harness, nativeSessionId: parsed.nativeSessionId },
    cwd
  )
}

/** Rex may have restored an earlier attempt's block as a fresh shell. Close it, never adopt it. */
async function closeEarlierAttempts(
  client: RexClient,
  executionId: string,
  attemptNumber: number
) {
  const blocks = await client.list().catch(() => [])
  for (const block of blocks) {
    const label = block.label ?? ''
    const attempt =
      label === executionId
        ? 1
        : label.startsWith(`${executionId}#`)
          ? Number(label.slice(executionId.length + 1))
          : null
    if (attempt === null || !Number.isInteger(attempt) || attempt >= attemptNumber)
      continue
    await client.close(block.block_id).catch(() => {})
  }
}

async function briefForRestart(
  api: DelegationApi,
  briefId: string
): Promise<Brief | null> {
  const result = await api.projects.delivery.briefs.retrieve(
    api.organizationId,
    briefId
  )
  if (result.error) throw new Error(describeApiError(result.error))
  return result.data
}

async function issueToken(
  api: DelegationApi,
  executionId: string,
  parentExecutionId: string | null | undefined
) {
  if (parentExecutionId) {
    const result = await api.launch.issueDelegationToken(executionId, {
      createdByExecutionId: parentExecutionId,
    })
    if (result.error || !result.data)
      throw new Error(
        result.error
          ? `delegation token issuance failed: ${result.error}`
          : 'delegation token issuance failed.'
      )
    return result.data.token
  }
  const result = await api.launch.issueDelegationToken(executionId, {})
  if (result.error || !result.data)
    throw new Error(
      result.error
        ? `delegation token issuance failed: ${result.error}`
        : 'delegation token issuance failed.'
    )
  return result.data.token
}

function buildLaunchEnv(
  base: Record<string, string | undefined>,
  injection: Record<string, string>,
  harness: string
): Record<string, string> {
  const result = buildChildEnv(
    nonInteractiveGitEnv(base),
    injection,
    headlessInstallEnv({
      harness: launchHarnessId(harness) ?? 'codex',
      access: 'standard',
    })
  )
  if (result.error) throw new Error(result.error)
  return result.env
}

export async function commandRestart(
  env: HostEnvironment,
  out: RestartOutput,
  argv: string[],
  deps: RestartDeps = {}
): Promise<number> {
  const executionId = (() => {
    const index = argv.findIndex((arg) => arg === '--execution' || arg === '-e')
    if (index >= 0) return argv[index + 1]
    return argv.find((arg) => !arg.startsWith('--'))
  })()
  if (!executionId) {
    out.log(RESTART_USAGE)
    return 2
  }
  const json = argv.includes('--json')
  const logError = (message: string) => {
    out.log(json ? JSON.stringify({ ok: false, error: message }) : message)
  }

  const api =
    deps.api === undefined ? await resolveDelegationApi(env.homeDir) : deps.api
  if (!api) {
    logError('No credentials: run eight76 login or connect first.')
    return 1
  }

  const sessionResult = await api.projects.agentSessions.retrieve(
    api.organizationId,
    executionId
  )
  if (sessionResult.error || !sessionResult.data) {
    logError(
      sessionResult.error
        ? describeApiError(sessionResult.error)
        : `Execution ${executionId} was not found.`
    )
    return 1
  }
  const session = sessionResult.data
  const refusal = shouldRefuseRestart(session)
  if (refusal) {
    logError(refusal)
    return 1
  }

  const reason = (() => {
    const index = argv.findIndex((arg) => arg === '--reason')
    return index >= 0 ? argv[index + 1] : undefined
  })()
  const resume =
    recordedResume(session) ??
    freshResumeMetadata(session, deps.cwd ?? process.cwd())
  const parentExecutionId = session.parentId ?? undefined
  const briefId = session.briefId ?? undefined
  const baseEnv = deps.env ?? process.env

  let attemptNumber = (session.runtime?.attemptNumber ?? 1) + 1
  let label = `${executionId}#${attemptNumber}`
  let launch: RexLaunch
  if (resume) {
    const token = await issueToken(api, executionId, parentExecutionId)
    const injection: Record<string, string> = {
      PROJECTS_EXECUTION_ID: executionId,
      PROJECTS_DELEGATION_TOKEN: token,
      PROJECTS_RUN_ID: session.runId,
      ...(briefId ? { PROJECTS_BRIEF_ID: briefId } : {}),
      ...(parentExecutionId
        ? { PROJECTS_PARENT_SESSION: parentExecutionId }
        : {}),
      PROJECTS_ORGANIZATION_ID: api.organizationId,
      ...(api.baseUrl ? { PROJECTS_API_URL: api.baseUrl } : {}),
      ...(session.issueId ? { PROJECTS_ISSUE_ID: session.issueId } : {}),
      INIT_CWD: resume.cwd,
    }
    launch = {
      executionId,
      label,
      cwd: resume.cwd,
      command: forwardCodexMcpEnv(resume.command, Object.keys(injection)),
      env: buildLaunchEnv(baseEnv, injection, resume.harness),
      homeDir: env.homeDir,
    }
  } else {
    if (!briefId) {
      logError(`Execution ${executionId} has no recorded resume metadata or Brief.`)
      return 1
    }
    const brief = await briefForRestart(api, briefId)
    if (!brief) {
      logError(`Brief ${briefId} for execution ${executionId} was not found.`)
      return 1
    }
    const cwd = deps.cwd ?? process.cwd()
    const token = await issueToken(api, executionId, parentExecutionId)
    const injection: Record<string, string> = {
      PROJECTS_EXECUTION_ID: executionId,
      PROJECTS_DELEGATION_TOKEN: token,
      PROJECTS_RUN_ID: session.runId,
      PROJECTS_BRIEF_ID: brief.id,
      ...(parentExecutionId
        ? { PROJECTS_PARENT_SESSION: parentExecutionId }
        : {}),
      PROJECTS_ORGANIZATION_ID: api.organizationId,
      ...(api.baseUrl ? { PROJECTS_API_URL: api.baseUrl } : {}),
      ...(session.issueId ? { PROJECTS_ISSUE_ID: session.issueId } : {}),
      INIT_CWD: cwd,
    }
    const harness =
      launchHarnessId(session.identity.harness.value ?? '') ?? 'codex'
    const prompt = buildWorkerPreamble({
      brief,
      cwd,
      includeBriefBody: false,
      harness,
    })
    const command = buildDelegatedHarnessCommand(
      {
        taskId: executionId,
        briefId: brief.id,
        harness,
        model: session.identity.model.value ?? undefined,
        effort: session.identity.reasoningEffort.value ?? undefined,
        access: 'standard',
        cwd,
        timeoutMs: undefined,
      },
      prompt,
      { args: [] }
    )
    launch = {
      executionId,
      label,
      cwd,
      command: forwardCodexMcpEnv(command, Object.keys(injection)),
      env: buildLaunchEnv(baseEnv, injection, harness),
      homeDir: env.homeDir,
    }
  }

  try {
    const client = deps.rexClient ?? new RexClient()
    const restarted = await api.projects.delivery.delegation.restart(
      api.organizationId,
      executionId,
      ...(reason ? [{ reason }] : [{}])
    )
    if (restarted.error || !restarted.data) {
      logError(
        restarted.error
          ? describeApiError(restarted.error)
          : `Execution ${executionId} could not be restarted.`
      )
      return 1
    }
    attemptNumber = restarted.data.attemptNumber
    label = `${executionId}#${attemptNumber}`
    launch = { ...launch, label }
    await closeEarlierAttempts(client, executionId, attemptNumber)
    let started: { blockRef: string; pid: number | null }
    try {
      started = await (deps.runInRex ?? runInRex)(launch, client)
    } catch (error) {
      // No worker exists for this attempt. Say so, so the Execution can be restarted again.
      await api.projects.delivery.delegation
        .runtimeUpdate(api.organizationId, executionId, {
          provider: 'rex',
          authority: 'projects',
          runtimeStatus: 'startup_failed',
          terminationReason: `Attempt ${attemptNumber} did not start: ${error instanceof Error ? error.message : String(error)}`.slice(0, 1000),
          metadata: { rexAttempt: attemptNumber },
        })
        .catch(() => null)
      throw error
    }
    const machineId = await readMachineId(env.homeDir).catch(() => null)
    const updated = await api.projects.delivery.delegation.runtimeUpdate(
      api.organizationId,
      executionId,
      {
        provider: 'rex',
        authority: 'projects',
        runtimeStatus: 'running',
        threadRef: started.blockRef,
        ...(started.pid ? { pid: started.pid } : {}),
        ...(machineId ? { machineId } : {}),
        metadata: { rexRef: started.blockRef, rexAttempt: attemptNumber },
      }
    )
    if (updated.error || !updated.data) {
      throw new Error(
        updated.error
          ? describeApiError(updated.error)
          : 'runtime update failed'
      )
    }
    const output = {
      ok: true,
      executionId,
      attemptNumber,
      label,
      blockRef: started.blockRef,
      pid: started.pid,
      resume: Boolean(resume),
    }
    out.log(json ? JSON.stringify(output, null, 2) : `Restarted ${executionId} as attempt ${attemptNumber} (${label}).`)
    return 0
  } catch (error) {
    logError(
      `Could not restart ${executionId}: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }
}

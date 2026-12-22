import { type AgentSession } from '@876/projects'

import { describeApiError } from '../api-error.js'
import type { HostEnvironment } from '../env.js'
import { RexClient } from '../runtimes/rex-client.js'
import { runInRex, type RexLaunch } from '../runtimes/rex-runner.js'
import { launchRexAttempt } from './attempt-launch.js'
import { buildFreshLaunch, buildResumeLaunch, resumeForSession } from './resume-launch.js'
import { removeWorkerPrompt } from '../harnesses/worker-prompt-input.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'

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

function attemptDeadline(session: AgentSession): string | undefined {
  const deadline = session.runtime?.metadata?.deadlineAt
  return typeof deadline === 'string' ? deadline : undefined
}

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
  const resume = resumeForSession(session, deps.cwd ?? process.cwd())
  const briefId = session.briefId ?? undefined
  const baseEnv = deps.env ?? process.env
  const initialLabel = executionId

  let launch: RexLaunch
  if (resume) {
    launch = await buildResumeLaunch({
      api,
      session,
      resume,
      baseEnv,
      homeDir: env.homeDir,
      label: initialLabel,
    })
  } else {
    if (!briefId) {
      logError(`Execution ${executionId} has no recorded resume metadata or Brief.`)
      return 1
    }
    launch = await buildFreshLaunch({
      api,
      session,
      briefId,
      baseEnv,
      homeDir: env.homeDir,
      cwd: deps.cwd ?? process.cwd(),
      label: initialLabel,
    })
  }

  // Once Rex has the launch, the worker or a failed start removes the prompt file.
  let handedToRex = false
  const startInRex = deps.runInRex ?? runInRex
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
    const started = await launchRexAttempt({
      api,
      client,
      runInRex: (rexLaunch, rexClient) => {
        handedToRex = true
        return startInRex(rexLaunch, rexClient)
      },
      homeDir: env.homeDir,
      sessionId: executionId,
      attemptNumber: restarted.data.attemptNumber,
      launch,
      deadlineAt: attemptDeadline(session),
    })
    const output = {
      ok: true,
      executionId,
      attemptNumber: started.attemptNumber,
      label: started.label,
      blockRef: started.blockRef,
      pid: started.pid,
      resume: Boolean(resume),
    }
    out.log(
      json
        ? JSON.stringify(output, null, 2)
        : `Restarted ${executionId} as attempt ${started.attemptNumber} (${started.label}).`
    )
    return 0
  } catch (error) {
    logError(
      `Could not restart ${executionId}: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  } finally {
    if (!handedToRex) await removeWorkerPrompt(launch.command)
  }
}

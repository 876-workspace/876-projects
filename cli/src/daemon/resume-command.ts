import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

import { DelegationRejectedError, type AgentSession, type DelegationRejectReason } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { describeApiError } from '../api-error.js'
import { RexClient } from '../runtimes/rex-client.js'
import { RexLaunchError, runInRex, type RexLaunch } from '../runtimes/rex-runner.js'
import { resumeEnv } from './child-env.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'
import {
  formatResumeCommand,
  resumeCommandFor,
  type ResumeMetadata,
} from './resume.js'
import { buildResumeLaunch, resumeForSession } from './resume-launch.js'
import { launchRexAttempt } from './attempt-launch.js'

export type ResumeOutput = { log: (message: string) => void }

export type ResumeDeps = {
  api?: DelegationApi | null
  rexClient?: RexClient
  runInRex?: (
    launch: RexLaunch,
    client: RexClient
  ) => Promise<{ blockRef: string; pid: number | null }>
  env?: Record<string, string | undefined>
  spawn?: typeof spawn
}

const READY_PROCESS_STATUSES = new Set(['starting', 'connected', 'running'])

function attemptDeadline(session: AgentSession): string | undefined {
  const deadline = session.runtime?.metadata?.deadlineAt
  return typeof deadline === 'string' ? deadline : undefined
}

function rexResumeRejectReason(error: unknown): DelegationRejectReason {
  if (error instanceof DelegationRejectedError) return error.reason
  if (error instanceof RexLaunchError) return 'invalid-config'
  return 'invalid-config'
}

function refusalForResume(session: AgentSession): string | null {
  if (session.executionStatus === 'running') {
    return `Execution ${session.id} is already running and cannot be resumed.`
  }
  if (
    session.processStatus &&
    READY_PROCESS_STATUSES.has(session.processStatus)
  ) {
    return `Execution ${session.id} is already ${session.processStatus} and cannot be resumed.`
  }
  if (
    session.executionStatus === 'completed' ||
    session.outcome === 'completed' ||
    session.outcome === 'handed_off'
  ) {
    return `Execution ${session.id} finished successfully and cannot be resumed.`
  }
  return null
}

async function readSession(
  env: HostEnvironment,
  executionId: string,
  read: ((executionId: string) => Promise<AgentSession | null>) | undefined,
  deps: ResumeDeps
): Promise<agentSessionLookup> {
  if (read) {
    const session = await read(executionId)
    return session
      ? { session, api: deps.api ?? undefined, error: null }
      : { session: null, error: `Session ${executionId} could not be read.` }
  }
  const api =
    deps.api === undefined ? await resolveDelegationApi(env.homeDir) : deps.api
  if (!api)
    return {
      session: null,
      error: `Session ${executionId} could not be read; run eight76 login first.`,
    }
  const result = await api.projects.agentSessions.retrieve(
    api.organizationId,
    executionId
  )
  if (result.error || !result.data)
    return {
      session: null,
      error: result.error
        ? describeApiError(result.error)
        : `Session ${executionId} could not be read; run eight76 login first.`,
    }
  return { session: result.data, api, error: null }
}

type agentSessionLookup =
  | { session: AgentSession; api?: DelegationApi; error: null }
  | { session: null; api?: DelegationApi; error: string }

async function resumeInRex(
  env: HostEnvironment,
  deps: ResumeDeps,
  api: DelegationApi,
  session: AgentSession,
  resume: ResumeMetadata
): Promise<{ attemptNumber: number; label: string; blockRef: string; pid: number | null }> {
  const launch = await buildResumeLaunch({
    api,
    session,
    resume,
    baseEnv: deps.env ?? process.env,
    homeDir: env.homeDir,
    label: session.id,
  })
  const client = deps.rexClient ?? new RexClient()
  const restarted = await api.projects.delivery.delegation.restart(
    api.organizationId,
    session.id,
    { reason: 'resume requested' }
  )
  if (restarted.error || !restarted.data) {
    throw new Error(
      restarted.error
        ? describeApiError(restarted.error)
        : `Execution ${session.id} could not be resumed.`
    )
  }
  return await launchRexAttempt({
    api,
    client,
    runInRex: deps.runInRex ?? runInRex,
    homeDir: env.homeDir,
    sessionId: session.id,
    attemptNumber: restarted.data.attemptNumber,
    launch,
    deadlineAt: attemptDeadline(session),
  })
}

/** `eight76 resume <executionId> [--print]` */
export async function commandResume(
  env: HostEnvironment,
  out: ResumeOutput,
  args: string[],
  read?: (executionId: string) => Promise<AgentSession | null>,
  deps: ResumeDeps = {}
): Promise<number> {
  const executionId = args.find((arg) => !arg.startsWith('--'))
  if (!executionId) {
    out.log('Usage: eight76 resume <executionId> [--print]')
    return 1
  }
  const lookedUp = await readSession(env, executionId, read, deps)
  const session = lookedUp.session
  if (!session) {
    out.log(lookedUp.error!)
    return 1
  }
  const refusal = refusalForResume(session)
  if (refusal) {
    out.log(refusal)
    return 1
  }
  const resume =
    resumeForSession(session, process.cwd()) ??
    (session.runtime?.provider === 'rex'
      ? resumeFromNativeRef(session, process.cwd())
      : null)
  if (!resume) {
    out.log(
      `No resume command is recorded for ${executionId}: the daemon did not see this session end, or its harness has no verified resume form.`
    )
    return 1
  }
  if (!existsSync(resume.cwd)) {
    out.log(`The working directory ${resume.cwd} no longer exists.`)
    return 1
  }
  const parent = session.parentId
  if (args.includes('--print')) {
    out.log(formatResumeCommand(resume, parent))
    out.log(`Resumes ${resume.harness} session ${resume.nativeSessionId}.`)
    return 0
  }
  if (session.runtime?.provider === 'rex') {
    if (!lookedUp.api) {
      const error = 'No credentials: run eight76 login or connect first.'
      out.log(
        JSON.stringify(
          { ok: false, reason: 'invalid-credentials', error },
          null,
          2
        )
      )
      return 1
    }
    try {
      const started = await resumeInRex(env, deps, lookedUp.api, session, resume)
      out.log(
        `Resumed ${executionId} as attempt ${started.attemptNumber} (${started.label}).`
      )
      return 0
    } catch (error) {
      const reason = rexResumeRejectReason(error)
      out.log(
        JSON.stringify(
          {
            ok: false,
            reason,
            error: error instanceof Error ? error.message : String(error),
          },
          null,
          2
        )
      )
      return 1
    }
  }
  const [bin, ...rest] = resume.command
  const child = (deps.spawn ?? spawn)(bin!, rest, {
    cwd: resume.cwd,
    stdio: 'inherit',
    env: resumeEnv(deps.env ?? process.env, parent),
  })
  return await new Promise((resolve) => {
    child.on('error', () => {
      out.log(`Could not start ${bin}.`)
      resolve(1)
    })
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

function resumeFromNativeRef(
  session: AgentSession,
  fallbackCwd: string
): ResumeMetadata | null {
  const ref = session.nativeRef
  if (!ref) return null
  const separator = ref.indexOf(':')
  if (separator <= 0) return null
  const harness = ref.slice(0, separator)
  const nativeSessionId = ref.slice(separator + 1)
  const command = resumeCommandFor(harness, nativeSessionId)
  return command ? { harness, nativeSessionId, cwd: fallbackCwd, command } : null
}

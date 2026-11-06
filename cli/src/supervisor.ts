import { execFile, spawn } from 'node:child_process'
import { hostname } from 'node:os'
import { promisify } from 'node:util'
import { harnessIdentity, launchAgent, type LaunchRequest } from './launch.js'
import { hostEnvironmentFromProcess } from './env.js'
import {
  createLaunchProjectsClient,
  resolveLaunchProjectsConfig,
} from './projects.js'
import { readCredentials } from './integration/credentials.js'
import { formatEndReason } from '@876/projects/agent-end-reason'
import { CodexActivityObserver } from './harnesses/codex-activity.js'

export type SupervisorPayload = {
  request: LaunchRequest
  startupTimeoutMs: number
  queue?: { itemId: string; leaseId: string; leaseSeconds: number }
}
export type SupervisorReady = {
  ok: boolean
  executionId: string
  status: string
  error?: string
}

const execFileAsync = promisify(execFile)
async function worktreeRevision(
  cwd: string | undefined
): Promise<string | undefined> {
  if (!cwd) return undefined
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['rev-parse', '--verify', 'HEAD'],
      { cwd, timeout: 5000, maxBuffer: 4096 }
    )
    const value = stdout.trim()
    return /^[0-9a-f]{40,64}$/.test(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** Launch a detached trusted supervisor; its IPC carries the claim, never argv. */
export function startDetachedSupervisor(
  payload: SupervisorPayload,
  executable = process.argv[1]
): Promise<SupervisorReady> {
  return new Promise((resolve) => {
    const executionId = payload.request.tracked?.prepared?.executionId ?? ''
    if (!executable)
      return resolve({
        ok: false,
        executionId,
        status: 'failed',
        error: 'Runtime entry point is unavailable.',
      })
    const child = spawn(
      process.execPath,
      [executable, 'agent', '__supervise'],
      {
        detached: true,
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: process.env,
      }
    )
    let settled = false
    const finish = (value: SupervisorReady) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (child.connected) child.disconnect()
      child.unref()
      resolve(value)
    }
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      finish({
        ok: false,
        executionId,
        status: 'failed',
        error: 'Supervisor startup timed out.',
      })
    }, payload.startupTimeoutMs + 10_000)
    child.once('error', (error) =>
      finish({ ok: false, executionId, status: 'failed', error: error.message })
    )
    child.once('exit', () =>
      finish({
        ok: false,
        executionId,
        status: 'failed',
        error: 'Supervisor exited before confirming startup.',
      })
    )
    child.on('message', (message) => {
      if (message && typeof message === 'object' && 'ok' in message)
        finish(message as SupervisorReady)
    })
    try {
      child.send(payload, (error) => {
        if (error)
          finish({
            ok: false,
            executionId,
            status: 'failed',
            error: error.message,
          })
      })
    } catch (error) {
      finish({
        ok: false,
        executionId,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

/** Owns the worker through exit, timeout, reconciliation and credential cleanup. */
export async function runSupervisor(
  payload: SupervisorPayload,
  notify: (result: SupervisorReady) => void
): Promise<void> {
  const host = hostEnvironmentFromProcess()
  const resolved = resolveLaunchProjectsConfig(
    process.env,
    await readCredentials(host.homeDir)
  )
  const tracked = payload.request.tracked
  const prepared = tracked?.prepared
  if (!resolved.data || !tracked || (payload.queue && !prepared)) {
    notify({
      ok: false,
      executionId: prepared?.executionId ?? '',
      status: 'failed',
      error: resolved.error ?? 'Prepared assignment is missing.',
    })
    return
  }
  const projects = createLaunchProjectsClient(resolved.data)
  const queue = payload.queue
  let executionId = prepared?.executionId ?? ''
  const baseRevision = queue
    ? await worktreeRevision(payload.request.cwd)
    : undefined
  let workerPid: number | null = null
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined
  let heartbeatInFlight: Promise<unknown> | undefined
  const heartbeat = () => {
    if (
      !queue ||
      !executionId ||
      !projects.dispatchHeartbeat ||
      heartbeatInFlight
    )
      return
    heartbeatInFlight = projects
      .dispatchHeartbeat(tracked.runId, queue.itemId, {
        parentExecutionId: tracked.parentExecutionId,
        leaseId: queue.leaseId,
        leaseSeconds: queue.leaseSeconds,
        executionId,
        harness: payload.request.harnessId,
        ...(workerPid ? { workerPid, workerHost: hostname() } : {}),
        ...(payload.request.delegation?.model
          ? { modelIdentifier: payload.request.delegation.model }
          : {}),
        ...(baseRevision ? { baseRevision } : {}),
      })
      .catch(() => null)
      .finally(() => {
        heartbeatInFlight = undefined
      })
  }
  const finishQueue = async (
    processResult: 'exited' | 'failed' | 'stalled' | 'canceled',
    summary?: string | null
  ) => {
    if (heartbeatTimer) clearInterval(heartbeatTimer)
    await heartbeatInFlight
    if (queue && projects.dispatchFinish) {
      const resultRevision = await worktreeRevision(payload.request.cwd)
      await projects.dispatchFinish(tracked.runId, queue.itemId, {
        parentExecutionId: tracked.parentExecutionId,
        leaseId: queue.leaseId,
        ...(executionId ? { executionId } : {}),
        processResult,
        summary,
        ...(resultRevision ? { resultRevision } : {}),
      })
    }
  }
  const identity = payload.request.delegation
    ? null
    : harnessIdentity(payload.request.command)
  const codexActivity =
    payload.request.harnessId === 'codex' && projects.sessionUpdate
      ? new CodexActivityObserver((input) =>
          projects.sessionUpdate!(executionId, input)
        )
      : null
  const bound = prepared
    ? await projects.bindRuntime!(executionId, {
        parentExecutionId: tracked.parentExecutionId,
        provider: '876-agent-runtime',
        authority: 'projects',
        harness: payload.request.harnessId,
        model:
          payload.request.delegation?.model ??
          identity?.rawModelIdentifier ??
          undefined,
        reasoningEffort:
          payload.request.delegation?.effort ??
          identity?.rawReasoningEffort ??
          undefined,
        accessMode: payload.request.delegation?.access ?? 'standard',
      })
    : null
  if (bound?.error) {
    await projects.updateExecution(executionId, { status: 'running' })
    await projects.updateExecution(executionId, {
      status: 'failed',
      terminationReason: formatEndReason('crashed', bound.error),
      outcome: 'failed',
      finishedAt: Math.floor(Date.now() / 1000),
    })
    heartbeat()
    await finishQueue('failed', bound.error)
    notify({ ok: false, executionId, status: 'failed', error: bound.error })
    return
  }
  heartbeat()
  if (queue) {
    heartbeatTimer = setInterval(
      heartbeat,
      Math.max(10_000, Math.floor((queue.leaseSeconds * 1000) / 3))
    )
    heartbeatTimer.unref()
  }
  let reported = false
  let poll: ReturnType<typeof setTimeout> | undefined
  const report = (value: SupervisorReady) => {
    if (reported) return
    reported = true
    if (timer) clearTimeout(timer)
    if (poll) clearTimeout(poll)
    notify(value)
  }
  const check = async () => {
    if (reported) return
    if (!executionId) return
    const activity = await projects.sessionActivity!(executionId).catch(
      (error) => ({
        data: null,
        error: error instanceof Error ? error.message : String(error),
      })
    )
    if (reported) return
    if (activity.data?.lastActivityAt) {
      report({ ok: true, executionId, status: 'connected' })
      return
    }
    if (activity.data?.state === 'ended') {
      report({
        ok: false,
        executionId,
        status: 'failed',
        error: activity.data.summary ?? 'Worker ended before connecting.',
      })
      return
    }
    poll = setTimeout(() => void check(), 1000)
  }
  let startupTimedOut = false
  const timer = setTimeout(() => {
    startupTimedOut = !reported
    report({
      ok: false,
      executionId,
      status: 'failed',
      error: 'Worker did not connect before the startup timeout.',
    })
    if (workerPid) {
      try {
        process.kill(workerPid, 'SIGTERM')
      } catch {
        /* already exited */
      }
    }
  }, payload.startupTimeoutMs)
  const outcome = await launchAgent(host, payload.request, {
    projects,
    supervised: { startupTimedOut: () => startupTimedOut },
    onStdout: (chunk) => codexActivity?.push(chunk),
    onSpawn(pid, spawnedExecutionId) {
      executionId = spawnedExecutionId ?? executionId
      workerPid = pid
      heartbeat()
      if (pid && reported) {
        try {
          process.kill(pid, 'SIGTERM')
        } catch {
          /* already exited */
        }
      } else if (pid) void check()
    },
  })
  if (!outcome.executionId && prepared) {
    await projects.updateExecution(prepared.executionId, { status: 'running' })
    await projects.updateExecution(prepared.executionId, {
      status: 'failed',
      terminationReason: formatEndReason(
        'crashed',
        outcome.error ?? 'Worker failed preflight.'
      ),
      outcome: 'failed',
      finishedAt: Math.floor(Date.now() / 1000),
    })
  }
  if (!reported) {
    report({
      ok: false,
      executionId: outcome.executionId ?? executionId,
      status: 'failed',
      error: outcome.error ?? 'Worker exited before connecting.',
    })
  }
  await finishQueue(
    outcome.timedOut
      ? 'stalled'
      : outcome.signal
        ? 'canceled'
        : outcome.exitCode === 0
          ? 'exited'
          : 'failed',
    outcome.error
  )
}

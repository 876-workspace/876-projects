import { spawn } from 'node:child_process'
import type { HostEnvironment } from './env.js'
import type { LaunchProjectsClient } from './projects.js'
import type { SupervisorPayload } from './supervisor.js'

export type DispatchSupervisorInput = {
  runId: string
  parentExecutionId: string
  profiles: Record<string, string>
  pollMs: number
  leaseSeconds: number
}
type Delegate = (
  env: HostEnvironment,
  out: { log(message: string): void },
  args: string[],
  executable?: string,
  queue?: SupervisorPayload['queue']
) => Promise<number>

export function startDispatchSupervisor(
  input: DispatchSupervisorInput,
  executable = process.argv[1]
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    if (!executable)
      return resolve({
        ok: false,
        error: 'Runtime entry point is unavailable.',
      })
    const child = spawn(process.execPath, [executable, 'agent', '__dispatch'], {
      detached: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: process.env,
    })
    let settled = false
    const finish = (result: { ok: boolean; error?: string }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (child.connected) child.disconnect()
      child.unref()
      resolve(result)
    }
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      finish({
        ok: false,
        error: 'Dispatch supervisor did not acquire its lease.',
      })
    }, 20_000)
    child.once('error', (error) => finish({ ok: false, error: error.message }))
    child.once('exit', () =>
      finish({
        ok: false,
        error: 'Dispatch supervisor exited before acquiring its lease.',
      })
    )
    child.on('message', (message) => {
      if (message && typeof message === 'object' && 'ok' in message)
        finish(message as { ok: boolean; error?: string })
    })
    try {
      child.send(input, (error) => {
        if (error) finish({ ok: false, error: error.message })
      })
    } catch (error) {
      finish({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

/** Drains a Run without requiring an orchestrator turn. Attempt supervisors own running workers. */
export async function runDispatchSupervisor(
  input: DispatchSupervisorInput,
  host: HostEnvironment,
  projects: LaunchProjectsClient,
  delegate: Delegate,
  notify: (result: { ok: boolean; error?: string }) => void
) {
  if (
    !projects.dispatchSupervisor ||
    !projects.dispatchClaim ||
    !projects.dispatchList ||
    !projects.dispatchFinish ||
    !projects.dispatchHeartbeat ||
    !projects.continuationBrief
  ) {
    notify({ ok: false, error: 'Dispatch client is unavailable.' })
    return
  }
  const acquired = await projects.dispatchSupervisor(input.runId, {
    parentExecutionId: input.parentExecutionId,
    leaseSeconds: input.leaseSeconds,
  })
  if (acquired.error !== null) {
    notify({ ok: false, error: acquired.error })
    return
  }
  const supervisorLeaseId = acquired.data.leaseId
  let supervisorExpiresAt = acquired.data.expiresAt
  let profiles = acquired.data.profiles
  notify({ ok: true })
  let stopping = false
  const stop = () => {
    stopping = true
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  const startups = new Set<Promise<void>>()
  let nextRenewal = Date.now() + (input.leaseSeconds * 1000) / 3
  let nextReconciliation = 0
  try {
    while (!stopping) {
      if (projects.sessionActivity && Date.now() >= nextReconciliation) {
        // The session service reconciles server-side liveness on reads, even
        // when no interactive orchestrator is polling the Run.
        await projects
          .sessionActivity(input.parentExecutionId)
          .catch(() => null)
        nextReconciliation = Date.now() + 60_000
      }
      if (Date.now() >= nextRenewal) {
        const renewed = await projects.dispatchSupervisor(input.runId, {
          parentExecutionId: input.parentExecutionId,
          leaseId: supervisorLeaseId,
          leaseSeconds: input.leaseSeconds,
        })
        if (renewed.error !== null) {
          if (Date.now() >= supervisorExpiresAt * 1000) break
          await new Promise((resolve) =>
            setTimeout(resolve, Math.min(input.pollMs, 5000))
          )
          continue
        }
        supervisorExpiresAt = renewed.data.expiresAt
        profiles = renewed.data.profiles
        nextRenewal = Date.now() + (input.leaseSeconds * 1000) / 3
      }
      const claimed = await projects.dispatchClaim(input.runId, {
        parentExecutionId: input.parentExecutionId,
        supervisorLeaseId,
        leaseSeconds: input.leaseSeconds,
      })
      if (claimed.error !== null) {
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(input.pollMs, 5000))
        )
        continue
      }
      const assignment = claimed.data.assignment
      if (assignment) {
        const { item, attempt } = assignment
        const startup = (async () => {
          let briefId = item.briefId
          let heartbeatInFlight: Promise<unknown> | undefined
          const beat = () => {
            if (heartbeatInFlight) return
            heartbeatInFlight = projects.dispatchHeartbeat!(
              input.runId,
              item.id,
              {
                parentExecutionId: input.parentExecutionId,
                leaseId: attempt.leaseId,
                leaseSeconds: input.leaseSeconds,
              }
            )
              .catch(() => null)
              .finally(() => {
                heartbeatInFlight = undefined
              })
          }
          const timer = setInterval(
            beat,
            Math.max(10_000, (input.leaseSeconds * 1000) / 3)
          )
          try {
            if (item.attemptCount > 1 && item.previousSummary) {
              const continuation = await projects.continuationBrief!(
                input.runId,
                input.parentExecutionId,
                briefId,
                item.id,
                item.attemptCount,
                item.previousSummary
              )
              if (continuation.error !== null)
                throw new Error(continuation.error)
              briefId = continuation.data.id
              const updated = await projects.dispatchHeartbeat!(
                input.runId,
                item.id,
                {
                  parentExecutionId: input.parentExecutionId,
                  leaseId: attempt.leaseId,
                  leaseSeconds: input.leaseSeconds,
                  briefId,
                }
              )
              if (updated.error !== null) throw new Error(updated.error)
            }
            const model = attempt.modelProfile
              ? profiles[attempt.modelProfile]
              : undefined
            if (attempt.modelProfile && !model)
              throw new Error(
                `Model profile ${attempt.modelProfile} is not configured.`
              )
            const args = [
              '--json',
              '--run',
              input.runId,
              '--parent-execution',
              input.parentExecutionId,
              '--issue',
              item.issueId,
              '--task',
              item.taskId,
              '--brief',
              briefId,
              '--harness',
              item.spec.harness,
              '--role',
              item.spec.role,
              '--access',
              item.spec.access,
              '--cwd',
              item.spec.worktree,
            ]
            if (model) args.push('--model', model)
            if (attempt.effort) args.push('--effort', attempt.effort)
            if (item.spec.timeoutMs)
              args.push('--timeout', String(item.spec.timeoutMs))
            const messages: string[] = []
            const code = await delegate(
              host,
              { log: (message) => messages.push(message) },
              args,
              undefined,
              {
                itemId: item.id,
                leaseId: attempt.leaseId,
                leaseSeconds: input.leaseSeconds,
              }
            )
            if (code !== 0) {
              let detail: { executionId?: string; error?: string } = {}
              try {
                detail = JSON.parse(messages.at(-1) ?? '{}') as typeof detail
              } catch {
                detail.error = messages.at(-1)
              }
              await projects.dispatchFinish!(input.runId, item.id, {
                parentExecutionId: input.parentExecutionId,
                leaseId: attempt.leaseId,
                executionId: detail.executionId,
                processResult: 'failed',
                summary: detail.error ?? 'Worker could not start.',
              })
            }
          } catch (error) {
            await projects.dispatchFinish!(input.runId, item.id, {
              parentExecutionId: input.parentExecutionId,
              leaseId: attempt.leaseId,
              processResult: 'failed',
              summary: error instanceof Error ? error.message : String(error),
            })
          } finally {
            clearInterval(timer)
            await heartbeatInFlight
          }
        })()
        startups.add(startup)
        void startup.finally(() => startups.delete(startup))
        continue
      }
      const listed = await projects.dispatchList(
        input.runId,
        input.parentExecutionId
      )
      if (listed.error !== null) {
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(input.pollMs, 5000))
        )
        continue
      }
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(1000, input.pollMs))
      )
    }
  } finally {
    await Promise.allSettled([...startups])
    await projects.dispatchSupervisor(input.runId, {
      parentExecutionId: input.parentExecutionId,
      leaseId: supervisorLeaseId,
      leaseSeconds: input.leaseSeconds,
      release: true,
    })
    process.off('SIGTERM', stop)
    process.off('SIGINT', stop)
  }
}

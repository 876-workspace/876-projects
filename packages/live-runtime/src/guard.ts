import { adapterFor } from './adapters/harnesses'
import type { GuardOutput } from './adapters/types'
import { classifyTool } from './classify'
import { extractTodos } from './todos/extract'

export type GuardPolicy = {
  /** Single broker call budget. */
  brokerCallMs: number
  /** Hold-and-heal window for one mutating call. */
  holdMaxMs: number
  /** Delay between heal polls. */
  healPollMs: number
  /** Whole-guard deadline, below the harness hook timeout. */
  totalBudgetMs: number
}

export const DEFAULT_GUARD_POLICY: GuardPolicy = {
  brokerCallMs: 1500,
  holdMaxMs: 20_000,
  healPollMs: 500,
  totalBudgetMs: 25_000,
}

export type GuardBrokerPort = {
  mirrorTodos(input: {
    harness: string
    sessionId: string
    extraction: unknown
  }): Promise<unknown>
  guardSeen(input: {
    harness: string
    sessionId: string
    harnessVersion: string | null
    hookDigest: string | null
  }): Promise<unknown>
  attach(input: {
    harness: string
    sessionId: string
    transcriptPath: string | null
    reporterPid: number | null
    harnessVersion: string | null
    executionId: string | null
    delegationToken: string | null
  }): Promise<{ attached: boolean; reason?: string; recipe: boolean }>
  check(input: {
    harness: string
    sessionId: string
    agentId: string | null
    tool: string | null
    toolUseId: string | null
    toolClass: string
  }): Promise<{
    admitted: boolean
    state: string
    reasonCode: string | null
  }>
  heal(input: {
    harness: string
    sessionId: string
    agentId: string | null
    tool: string | null
    toolUseId: string | null
    toolClass: string
  }): Promise<{
    admitted: boolean
    state: string
    reasonCode: string | null
  }>
}

export type GuardRunInput = {
  mode: 'pretooluse' | 'session-start' | 'mirror-todos'
  harnessId: string
  stdin: string
  broker: GuardBrokerPort
  sleep?: (ms: number) => Promise<void>
  policy?: Partial<GuardPolicy>
  /**
   * Worker identity offered for self-attach on session-start. Session-start
   * never blocks, so a missing or rejected attach only leaves the session
   * canary-proven but unbound until the first guarded tool call.
   */
  attach?: {
    transcriptPath: string | null
    reporterPid: number | null
    harnessVersion: string | null
    executionId: string | null
    delegationToken: string | null
  }
}

/**
 * Harvest a session-start attach candidate from the launcher-injected
 * environment plus the hook payload's transcript path. Only the execution
 * id and delegation token travel with the worker; every lineage fact is
 * server-derived. The guard is a direct harness child, so its own pid
 * anchors the ancestry walk (and the pending-claim lookup under cleared
 * env, where the ids are absent).
 */
export function buildAttachCandidate(
  stdin: string,
  env: NodeJS.ProcessEnv,
  reporterPid: number
): NonNullable<GuardRunInput['attach']> {
  let transcriptPath = env['PROJECTS_TRANSCRIPT_PATH']?.trim() || null
  let harnessVersion: string | null =
    env['PROJECTS_HARNESS_VERSION']?.trim() || null
  try {
    const payload = JSON.parse(stdin) as Record<string, unknown>
    if (!transcriptPath) {
      const fromHook = payload['transcript_path'] ?? payload['transcriptPath']
      transcriptPath =
        typeof fromHook === 'string' && fromHook.trim() ? fromHook.trim() : null
    }
    const version = payload['harness_version'] ?? payload['harnessVersion']
    if (typeof version === 'string' && version.trim())
      harnessVersion = version.trim()
  } catch {
    // Payload probes are best effort; attach proceeds without them.
  }
  return {
    transcriptPath,
    reporterPid,
    harnessVersion,
    executionId: env['PROJECTS_EXECUTION_ID']?.trim() || null,
    delegationToken: env['PROJECTS_DELEGATION_TOKEN']?.trim() || null,
  }
}

const MAX_REASON_CHARS = 600

function allow(): GuardOutput {
  // Never a grant: empty output lets the harness permission flow decide.
  return { exitCode: 0, stdout: '', stderr: '' }
}

function deny(reason: string): GuardOutput {
  // Exit 2 + stderr blocks on all three Phase 1 harnesses and overrides
  // any JSON, so the deny path has no output-shape failure mode.
  const trimmed =
    reason.length > MAX_REASON_CHARS
      ? `${reason.slice(0, MAX_REASON_CHARS - 1)}…`
      : reason
  return { exitCode: 2, stdout: '', stderr: trimmed }
}

function denyReason(state: string, reasonCode: string | null): string {
  const cause = reasonCode ? `${state} (${reasonCode})` : state
  return (
    `876 Projects: Live admission for this session is ${cause}. ` +
    'Repository changes are paused by policy and the runtime is repairing; ' +
    'retry shortly. Allowed now: reads and 876 repair tools.'
  )
}

/**
 * Universal guard flow (Appendix B). Fail-closed without exception: every
 * internal failure — malformed input, unknown harness, broker error,
 * timeout — becomes a valid deny on a mutating call. Exact status/repair
 * operations stay available when the broker itself is unreachable.
 */
export async function runGuard(input: GuardRunInput): Promise<GuardOutput> {
  const policy = { ...DEFAULT_GUARD_POLICY, ...input.policy }
  const sleep = input.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  const flow = (async (): Promise<GuardOutput> => {
    let payload: unknown
    try {
      payload = JSON.parse(input.stdin)
    } catch {
      return input.mode === 'pretooluse'
        ? deny(
            '876 Projects guard received malformed hook input; changes are paused.'
          )
        : allow()
    }
    const adapter = adapterFor(input.harnessId)
    if (!adapter)
      return input.mode === 'pretooluse'
        ? deny(
            '876 Projects guard does not support this harness; changes are paused.'
          )
        : allow()
    const call = adapter.parse(payload)
    if (!call)
      return input.mode === 'pretooluse'
        ? deny(
            '876 Projects guard could not read the tool call; changes are paused.'
          )
        : allow()
    if (
      input.mode === 'pretooluse' &&
      call.event === 'PreToolUse' &&
      classifyTool(adapter.id, call.toolName) === 'control-plane'
    )
      return allow()
    if (input.mode === 'mirror-todos') {
      // Soft obligation: the mirror never blocks a tool call. Parse gaps
      // and broker outages surface as stale tasks, never as denies.
      try {
        const raw =
          typeof payload === 'object' && payload !== null
            ? (payload as Record<string, unknown>)
            : {}
        const extraction = extractTodos(
          adapter.id,
          call.event,
          call.toolName,
          call.toolInput,
          raw
        )
        if (extraction) {
          await input.broker.mirrorTodos({
            harness: adapter.id,
            sessionId: call.sessionId,
            extraction,
          })
        }
      } catch {
        // Mirror gap; presence admission is unaffected.
      }
      return allow()
    }
    // Canary hello on every guarded boundary, even for reads.
    try {
      await input.broker.guardSeen({
        harness: adapter.id,
        sessionId: call.sessionId,
        harnessVersion:
          input.attach?.harnessVersion ??
          buildAttachCandidate(input.stdin, process.env, process.pid)
            .harnessVersion,
        hookDigest: null,
      })
    } catch {
      // Session-start never blocks (enforcement lands on the first tool
      // call); a mutating pre-tool check denies when the broker is down.
      if (input.mode === 'session-start') return allow()
      if (call.event !== 'PreToolUse') return allow()
      return deny(
        '876 Projects broker is unreachable; changes are paused while the runtime recovers.'
      )
    }
    if (input.mode === 'session-start') {
      // Worker self-attach: best effort, never blocks. A rejected attach
      // leaves the session canary-proven but unbound; the first mutating
      // tool call then holds for admission as usual.
      if (input.attach) {
        try {
          await input.broker.attach({
            harness: adapter.id,
            sessionId: call.sessionId,
            transcriptPath: input.attach.transcriptPath,
            reporterPid: input.attach.reporterPid,
            harnessVersion: input.attach.harnessVersion,
            executionId: input.attach.executionId,
            delegationToken: input.attach.delegationToken,
          })
        } catch {
          // Attach gap; enforcement lands on the first tool call.
        }
      }
      return allow()
    }
    if (call.event !== 'PreToolUse') return allow()
    const toolClass = classifyTool(adapter.id, call.toolName)
    const checkInput = {
      harness: adapter.id,
      sessionId: call.sessionId,
      agentId: call.agentId,
      tool: call.toolName,
      toolUseId: call.toolUseId,
      toolClass,
    }
    let verdict: { admitted: boolean; state: string; reasonCode: string | null }
    try {
      verdict = await input.broker.check(checkInput)
    } catch {
      return deny(
        '876 Projects admission check failed; changes are paused while the runtime recovers.'
      )
    }
    if (toolClass === 'control-plane' || toolClass === 'read-only')
      return allow()
    if (verdict.admitted) return allow()
    // Hold-and-heal: the runtime repairs outside the model while the call
    // waits, then the call proceeds only if admission verifies.
    const deadline = Date.now() + policy.holdMaxMs
    for (;;) {
      try {
        verdict = await input.broker.heal(checkInput)
      } catch {
        return deny(
          '876 Projects repair check failed; changes are paused while the runtime recovers.'
        )
      }
      if (verdict.admitted) return allow()
      if (Date.now() >= deadline) break
      await sleep(
        Math.min(policy.healPollMs, Math.max(0, deadline - Date.now()))
      )
    }
    return deny(denyReason(verdict.state, verdict.reasonCode))
  })()

  // Own deadline below the harness hook timeout. Unref'd so a fast guard
  // never waits out the budget before exiting.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      flow,
      new Promise<GuardOutput>((resolve) => {
        timer = setTimeout(() => {
          if (input.mode === 'pretooluse')
            resolve(deny('876 Projects guard timed out; changes are paused.'))
          else resolve(allow())
        }, policy.totalBudgetMs)
        timer.unref?.()
      }),
    ])
  } catch {
    if (input.mode === 'pretooluse')
      return deny('876 Projects guard failed; changes are paused.')
    return allow()
  } finally {
    if (timer) clearTimeout(timer)
  }
}

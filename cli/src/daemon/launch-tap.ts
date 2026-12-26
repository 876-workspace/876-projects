import { prepareObserverRegistration } from '../projects.js'
import type { LaunchTapParams } from '@876/projects/agent-daemon'
import {
  formatNativeRef,
  harnessRefKey,
  parseNativeRef,
} from '@876/projects/agent-lineage'
import { handleHookEvent } from '../integration/hook-run.js'
import type { HookEvent, HookHarness } from '../integration/hook-normalize.js'
import { runtimeEventsKey, type Outbox } from './outbox.js'
import { createAgyStreamParser } from './taps/agy-stream.js'
import { createClaudeStreamParser } from './taps/claude-stream.js'
import { createCodexStreamParser } from './taps/codex-stream.js'
import type { ObserverTokens } from './taps/observer-tokens.js'
import { createObserverRetryState } from './taps/observer-retry.js'
import { TapRunner, type TapSink } from './taps/runner.js'
import type {
  OutputUsage,
  StreamParser,
  StreamParserOptions,
} from './taps/types.js'
import type { EndClass } from '@876/projects/runtime/tap'

type StreamParserSpec = {
  hookHarness: HookHarness
  createParser: (options: StreamParserOptions) => StreamParser
}

const STREAM_PARSERS: Record<string, StreamParserSpec> = {
  agy: {
    hookHarness: 'agy',
    createParser: createAgyStreamParser,
  },
  antigravity: {
    hookHarness: 'agy',
    createParser: createAgyStreamParser,
  },
  claude: {
    hookHarness: 'claude-code',
    createParser: createClaudeStreamParser,
  },
  'claude-code': {
    hookHarness: 'claude-code',
    createParser: createClaudeStreamParser,
  },
  codex: {
    hookHarness: 'codex',
    createParser: createCodexStreamParser,
  },
}

export type LaunchTapSinkHooks = {
  markObserverRefused: (reason: string | null) => Promise<void>
  markObserverRegistered: (observerId: string) => Promise<void>
  onActivity?: (atMs: number) => void
  /** The tool's own token total of the run so far. */
  onHarnessTotal?: (tokens: number) => void
  /** Usage that the tool printed and keeps nowhere else. */
  onUsage?: (usage: OutputUsage) => void
  /** The session that the tool named on its output. */
  onNativeRef?: (nativeRef: string) => Promise<void>
  onModelTurnSucceeded?: (observedAt: number) => Promise<void>
  onQuotaExhausted?: (info: { at: number; resetsAt?: number }) => Promise<void>
}

export type LaunchTap = {
  feed: (line: string) => Promise<void>
  feedText: (chunk: string) => Promise<void>
  flushText: () => Promise<void>
  close: (end: { endClass: EndClass; at: number }) => Promise<void>
  /** The observer stopped: register a new one for the next events. */
  forgetObserver: () => void
  nativeSessionId: string | null
}

export type LaunchTapContext = {
  executionId: string
  entryId: string
  cwd: string
  env?: Record<string, string>
  tap: LaunchTapParams
  tapRuntime?: LaunchTapRuntime
  defaultRegisterObserver?: LaunchTapRuntime['registerObserver']
  defaultRevokeObserverCredential?: LaunchTapRuntime['revokeObserverCredential']
  observerTokens?: ObserverTokens
  handleHook?: (harness: HookHarness, event: HookEvent) => Promise<void>
  homeDir: string
  file: string
  outbox: Pick<Outbox, 'enqueue'>
  now: () => number
  pollMs?: number
  sink: LaunchTapSinkHooks
}

export function createLaunchTap(input: LaunchTapContext): LaunchTap | null {
  const spec = STREAM_PARSERS[input.tap.harness]
  if (!spec) return null
  const parser = spec.createParser({
    cwd: input.cwd,
    ...(input.tap.nativeSessionId
      ? { nativeSessionId: input.tap.nativeSessionId }
      : {}),
    now: input.now,
  })
  const tapEnv: Record<string, string | undefined> = {
    ...(input.env ?? {}),
    PWD: input.cwd,
  }
  const registerObserver =
    input.tapRuntime?.registerObserver ?? input.defaultRegisterObserver
  const handleHook =
    input.handleHook ??
    ((harness, event) =>
      handleHookEvent(harness, event, {
        homeDir: input.homeDir,
        env: tapEnv,
      }))
  const sink: TapSink = {
    ensureObserver: async (nativeSessionId) => {
      if (!registerObserver) return null
      const prepared = prepareObserverRegistration({
        executionId: input.executionId,
        adapterInstanceId: input.executionId,
        externalSessionId: nativeSessionId,
        harnessKey: input.tap.harness,
        ...(input.tap.harnessVersion !== undefined
          ? { harnessVersion: input.tap.harnessVersion }
          : {}),
        ...(input.tap.projectId ? { projectId: input.tap.projectId } : {}),
      })
      if (prepared.error !== null) {
        await input.sink.markObserverRefused(prepared.error)
        return null
      }
      let registered: { id: string } | { refused: string } | null
      try {
        registered = await registerObserver(prepared.data)
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        await input.sink.markObserverRefused(reason)
        return null
      }
      if (registered && 'id' in registered) {
        await input.sink.markObserverRegistered(registered.id)
        return { observerId: registered.id }
      }
      await input.sink.markObserverRefused(
        registered && 'refused' in registered ? registered.refused : null
      )
      return null
    },
    enqueue: async (observerId, events) => {
      await input.outbox.enqueue(
        runtimeEventsKey(observerId, events),
        input.executionId,
        {
          kind: 'runtime-events',
          body: {
            observerId,
            events: events.map((event) => ({ ...event, credentialId: '' })),
          },
        }
      )
    },
    handleHook,
    ...(input.sink.onActivity
      ? { onActivity: input.sink.onActivity }
      : {}),
    ...(input.sink.onHarnessTotal
      ? { onHarnessTotal: input.sink.onHarnessTotal }
      : {}),
    ...(input.sink.onUsage ? { onUsage: input.sink.onUsage } : {}),
    ...(input.sink.onNativeRef
      ? {
          onNativeSession: async (nativeSessionId: string) => {
            const key = harnessRefKey(input.tap.harness)
            const nativeRef = key
              ? formatNativeRef({ harness: key, nativeSessionId })
              : ''
            if (parseNativeRef(nativeRef))
              await input.sink.onNativeRef!(nativeRef)
          },
        }
      : {}),
    ...(input.sink.onQuotaExhausted
      ? { onQuotaExhausted: input.sink.onQuotaExhausted }
      : {}),
    ...(input.sink.onModelTurnSucceeded
      ? { onModelTurnSucceeded: input.sink.onModelTurnSucceeded }
      : {}),
  }
  const runner = new TapRunner({
    executionId: input.executionId,
    harness: spec.hookHarness,
    harnessVersion: input.tap.harnessVersion,
    organizationId: input.tap.organizationId,
    projectId: input.tap.projectId,
    file: input.file,
    cwd: input.cwd,
    level: input.tap.level,
    provenance: 'stream',
    parser,
    sink,
    ...(input.tap.nativeSessionId
      ? { nativeSessionId: input.tap.nativeSessionId }
      : {}),
    homeDir: input.homeDir,
    now: input.now,
    ...(input.pollMs !== undefined ? { pollMs: input.pollMs } : {}),
  })
  runner.start()
  let buffered = ''
  return {
    nativeSessionId: input.tap.nativeSessionId ?? null,
    feed: async (line) => {
      await runner.feed(line)
    },
    feedText: async (chunk) => {
      buffered += chunk
      for (;;) {
        const newline = buffered.search(/[\r\n]/)
        if (newline < 0) break
        let end = newline
        if (buffered[end] === '\r' && buffered[end + 1] === '\n') end += 1
        const line = buffered.slice(0, newline)
        buffered = buffered.slice(end + 1)
        await runner.feed(line)
      }
    },
    flushText: async () => {
      if (!buffered) return
      const line = buffered
      buffered = ''
      await runner.feed(line)
    },
    forgetObserver: () => runner.forgetObserver(),
    close: async (end) => {
      if (buffered) {
        await runner.feed(buffered)
        buffered = ''
      }
      await runner.stop(end)
    },
  }
}

export type LaunchTapRuntime = {
  registerObserver?: (
    input: Parameters<typeof prepareObserverRegistration>[0]
  ) => Promise<{ id: string } | { refused: string } | null>
  revokeObserverCredential?: (credentialId: string) => Promise<void>
  setObserver?: (observerId: string) => void
  forgetObserver?: () => void
  observerTokens?: ObserverTokens
  onObserverCleared?: () => void
  /** Profile env overrides for account-scoped cache keying (only non-secret config dirs are retained). */
  installEnv?: Record<string, string>
  /** Verified harness CLI version at launch, when known. */
  harnessVersion?: string | null
}

export type LaunchTapRegistration = {
  registerObserver(
    input: Parameters<typeof prepareObserverRegistration>[0]
  ): Promise<{ id: string } | { refused: string } | null>
  revokeObserverCredential(credentialId: string): Promise<void>
  setObserver(id: string): void
  forgetObserver(): void
  onObserverCleared?(): void
  getObserverId(): string | null
}

export function createLaunchTapRegistration(input: {
  launch: {
    registerObserver(
      value: Parameters<typeof prepareObserverRegistration>[0]
    ): Promise<{ data: { id: string } | null; error: string | null }>
    revokeObserverCredential(credentialId: string): Promise<unknown>
  }
  observerTokens?: ObserverTokens
  now: () => number
  log?: (message: string) => void
  executionId: string
  onObserverCleared: () => void
}): LaunchTapRegistration {
  const retry = createObserverRetryState(input.now)
  let observerId: string | null = null
  let attemptInFlight: Promise<{ id: string } | { refused: string } | null> | null = null

  return {
    getObserverId: () => observerId,
    setObserver: (id) => {
      observerId = id
    },
    forgetObserver: () => {
      if (observerId) input.observerTokens?.forget(observerId)
      observerId = null
    },
    onObserverCleared: input.onObserverCleared,
    async registerObserver(value) {
      if (observerId) return { id: observerId }
      if (!retry.canAttempt()) return null
      if (attemptInFlight) return attemptInFlight
      attemptInFlight = (async () => {
        try {
          const registered = await input.launch.registerObserver(value)
          if (registered.error || !registered.data) {
            const reason = registered.error ?? 'unknown error'
            const { shouldLog } = retry.recordFailure(reason)
            if (shouldLog)
              input.log?.(
                `warning: observer registration failed for ${input.executionId}: ${reason}`
              )
            return { refused: reason }
          }
          if (retry.recordSuccess().recovered)
            input.log?.(`observer registration recovered for ${input.executionId}`)
          observerId = registered.data.id
          return { id: observerId }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          const { shouldLog } = retry.recordFailure(reason)
          if (shouldLog)
            input.log?.(
              `warning: observer registration failed for ${input.executionId}: ${reason}`
            )
          return { refused: reason }
        } finally {
          attemptInFlight = null
        }
      })()
      return attemptInFlight
    },
    async revokeObserverCredential(credentialId) {
      if (observerId) {
        input.observerTokens?.forget(observerId)
        observerId = null
      }
      await input.launch.revokeObserverCredential(credentialId)
      input.onObserverCleared()
    },
  }
}

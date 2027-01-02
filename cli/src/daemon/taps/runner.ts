import {
  updateState,
  type SessionState,
} from '@876/projects/agent-session-state'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import {
  readTranscriptChunk,
  TRANSCRIPT_MAX_BYTES,
  type TranscriptChunkRead,
} from '@876/projects/runtime/file-tail'
import {
  filterForLevel,
  toRuntimeIngest,
  type EndClass,
  type TapEvent,
  type TapIngestContext,
  type TapLevel,
} from '@876/projects/runtime/tap'

import { hostEnvironmentFromProcess } from '../../env.js'
import {
  isAgentTool,
  isSessionStartTool,
  type HookEvent,
  type HookHarness,
} from '../../integration/hook-normalize.js'
import type { OutputUsage, ParsedTapEvent, StreamParser } from './types.js'

const DEFAULT_POLL_MS = 1_000
const FLUSH_BATCH_SIZE = 200
/** The first events also register the observer, so a new worker shows soon. */
const FIRST_FLUSH_MS = 30_000
/** After that a small batch waits longer; the API allows five silent minutes. */
const FLUSH_INTERVAL_MS = 60_000
const MAX_PENDING_EVENTS = 2_000
const VOLUME_WINDOW_MS = 24 * 60 * 60 * 1_000
const VOLUME_CAP_EVENTS = 5_000
const UNKNOWN_STREAK_LIMIT = 3

/**
 * A call of an ordinary tool only feeds the to-dos and the activity line. For
 * a harness that the mirror reads, those come from the tool's own record.
 */
function mirrored(harness: HookHarness, event: HookEvent): boolean {
  return (
    harness === 'claude-code' &&
    event.kind === 'tool' &&
    !isAgentTool(event.toolName) &&
    !isSessionStartTool(event.toolName, event.toolInput)
  )
}

export interface TapSink {
  /** Registers (or resumes) the observer once the native session id is known; null when the API is unreachable. */
  ensureObserver(
    nativeSessionId: string
  ): Promise<{ observerId: string } | null>
  enqueue(observerId: string, events: RuntimeEventIngest[]): Promise<void>
  /** Hook handler integration point. */
  handleHook(harness: HookHarness, event: HookEvent): Promise<void>
  /** Called once a parsed stream line gives evidence of a successful model turn. */
  onModelTurnSucceeded?(observedAt: number): Promise<void>
  /** Called when a parsed stream line gives evidence of live worker activity (tool/turn/model/session). */
  onActivity?(atMs: number): void
  /** Called when the harness reports its own token total. */
  onHarnessTotal?(tokens: number): void
  /** Called once, when the harness first names its own session. */
  onNativeSession?(nativeSessionId: string): Promise<void>
  /** Called with usage that the harness printed and keeps nowhere else. */
  onUsage?(usage: OutputUsage): void
  /** Called when a parsed stream line reports that the harness hit its quota limit. */
  onQuotaExhausted?(info: { at: number; resetsAt?: number }): Promise<void>
}

export interface TapRunnerOptions {
  executionId: string | null
  harness: HookHarness
  harnessVersion: string | null
  organizationId: string
  projectId: string | null
  file: string
  cwd: string
  level: TapLevel
  provenance: 'stream' | 'transcript'
  parser: StreamParser
  sink: TapSink
  nativeSessionId?: string
  homeDir?: string
  now?: () => number
  pollMs?: number
  /** Byte offset to begin tailing from (e.g. current size to skip existing history). */
  initialOffset?: number
}

interface ChunkLine {
  offset: number
  text: string
}

function toSeconds(value: number): number {
  return value >= 1e11 ? Math.floor(value / 1000) : Math.floor(value)
}

function toMs(value: number): number {
  return value >= 1e11 ? Math.floor(value) : Math.floor(value * 1000)
}

function splitChunkLines(bytes: Buffer, baseOffset: number): ChunkLine[] {
  const lines: ChunkLine[] = []
  let pos = 0
  while (pos < bytes.length) {
    const nl = bytes.indexOf(0x0a, pos)
    const end = nl === -1 ? bytes.length : nl
    const sliceEnd = end > pos && bytes[end - 1] === 0x0d ? end - 1 : end
    lines.push({
      offset: baseOffset + pos,
      text: bytes.subarray(pos, sliceEnd).toString('utf8'),
    })
    pos = nl === -1 ? bytes.length : nl + 1
  }
  return lines
}

export class TapRunner {
  private readonly options: TapRunnerOptions
  private readonly homeDir: string
  private readonly now: () => number
  private readonly pollMs: number

  private effectiveLevel: TapLevel
  private nativeSessionId: string | undefined
  private observerId: string | null = null
  private observerAttemptedInPass = false
  private markedTapped = false
  private offset: number
  private lastTerminal: string | null = null
  private consecutiveUnknown = 0
  private unknownWarned = false
  private volumeCapWarned = false
  private windowTimestamps: number[] = []
  private windowHead = 0

  private pending: TapEvent[] = []
  private pollTimer: ReturnType<typeof setInterval> | undefined
  private flushTimer: ReturnType<typeof setTimeout> | undefined
  private pollQueued = false
  private stopped = false
  private stopPromise: Promise<{ terminal: string | null }> | null = null
  private workChain: Promise<void> = Promise.resolve()

  constructor(options: TapRunnerOptions) {
    this.options = options
    this.homeDir = options.homeDir ?? hostEnvironmentFromProcess().homeDir
    this.now = options.now ?? (() => Date.now())
    this.pollMs = options.pollMs ?? DEFAULT_POLL_MS
    this.effectiveLevel = options.level
    this.nativeSessionId = options.nativeSessionId?.trim() || undefined
    this.offset = Math.max(0, options.initialOffset ?? 0)
  }

  start(): void {
    if (this.stopped || this.pollTimer) return
    this.pollTimer = setInterval(() => {
      if (this.stopped || this.pollQueued) return
      this.pollQueued = true
      void this.enqueueWork(async () => {
        this.pollQueued = false
        if (this.stopped) return
        await this.pollStep()
      })
    }, this.pollMs)
  }

  /** Feeds one already-delimited line from a live Rex output stream. */
  feed(line: string): Promise<void> {
    return this.enqueueWork(async () => {
      if (this.stopped || line.trim().length === 0) return
      this.observerAttemptedInPass = false
      await this.processLine(line, this.offset)
      this.offset += Buffer.byteLength(line, 'utf8') + 1
      if (this.pending.length >= FLUSH_BATCH_SIZE) await this.flush(false)
    })
  }

  /** Reads to the end of the file, emits session.ended with the class, flushes. Returns the last terminal line seen. */
  /** Registers a new observer before the next batch: the old one stopped. */
  forgetObserver(): void {
    this.observerId = null
    this.observerAttemptedInPass = false
    if (this.pending.length > 0 && !this.stopped) this.scheduleFlushTimer()
  }

  stop(end: {
    endClass: EndClass
    at: number
  }): Promise<{ terminal: string | null }> {
    if (this.stopPromise) return this.stopPromise
    this.stopped = true
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = undefined
    }
    this.clearFlushTimer()
    this.stopPromise = this.enqueueWork(async () => {
      this.observerAttemptedInPass = false
      await this.readAndProcess(true)
      if (this.effectiveLevel !== 'off') {
        const ended: TapEvent = {
          kind: 'session.ended',
          at: toSeconds(end.at),
          nativeSessionId: this.nativeSessionId ?? '',
          provenance: this.options.provenance,
          sourceKey: 'session:ended',
          attrs: { endClass: end.endClass },
        }
        const filtered = filterForLevel(ended, this.effectiveLevel)
        if (filtered) this.enqueuePending(filtered)
        this.observerAttemptedInPass = false
        await this.flush(true)
      }
    }).then(() => ({ terminal: this.lastTerminal }))
    return this.stopPromise
  }

  private enqueueWork(task: () => Promise<void>): Promise<void> {
    const next = this.workChain.then(
      () => task().catch(() => undefined),
      () => task().catch(() => undefined)
    )
    this.workChain = next
    return next
  }

  private scheduleFlushTimer(): void {
    if (this.stopped || this.flushTimer || this.pending.length === 0) return
    this.flushTimer = setTimeout(
      () => {
        this.flushTimer = undefined
        if (this.stopped) return
        void this.enqueueWork(async () => {
          if (this.stopped) return
          this.observerAttemptedInPass = false
          await this.flush(true)
        })
      },
      this.observerId ? FLUSH_INTERVAL_MS : FIRST_FLUSH_MS
    )
  }

  private clearFlushTimer(): void {
    if (!this.flushTimer) return
    clearTimeout(this.flushTimer)
    this.flushTimer = undefined
  }

  private async pollStep(): Promise<void> {
    this.observerAttemptedInPass = false
    await this.readAndProcess(false)
    if (this.pending.length >= FLUSH_BATCH_SIZE) {
      await this.flush(false)
    }
  }

  private async readAndProcess(flushFinalLine: boolean): Promise<void> {
    while (true) {
      let chunk: TranscriptChunkRead
      try {
        chunk = await readTranscriptChunk(
          this.options.file,
          this.offset,
          TRANSCRIPT_MAX_BYTES,
          flushFinalLine
        )
      } catch {
        return
      }
      if (chunk.byteSize === 0) {
        this.offset = chunk.nextOffset
        return
      }
      const chunkStartOffset = chunk.nextOffset - chunk.byteSize
      const lines = splitChunkLines(chunk.bytes, chunkStartOffset)
      this.offset = chunk.nextOffset
      for (const entry of lines) {
        if (entry.text.trim().length === 0) continue
        await this.processLine(entry.text, entry.offset)
      }
      if (!flushFinalLine && chunk.byteSize < TRANSCRIPT_MAX_BYTES) return
    }
  }

  private async processLine(
    line: string,
    lineStartOffset: number
  ): Promise<void> {
    let parsed
    try {
      parsed = this.options.parser.push(line)
    } catch {
      return
    }
    const parsedSessionId = parsed.nativeSessionId?.trim()
    if (parsedSessionId && parsedSessionId !== this.nativeSessionId) {
      this.nativeSessionId = parsedSessionId
      await this.options.sink.onNativeSession?.(parsedSessionId)
    }
    if (!this.markedTapped && this.nativeSessionId) {
      await this.markSessionTapped(this.nativeSessionId)
    }
    if (parsed.terminal !== undefined) {
      this.lastTerminal = parsed.terminal
    }
    if (parsed.harnessTotalTokens !== undefined)
      this.options.sink.onHarnessTotal?.(parsed.harnessTotalTokens)
    if (parsed.usage) this.options.sink.onUsage?.(parsed.usage)
    if (parsed.unknown) {
      this.consecutiveUnknown += 1
      if (
        this.consecutiveUnknown >= UNKNOWN_STREAK_LIMIT &&
        !this.unknownWarned &&
        this.effectiveLevel !== 'off'
      ) {
        this.unknownWarned = true
        this.enqueueWarning('unknown-format')
        if (this.pending.length >= FLUSH_BATCH_SIZE) {
          await this.flush(false)
        }
      }
    } else {
      this.consecutiveUnknown = 0
    }

    for (const hook of parsed.hooks) {
      if (mirrored(this.options.harness, hook)) continue
      try {
        await this.options.sink.handleHook(this.options.harness, hook)
      } catch {
        // Hook delivery failures must never interrupt tap parsing.
      }
    }

    if (this.options.sink.onActivity) {
      const active = parsed.taps.some(
        (tap) =>
          tap.kind !== 'quota.exhausted' &&
          tap.kind !== 'observer.warning' &&
          tap.kind !== 'session.ended' &&
          tap.kind !== 'turn.failed'
      )
      if (active) {
        try {
          this.options.sink.onActivity(toMs(this.now()))
        } catch {
          // Activity tracking must never interrupt tap parsing.
        }
      }
    }

    if (this.options.sink.onQuotaExhausted) {
      const quotaEvent = parsed.taps.find(
        (tap) => tap.kind === 'quota.exhausted'
      )
      if (quotaEvent) {
        const resetsAt =
          typeof quotaEvent.attrs.resetsAt === 'number' &&
          Number.isFinite(quotaEvent.attrs.resetsAt)
            ? toSeconds(quotaEvent.attrs.resetsAt)
            : undefined
        try {
          await this.options.sink.onQuotaExhausted({
            at: toSeconds(quotaEvent.at),
            ...(resetsAt !== undefined ? { resetsAt } : {}),
          })
        } catch {
          // Quota observation failures must never interrupt tap parsing.
        }
      }
    }

    if (this.options.sink.onModelTurnSucceeded) {
      const success = parsed.taps.find((tap) => {
        if (tap.kind === 'turn.completed') return true
        if (tap.kind !== 'model.completed') return false
        if (tap.attrs.model === '<synthetic>') return false
        const tokensIn =
          typeof tap.attrs.tokensIn === 'number' ? tap.attrs.tokensIn : 0
        const tokensOut =
          typeof tap.attrs.tokensOut === 'number' ? tap.attrs.tokensOut : 0
        const tokensCached =
          typeof tap.attrs.tokensCached === 'number'
            ? tap.attrs.tokensCached
            : 0
        return tokensIn > 0 || tokensOut > 0 || tokensCached > 0
      })
      if (success) {
        try {
          await this.options.sink.onModelTurnSucceeded(toSeconds(success.at))
        } catch {
          // Observation failures must never interrupt tap parsing.
        }
      }
    }

    if (this.effectiveLevel === 'off') return
    for (let index = 0; index < parsed.taps.length; index++) {
      await this.acceptTap(parsed.taps[index]!, `${lineStartOffset}:${index}`)
    }
  }

  private async markSessionTapped(nativeId: string): Promise<void> {
    this.markedTapped = true
    const at = toMs(this.now())
    try {
      const fallback: SessionState = {
        harness: this.options.harness,
        ...(this.options.executionId
          ? { sessionId: this.options.executionId }
          : {}),
      }
      await updateState(this.homeDir, nativeId, fallback, (latest) => {
        latest.tapped = { by: this.options.provenance, at }
        if (!latest.sessionId && this.options.executionId) {
          latest.sessionId = this.options.executionId
        }
      })
    } catch {
      // Session state lock errors never break stream tailing.
    }
  }

  private async acceptTap(
    parsedTap: ParsedTapEvent,
    sourceKey: string
  ): Promise<void> {
    const event: TapEvent = {
      ...parsedTap,
      nativeSessionId: this.nativeSessionId ?? '',
      provenance: this.options.provenance,
      sourceKey,
    }
    let filtered = filterForLevel(event, this.effectiveLevel)
    if (!filtered) return

    if (!this.volumeCapWarned) {
      const nowMs = toMs(this.now())
      this.pruneWindow(nowMs)
      if (this.windowCount() >= VOLUME_CAP_EVENTS) {
        this.volumeCapWarned = true
        this.effectiveLevel = 'lifecycle'
        this.enqueueWarning('volume-cap')
        if (this.pending.length >= FLUSH_BATCH_SIZE) {
          await this.flush(false)
        }
        filtered = filterForLevel(event, this.effectiveLevel)
        if (!filtered) return
      } else {
        this.windowTimestamps.push(nowMs)
      }
    }

    this.enqueuePending(filtered)
    if (this.pending.length >= FLUSH_BATCH_SIZE) {
      await this.flush(false)
    }
  }

  private enqueueWarning(stopReason: 'volume-cap' | 'unknown-format'): void {
    const warning: TapEvent = {
      kind: 'observer.warning',
      at: toSeconds(this.now()),
      nativeSessionId: this.nativeSessionId ?? '',
      provenance: this.options.provenance,
      sourceKey: `warning:${stopReason}`,
      attrs: { stopReason },
    }
    const filtered = filterForLevel(warning, this.effectiveLevel)
    if (filtered) this.enqueuePending(filtered)
  }

  private enqueuePending(event: TapEvent): void {
    const wasEmpty = this.pending.length === 0
    this.pending.push(event)
    if (this.pending.length > MAX_PENDING_EVENTS) {
      this.pending.splice(0, this.pending.length - MAX_PENDING_EVENTS)
    }
    if (wasEmpty) this.scheduleFlushTimer()
  }

  private pruneWindow(nowMs: number): void {
    const cutoff = nowMs - VOLUME_WINDOW_MS
    while (
      this.windowHead < this.windowTimestamps.length &&
      this.windowTimestamps[this.windowHead]! <= cutoff
    ) {
      this.windowHead += 1
    }
    if (this.windowHead > 1_024) {
      this.windowTimestamps = this.windowTimestamps.slice(this.windowHead)
      this.windowHead = 0
    }
  }

  private windowCount(): number {
    return this.windowTimestamps.length - this.windowHead
  }

  private async flush(flushAll: boolean): Promise<void> {
    if (this.pending.length === 0) {
      this.clearFlushTimer()
      return
    }
    if (!this.nativeSessionId) return
    if (!this.observerId) {
      if (this.observerAttemptedInPass) {
        if (!this.stopped) this.scheduleFlushTimer()
        return
      }
      this.observerAttemptedInPass = true
      let registered: { observerId: string } | null = null
      try {
        registered = await this.options.sink.ensureObserver(
          this.nativeSessionId
        )
      } catch {
        registered = null
      }
      if (!registered) {
        if (!this.stopped) this.scheduleFlushTimer()
        return
      }
      this.observerId = registered.observerId
    }

    const ctx: TapIngestContext = {
      organizationId: this.options.organizationId,
      credentialId: '',
      projectId: this.options.projectId,
      harnessKey: this.options.harness,
      harnessVersion: this.options.harnessVersion,
    }

    while (
      flushAll
        ? this.pending.length > 0
        : this.pending.length >= FLUSH_BATCH_SIZE
    ) {
      const rawBatch = this.pending.splice(0, FLUSH_BATCH_SIZE)
      const ingestBatch = rawBatch.map((item) =>
        toRuntimeIngest(
          { ...item, nativeSessionId: this.nativeSessionId! },
          ctx
        )
      )
      try {
        await this.options.sink.enqueue(this.observerId, ingestBatch)
      } catch {
        this.pending.unshift(...rawBatch)
        if (this.pending.length > MAX_PENDING_EVENTS) {
          this.pending.splice(0, this.pending.length - MAX_PENDING_EVENTS)
        }
        if (!this.stopped) this.scheduleFlushTimer()
        return
      }
    }

    if (this.pending.length === 0) {
      this.clearFlushTimer()
    } else if (!this.stopped) {
      this.clearFlushTimer()
      this.scheduleFlushTimer()
    }
  }
}

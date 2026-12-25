import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'

export const OUTBOX_MAX_AGE_MS = 24 * 3_600_000
export const OFFLINE_REX_MAX_AGE_MS = 7 * OUTBOX_MAX_AGE_MS
const BACKOFF_START_MS = 1000
const BACKOFF_MAX_MS = 60_000

export type OutboxOp =
  | { kind: 'bind'; body: object }
  | { kind: 'runtime-update'; body: object }
  | { kind: 'report'; body: object }
  | { kind: 'end-session'; body: object }
  | { kind: 'changes'; body: object }
  | { kind: 'usage'; body: object }
  | { kind: 'limits'; body: object }
  | {
      kind: 'runtime-events'
      body: { observerId: string; events: RuntimeEventIngest[] }
    }

/** Builds the idempotency key for a runtime-events batch. */
export function runtimeEventsKey(
  observerId: string,
  events: readonly Pick<RuntimeEventIngest, 'sourceEventId'>[]
): string {
  return `re:${observerId}:${events[0]?.sourceEventId ?? ''}`
}

function sanitizeRuntimeEventsBody(body: {
  observerId: string
  events: RuntimeEventIngest[]
}) {
  return {
    observerId: body.observerId,
    events: body.events.map((event) => ({ ...event, credentialId: '' })),
  }
}

function sanitizeOp(op: OutboxOp): OutboxOp {
  if (op.kind !== 'runtime-events') return op
  return {
    kind: 'runtime-events',
    body: sanitizeRuntimeEventsBody(op.body),
  }
}

function sanitizeQueuedOp(op: QueuedOp): QueuedOp {
  if (op.kind !== 'runtime-events') return op
  return {
    ...op,
    body: sanitizeRuntimeEventsBody(op.body),
  }
}

export type QueuedOp = OutboxOp & {
  /** Idempotency key: a pending op with the same key is replaced or kept. */
  key: string
  executionId: string
  createdAt: number
  attempts: number
  nextAttemptAt: number
}
export type Delivery =
  | { ok: true; reportId?: string }
  | {
      ok: false
      retry: boolean
      message: string
      /** The runtime observer stopped: its queued events can never land. */
      observerGone?: true
    }

/**
 * Durable queue of API mutations. Operations for one execution go out in
 * order; failed ones retry with exponential backoff. Rex records are retained
 * until delivery or rejection, except unresolved offline records expire after
 * 7 days; other records expire after 24 h.
 */
export class Outbox {
  private ops: QueuedOp[] = []
  private flushing: Promise<void> | null = null
  private nextFlush: Promise<void> | null = null
  private persisting: Promise<void> = Promise.resolve()
  private tmpSeq = 0

  constructor(
    private readonly file: string,
    private readonly deliver: (op: QueuedOp) => Promise<Delivery>,
    private readonly hooks: {
      now: () => number
      warn: (message: string) => void
      onError: (message: string | null) => void
      onDelivered: (op: QueuedOp, result: { reportId?: string }) => void
      /** Its events were dropped; a new observer is due while the process lives. */
      onObserverGone?: (executionId: string, observerId: string) => void
    }
  ) {}

  get depth() {
    return this.ops.length
  }

  async load() {
    try {
      this.ops = (await readFile(this.file, 'utf8'))
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => sanitizeQueuedOp(JSON.parse(line) as QueuedOp))
    } catch {
      this.ops = []
    }
  }

  private persist(): Promise<void> {
    const next = this.persisting.then(async () => {
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
      const tmp = `${this.file}.${process.pid}.${++this.tmpSeq}.tmp`
      await writeFile(
        tmp,
        this.ops.map((op) => JSON.stringify(op)).join('\n') +
          (this.ops.length ? '\n' : ''),
        { mode: 0o600 }
      )
      await rename(tmp, this.file)
    })
    // Swallow failure on the tail so one error never poisons subsequent persists.
    this.persisting = next.catch(() => undefined)
    return next
  }

  /**
   * Queues an operation. `replace` swaps a pending op with the same key (the
   * latest heartbeat wins); otherwise a pending duplicate is kept.
   */
  async enqueue(
    key: string,
    executionId: string,
    op: OutboxOp,
    replace = false
  ) {
    const now = this.hooks.now()
    const index = this.ops.findIndex((queued) => queued.key === key)
    const queued: QueuedOp = {
      ...sanitizeOp(op),
      key,
      executionId,
      createdAt: now,
      attempts: 0,
      nextAttemptAt: now,
    }
    if (index >= 0) {
      if (!replace) return
      this.ops[index] = queued
    } else this.ops.push(queued)
    await this.persist()
  }

  /** Delivers every due operation once; resolves after any op queued before this call has been visited. */
  flush(): Promise<void> {
    if (!this.flushing) {
      const run = this.pass().finally(() => {
        if (this.flushing === run) this.flushing = null
      })
      this.flushing = run
      return run
    }
    this.nextFlush ??= this.flushing
      .catch(() => undefined)
      .then(() => {
        this.nextFlush = null
        return this.flush()
      })
    return this.nextFlush
  }

  private async pass() {
    const now = this.hooks.now()
    const blocked = new Set<string>()
    let changed = false
    for (const op of [...this.ops]) {
      if (!this.ops.includes(op)) continue
      if (
        op.key.startsWith('rex:') &&
        op.executionId.startsWith('offline-') &&
        now - op.createdAt > OFFLINE_REX_MAX_AGE_MS
      ) {
        this.hooks.warn(`dropping outbox entry ${op.key} older than 7 days`)
        this.ops = this.ops.filter((queued) => queued !== op)
        changed = true
        continue
      }
      if (now - op.createdAt > OUTBOX_MAX_AGE_MS && !op.key.startsWith('rex:')) {
        this.hooks.warn(`dropping outbox entry ${op.key} older than 24 h`)
        this.ops = this.ops.filter((queued) => queued !== op)
        changed = true
        continue
      }
      if (blocked.has(op.executionId)) continue
      if (op.nextAttemptAt > now) {
        blocked.add(op.executionId)
        continue
      }
      const result = await this.deliver(op)
      if (result.ok) {
        this.hooks.onError(null)
        this.hooks.onDelivered(op, result)
        this.ops = this.ops.filter((queued) => queued !== op)
      } else if (result.observerGone && op.kind === 'runtime-events') {
        const { observerId } = op.body
        const gone = this.ops.filter(
          (queued) =>
            queued.kind === 'runtime-events' &&
            queued.body.observerId === observerId
        )
        this.hooks.warn(
          `dropping ${gone.length} runtime event ${gone.length === 1 ? 'batch' : 'batches'} of stopped observer ${observerId}: ${result.message}`
        )
        this.ops = this.ops.filter((queued) => !gone.includes(queued))
        this.hooks.onObserverGone?.(op.executionId, observerId)
      } else if (!result.retry) {
        if (op.key.startsWith('rex:') && op.key.endsWith(':terminal') && /runtime-status-terminal/.test(result.message)) {
          await appendFile(this.file + '.rejected.jsonl', JSON.stringify({ ...op, rejected: result.message }) + '\n', { mode: 0o600 })
        }
        this.hooks.warn(`dropping outbox entry ${op.key}: ${result.message}`)
        this.hooks.onError(result.message)
        this.ops = this.ops.filter((queued) => queued !== op)
      } else {
        this.hooks.onError(result.message)
        op.attempts += 1
        op.nextAttemptAt =
          now +
          Math.min(BACKOFF_MAX_MS, BACKOFF_START_MS * 2 ** (op.attempts - 1))
        blocked.add(op.executionId)
      }
      changed = true
    }
    if (changed) await this.persist()
  }
}

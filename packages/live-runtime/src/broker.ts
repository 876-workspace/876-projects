import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  deriveAdmission,
  signAdmissionProof,
  verifyAdmissionProof,
  type AdmissionFacts,
  type AdmissionProof,
  type AdmissionReasonCode,
  type AdmissionState,
  type EnforcementLevel,
} from '@876/projects/admission'
import { evaluateBudgets, type BudgetVerdict } from './budgets'
import {
  toSyncStatus,
  type TodoExtraction,
  type TodoItem,
} from './todos/extract'
import {
  deleteObserverCredential,
  deleteBinding,
  loadBindings,
  loadObserverCredential,
  pruneObserverCredentials,
  saveBinding,
  saveObserverCredential,
  type StoredBinding,
} from './bindings'
import {
  consumePendingAttach,
  readPendingAttach,
  sweepPendingAttach,
} from './pending'
import { ObserverSupervisor, sweepStaleObservers } from './observer'
import {
  findUnguardedMutations,
  type GuardDecisionEvidence,
  type ToolEvidence,
} from './reconcile'
import {
  companionHarness,
  findHarnessProcess,
  findOnPath,
  observerRecipe,
  readProcessBirth,
} from './attach'
import { writeSessionRecord } from './registry'
import { hostname } from 'node:os'

export type BrokerBinding = {
  organizationId: string
  projectId: string
  runId: string
  executionId: string
  harnessSessionId: string
  /** Session harness key (codex, claude-code, muse-code, ...). */
  harnessKey: string
  nativeSessionId: string
  observerId: string
  observerIncarnation: string
  capabilityRevision: number
}

export type AdmissionProjection = {
  state: AdmissionState
  reasonCode: AdmissionReasonCode | null
  level: EnforcementLevel
  admissionSegmentId?: string | null
}

export type NativeTaskSyncSnapshot = {
  source: { harnessKey: string; sessionId: string; listId: string }
  authoritative: true
  tasks: Array<{
    externalTaskId: string
    title: string
    content?: string
    activeForm?: string
    status: 'pending' | 'in-progress' | 'completed' | 'canceled' | 'skipped'
    position: number
  }>
}

export type AttachFacts = {
  organizationId: string
  projectId: string
  runId: string
  executionId: string
  harnessSessionId: string
  harnessKey: string
  harnessVersion?: string | null
  hostIdentity?: string | null
  credentialExpiresAt?: number
  observerId: string
  observerIncarnation: string
  capabilityRevision: number
  credential: string
}

export type VerifyAttachInput = {
  executionId: string
  delegationToken: string
  nativeSessionId: string
  harnessKey: string
  harnessVersion?: string | null
  hostIdentity?: string | null
}

/** The server refused the attach (mismatch, conflict, bad token). */
export class AttachRejected extends Error {
  readonly reasonCode: string
  constructor(reasonCode: string) {
    super(`attach rejected: ${reasonCode}`)
    this.name = 'AttachRejected'
    this.reasonCode = reasonCode
  }
}

export type BrokerServerPort = {
  readAdmission(executionId: string): Promise<AdmissionProjection>
  verifyAttach(input: VerifyAttachInput): Promise<AttachFacts>
  syncNativeTasks?: (
    runId: string,
    snapshot: NativeTaskSyncSnapshot
  ) => Promise<{ ok: boolean; error?: string }>
}

export class ServerUnreachable extends Error {
  constructor() {
    super('projects server unreachable')
    this.name = 'ServerUnreachable'
  }
}

export type CheckVerdict = AdmissionProjection & {
  admitted: boolean
  proof: AdmissionProof | null
  /** Served from cache while the server is unreachable. */
  offline: boolean
}

export type GuardDecisionRecord = {
  at: number
  sessionId: string
  harness: string
  agentId: string | null
  tool: string | null
  toolUseId: string | null
  toolClass: string
  decision: 'allow' | 'deny' | 'hold'
  state: AdmissionState | null
  reasonCode: AdmissionReasonCode | null
  note?: string
}

function isTodoExtraction(value: unknown): value is TodoExtraction {
  if (typeof value !== 'object' || value === null) return false
  const extraction = value as { kind?: unknown }
  if (extraction.kind === 'full-list') {
    const items = (value as { items?: unknown }).items
    return (
      Array.isArray(items) &&
      items.every(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as { text?: unknown }).text === 'string' &&
          typeof (item as { status?: unknown }).status === 'string'
      )
    )
  }
  return (
    (extraction.kind === 'task-created' ||
      extraction.kind === 'task-completed' ||
      extraction.kind === 'task-updated') &&
    typeof (value as { taskId?: unknown }).taskId === 'string'
  )
}

export type BrokerPolicy = {
  proofTtlSec: number
  offlineGraceSec: number
}

export const DEFAULT_BROKER_POLICY: BrokerPolicy = {
  proofTtlSec: 30,
  offlineGraceSec: 120,
}

export type BrokerOptions = {
  dataDir: string
  server: BrokerServerPort | null
  proofKey?: string | Uint8Array
  now?: () => number
  /** Millisecond clock for latency telemetry (default Date.now). */
  millis?: () => number
  policy?: Partial<BrokerPolicy>
  processObserverCommand?: string[]
}

type GuardEvidence = {
  guardGeneration: string
  guardHelloSeen: boolean
  guardPreToolSeen: boolean
  guardBypassDetected: boolean
  hookState: 'ok' | 'untrusted' | 'disabled' | null
}

/**
 * Operational telemetry (§15.4): counters plus avg/max latencies,
 * exposed via status() so regressions surface before customers feel
 * them. In-memory per daemon generation; trending sinks arrive later.
 */
export type BrokerTelemetry = {
  checks: { total: number; admitted: number; denied: number }
  deniedByReason: Record<string, number>
  checkLatencyMs: { count: number; sum: number; max: number }
  heals: { total: number; released: number; stillDenied: number }
  healLatencyMs: { count: number; sum: number; max: number }
  proofs: { minted: number; offlineServed: number }
  attach: Record<string, number>
  attachLatencyMs: { count: number; sum: number; max: number }
  evidence: { submitted: number; revoked: number }
  observer: Record<string, number>
}

function emptyTelemetry(): BrokerTelemetry {
  return {
    checks: { total: 0, admitted: 0, denied: 0 },
    deniedByReason: {},
    checkLatencyMs: { count: 0, sum: 0, max: 0 },
    heals: { total: 0, released: 0, stillDenied: 0 },
    healLatencyMs: { count: 0, sum: 0, max: 0 },
    proofs: { minted: 0, offlineServed: 0 },
    attach: {},
    attachLatencyMs: { count: 0, sum: 0, max: 0 },
    evidence: { submitted: 0, revoked: 0 },
    observer: {},
  }
}

/**
 * Resident host broker: fast local admission checks over cached proofs,
 * server projection fallback, offline grace, guard canary, and the guard
 * decision ledger. Observer supervision and the full repair engine arrive
 * in the next increment; this broker heals what it can prove (bindings +
 * server re-derivation) and reports the rest with exact reasons.
 */
export class LiveBroker {
  private readonly dataDir: string
  private readonly server: BrokerServerPort | null
  private readonly proofKey: string | Uint8Array
  private readonly now: () => number
  private readonly millis: () => number
  private readonly telemetry: BrokerTelemetry = emptyTelemetry()
  private readonly policy: BrokerPolicy
  private readonly processObserverCommand: string[] | null
  private readonly bindings = new Map<string, StoredBinding>()
  private readonly observers = new Map<string, ObserverSupervisor>()
  private readonly processObservers = new Map<string, ObserverSupervisor>()
  private readonly credentialTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >()
  private readonly repairAttempts = new Map<
    string,
    { count: number; windowStart: number }
  >()
  private readonly proofs = new Map<string, AdmissionProof>()
  private readonly proven = new Set<string>()
  private readonly bypassed = new Set<string>()
  private readonly guardGeneration = randomBytes(16).toString('hex')
  private readonly guardEvidence = new Map<string, GuardEvidence>()
  private readonly taskMaps = new Map<
    string,
    Map<
      string,
      { subject: string; description?: string; status: TodoItem['status'] }
    >
  >()
  private readonly pendingSync = new Map<
    string,
    {
      runId: string
      snapshot: NativeTaskSyncSnapshot
      timer?: ReturnType<typeof setTimeout>
    }
  >()
  private readonly sentSyncHashes = new Map<string, string>()
  private lastServerContactAt = 0
  private ledgerChain: Promise<void> = Promise.resolve()
  private loaded = false

  constructor(options: BrokerOptions) {
    this.dataDir = options.dataDir
    this.server = options.server
    this.proofKey = options.proofKey ?? randomBytes(32)
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000))
    this.millis = options.millis ?? (() => Date.now())
    this.policy = { ...DEFAULT_BROKER_POLICY, ...options.policy }
    this.processObserverCommand = options.processObserverCommand ?? null
  }

  async load(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    await mkdir(this.dataDir, { recursive: true })
    for (const [sessionId, binding] of await loadBindings(this.dataDir))
      this.bindings.set(sessionId, binding)
    await pruneObserverCredentials(
      this.dataDir,
      new Set(
        [...this.bindings.values()]
          .filter(
            (binding) =>
              !binding.credentialExpiresAt ||
              binding.credentialExpiresAt > this.now()
          )
          .map((binding) => binding.observerId)
      )
    )
    for (const binding of this.bindings.values())
      this.scheduleCredentialExpiry(binding)
    await sweepStaleObservers(join(this.dataDir, 'observers'))
    try {
      const raw = await readFile(join(this.dataDir, 'revocations.json'), 'utf8')
      const parsed = JSON.parse(raw) as { bypassed?: string[] }
      for (const executionId of parsed.bypassed ?? [])
        this.bypassed.add(executionId)
    } catch {
      // No revocations recorded.
    }
    try {
      const raw = await readFile(join(this.dataDir, 'task-maps.json'), 'utf8')
      const parsed = JSON.parse(raw) as Record<
        string,
        Record<
          string,
          { subject: string; description?: string; status: TodoItem['status'] }
        >
      >
      for (const [sessionKey, entries] of Object.entries(parsed ?? {})) {
        const map = new Map<
          string,
          { subject: string; description?: string; status: TodoItem['status'] }
        >()
        for (const [taskId, entry] of Object.entries(entries ?? {})) {
          if (entry && typeof entry.subject === 'string' && entry.status)
            map.set(taskId, entry)
        }
        if (map.size) this.taskMaps.set(sessionKey, map)
      }
    } catch {
      // No Task state yet; the map converges as Task events arrive.
    }
  }

  setBinding(binding: StoredBinding): void {
    this.proven.delete(`${binding.harnessKey}:${binding.nativeSessionId}`)
    this.bindings.set(binding.nativeSessionId, binding)
    void saveBinding(this.dataDir, binding).catch(() => {
      // Best-effort cache; the next attach rewrites it.
    })
  }

  private async stopBindingObserver(binding: StoredBinding): Promise<void> {
    const timer = this.credentialTimers.get(binding.observerIncarnation)
    if (timer) clearTimeout(timer)
    this.credentialTimers.delete(binding.observerIncarnation)
    const key = `${binding.harnessKey}:${binding.nativeSessionId}`
    this.observers.get(key)?.stop()
    this.observers.delete(key)
    this.processObservers.get(key)?.stop()
    this.processObservers.delete(key)
    await deleteObserverCredential(this.dataDir, binding.observerId)
    this.guardEvidence.delete(binding.observerIncarnation)
    await rm(this.guardEvidencePath(binding), { force: true })
  }

  private scheduleCredentialExpiry(binding: StoredBinding): void {
    if (!binding.credentialExpiresAt) return
    const delay = Math.max(0, binding.credentialExpiresAt - this.now()) * 1000
    const timer = setTimeout(
      () => {
        this.credentialTimers.delete(binding.observerIncarnation)
        void this.stopBindingObserver(binding).catch(() => {
          process.stderr.write(
            '[876 broker] observer credential cleanup failed; repair required.\n'
          )
        })
      },
      Math.min(delay, 2_147_483_647)
    )
    timer.unref()
    this.credentialTimers.set(binding.observerIncarnation, timer)
  }

  private guardEvidencePath(binding: StoredBinding): string {
    return join(
      this.dataDir,
      'guard-evidence',
      `${binding.observerIncarnation}.json`
    )
  }

  private async updateGuardEvidence(
    binding: StoredBinding,
    changes: Partial<GuardEvidence>
  ): Promise<void> {
    const prior = this.guardEvidence.get(binding.observerIncarnation)
    const evidence: GuardEvidence = {
      guardGeneration: this.guardGeneration,
      guardHelloSeen: false,
      guardPreToolSeen: false,
      guardBypassDetected: this.bypassed.has(binding.executionId),
      hookState: null,
      ...prior,
      ...changes,
    }
    this.guardEvidence.set(binding.observerIncarnation, evidence)
    await mkdir(join(this.dataDir, 'guard-evidence'), {
      recursive: true,
      mode: 0o700,
    })
    await writeFile(this.guardEvidencePath(binding), JSON.stringify(evidence), {
      mode: 0o600,
    })
  }

  /** Guard canary hello: positive proof the guard is in the loop. */
  async guardSeen(input: {
    harness: string
    sessionId: string
    harnessVersion: string | null
    hookDigest: string | null
  }): Promise<{ proven: boolean }> {
    await this.load()
    const binding = this.bindings.get(input.sessionId)
    const proven =
      binding?.harnessKey === input.harness &&
      (binding.harnessVersion ?? null) === input.harnessVersion
    if (proven && binding) {
      this.proven.add(`${input.harness}:${input.sessionId}`)
      await this.updateGuardEvidence(binding, {
        guardHelloSeen: true,
        hookState: input.hookDigest ? 'ok' : null,
      })
    }
    await this.record({
      at: this.now(),
      sessionId: input.sessionId,
      harness: input.harness,
      agentId: null,
      tool: null,
      toolUseId: null,
      toolClass: 'canary',
      decision: proven ? 'allow' : 'deny',
      state: null,
      reasonCode: null,
    })
    return { proven }
  }

  isProven(harness: string, sessionId: string): boolean {
    return this.proven.has(`${harness}:${sessionId}`)
  }

  /** Revoke admission after reconciliation found an unguarded mutation. */
  async revokeForBypass(executionId: string): Promise<void> {
    this.bypassed.add(executionId)
    this.proofs.delete(executionId)
    await Promise.all(
      [...this.bindings.values()]
        .filter((binding) => binding.executionId === executionId)
        .map((binding) =>
          this.updateGuardEvidence(binding, { guardBypassDetected: true })
        )
    )
    try {
      await writeFile(
        join(this.dataDir, 'revocations.json'),
        JSON.stringify({ bypassed: [...this.bypassed] })
      )
    } catch {
      // Memory revocation stands even if persistence fails.
    }
  }

  async acknowledgeBypass(executionId: string): Promise<boolean> {
    if (!this.server || !this.bypassed.has(executionId)) return false
    const projection = await this.server.readAdmission(executionId)
    if (projection.reasonCode === 'guard-bypass-detected') return false
    const had = this.bypassed.delete(executionId)
    await Promise.all(
      [...this.bindings.values()]
        .filter((binding) => binding.executionId === executionId)
        .map((binding) =>
          this.updateGuardEvidence(binding, { guardBypassDetected: false })
        )
    )
    try {
      await writeFile(
        join(this.dataDir, 'revocations.json'),
        JSON.stringify({ bypassed: [...this.bypassed] })
      )
    } catch {
      // Deletion stands; persistence retries on the next revoke.
    }
    return had
  }

  /**
   * Reconciliation intake (§8.2, negative proof). Executed-tool evidence
   * (PostToolUse, OTel, ACP) is matched against the guard decision ledger;
   * every unguarded mutation revokes its execution until a human
   * acknowledges. Reads/control-plane evidence never revokes.
   */
  async submitEvidence(
    evidence: ToolEvidence[]
  ): Promise<{ unguarded: ToolEvidence[]; revoked: string[] }> {
    await this.load()
    const decisions: GuardDecisionEvidence[] = []
    try {
      const raw = await readFile(
        join(this.dataDir, 'guard-decisions.jsonl'),
        'utf8'
      )
      for (const line of raw.split('\n').filter(Boolean).slice(-5000)) {
        try {
          const record = JSON.parse(line) as GuardDecisionRecord
          if (record && typeof record.sessionId === 'string')
            decisions.push({
              sessionId: record.sessionId,
              agentId: record.agentId ?? null,
              toolUseId: record.toolUseId ?? null,
              tool: record.tool ?? null,
              at: typeof record.at === 'number' ? record.at : 0,
            })
        } catch {
          // Skip corrupt ledger lines; presence of evidence still revokes
          // below when no decision matches.
        }
      }
    } catch {
      // No ledger yet: every mutating evidence item is unguarded.
    }
    const unguarded = findUnguardedMutations(decisions, evidence)
    this.telemetry.evidence.submitted += evidence.length
    const revoked: string[] = []
    for (const item of unguarded) {
      const binding = this.bindings.get(item.sessionId)
      const executionId = binding?.executionId
      if (!executionId || this.bypassed.has(executionId)) continue
      await this.revokeForBypass(executionId)
      revoked.push(executionId)
      this.telemetry.evidence.revoked += 1
      await this.record({
        at: this.now(),
        sessionId: item.sessionId,
        harness: binding?.harnessKey ?? 'unknown',
        agentId: item.agentId,
        tool: item.tool,
        toolUseId: item.toolUseId,
        toolClass: 'reconcile',
        decision: 'deny',
        state: 'repair_required',
        reasonCode: 'guard-bypass-detected',
        note: 'reconcile:unguarded-mutation',
      })
    }
    return { unguarded, revoked }
  }

  private mintProof(binding: BrokerBinding, now: number): AdmissionProof {
    const unsigned = {
      version: 1 as const,
      organizationId: binding.organizationId,
      projectId: binding.projectId,
      runId: binding.runId,
      executionId: binding.executionId,
      harnessSessionId: binding.harnessSessionId,
      nativeSessionId: binding.nativeSessionId,
      observerId: binding.observerId,
      observerIncarnation: binding.observerIncarnation,
      capabilityRevision: binding.capabilityRevision,
      issuedAt: now,
      expiresAt: now + this.policy.proofTtlSec,
    }
    return {
      ...unsigned,
      signature: signAdmissionProof(unsigned, this.proofKey),
    }
  }

  private cachedProof(
    binding: BrokerBinding,
    now: number
  ): AdmissionProof | null {
    const proof = this.proofs.get(binding.executionId)
    if (!proof) return null
    const verification = verifyAdmissionProof(proof, this.proofKey, now, {
      observerIncarnation: binding.observerIncarnation,
      capabilityRevision: binding.capabilityRevision,
    })
    if (verification.valid) return proof
    // Expired proofs stay cached: they still serve the offline grace window.
    // Only integrity/incarnation failures evict, and they revoke loudly.
    if (
      verification.reason === 'bad-signature' ||
      verification.reason === 'incarnation-revoked' ||
      verification.reason === 'revision-stale'
    )
      this.proofs.delete(binding.executionId)
    return null
  }

  /** Last proof served while the server is unreachable (offline grace). */
  private gracedProof(
    binding: BrokerBinding,
    now: number
  ): AdmissionProof | null {
    const proof = this.proofs.get(binding.executionId)
    if (!proof) return null
    if (now - proof.issuedAt >= this.policy.offlineGraceSec) return null
    const { signature, ...unsigned } = proof
    const recomputed = signAdmissionProof(unsigned, this.proofKey)
    if (
      recomputed.length !== signature.length ||
      !timingSafeEqual(
        Buffer.from(recomputed, 'utf8'),
        Buffer.from(signature, 'utf8')
      )
    )
      return null
    if (proof.observerIncarnation !== binding.observerIncarnation) return null
    if (proof.capabilityRevision !== binding.capabilityRevision) return null
    return proof
  }

  private async record(entry: GuardDecisionRecord): Promise<void> {
    const line = `${JSON.stringify(entry)}\n`
    const path = join(this.dataDir, 'guard-decisions.jsonl')
    // Serialize appends so the ledger never interleaves under concurrency.
    this.ledgerChain = this.ledgerChain
      .then(() => mkdir(this.dataDir, { recursive: true }))
      .then(() => writeFile(path, line, { flag: 'a' }))
      .catch(() => {})
    await this.ledgerChain
  }

  private recordLatency(
    bucket: { count: number; sum: number; max: number },
    startedMs: number
  ): void {
    const elapsed = Math.max(0, this.millis() - startedMs)
    bucket.count += 1
    bucket.sum += elapsed
    bucket.max = Math.max(bucket.max, elapsed)
  }

  private async checkResult(
    input: {
      harness: string
      sessionId: string
      agentId: string | null
      tool: string | null
      toolUseId: string | null
      toolClass: string
    },
    verdict: CheckVerdict,
    startedMs: number
  ): Promise<CheckVerdict> {
    this.telemetry.checks.total += 1
    if (verdict.admitted) this.telemetry.checks.admitted += 1
    else {
      this.telemetry.checks.denied += 1
      const reason = verdict.reasonCode ?? verdict.state
      this.telemetry.deniedByReason[reason] =
        (this.telemetry.deniedByReason[reason] ?? 0) + 1
    }
    this.recordLatency(this.telemetry.checkLatencyMs, startedMs)
    await this.record({
      at: this.now(),
      sessionId: input.sessionId,
      harness: input.harness,
      agentId: input.agentId,
      tool: input.tool,
      toolUseId: input.toolUseId,
      toolClass: input.toolClass,
      decision: verdict.admitted ? 'allow' : 'deny',
      state: verdict.state,
      reasonCode: verdict.reasonCode,
    })
    return verdict
  }

  async check(input: {
    harness: string
    sessionId: string
    agentId: string | null
    tool: string | null
    toolUseId: string | null
    toolClass: string
  }): Promise<CheckVerdict> {
    await this.load()
    const startedMs = this.millis()
    const now = this.now()
    const binding = this.bindings.get(input.sessionId)
    if (!binding)
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'observer-not-attached',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    if (binding.harnessKey !== input.harness)
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'native-session-mismatch',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    if (binding.credentialExpiresAt && now >= binding.credentialExpiresAt) {
      this.proofs.delete(binding.executionId)
      await this.stopBindingObserver(binding)
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'credentials-unavailable',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    }
    if (this.processObserverCommand && !binding.hostIdentity)
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'observer-not-attached',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    if (binding.hostPid && binding.hostStartedAt && binding.hostComm) {
      let birth: Awaited<ReturnType<typeof readProcessBirth>>
      try {
        birth = await readProcessBirth(binding.hostPid)
      } catch {
        this.proofs.delete(binding.executionId)
        return this.checkResult(
          input,
          {
            admitted: false,
            state: 'repair_required',
            reasonCode: 'observer-degraded',
            level: 'L1',
            proof: null,
            offline: false,
          },
          startedMs
        )
      }
      if (
        birth?.startedAt !== binding.hostStartedAt ||
        birth.comm !== binding.hostComm
      ) {
        this.proofs.delete(binding.executionId)
        return this.checkResult(
          input,
          {
            admitted: false,
            state: 'no_signal',
            reasonCode: 'external-runtime-unavailable',
            level: 'L1',
            proof: null,
            offline: false,
          },
          startedMs
        )
      }
    }
    if (
      this.processObserverCommand &&
      !this.processObservers
        .get(`${binding.harnessKey}:${binding.nativeSessionId}`)
        ?.isAlive()
    ) {
      this.proofs.delete(binding.executionId)
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'observer-degraded',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    }
    if (this.bypassed.has(binding.executionId))
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'guard-bypass-detected',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    // Canary (§8.1): a mutating check without a guard hello in this broker
    // generation means the guard never ran (untrusted hash, disabled hooks,
    // stale config). The guard sends guardSeen before every check, so a
    // legitimately guarded call always re-proves first — including right
    // after a broker restart. Reads skip the gate (the guard allows them
    // without admission anyway) so the ledger stays truthful.
    if (
      (input.toolClass === 'mutating' || input.toolClass === 'spawn') &&
      !this.proven.has(`${input.harness}:${input.sessionId}`)
    )
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'guard-unproven',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    if (input.toolClass === 'mutating' || input.toolClass === 'spawn')
      await this.updateGuardEvidence(binding, { guardPreToolSeen: true })
    const cached = this.cachedProof(binding, now)
    if (cached)
      return this.checkResult(
        input,
        {
          admitted: true,
          state: 'admitted',
          reasonCode: 'harness-version-uncertified',
          level: 'L1',
          proof: cached,
          offline: false,
        },
        startedMs
      )
    if (!this.server)
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'observer-not-attached',
          level: 'L1',
          proof: null,
          offline: false,
        },
        startedMs
      )
    try {
      const projection = await this.server.readAdmission(binding.executionId)
      this.lastServerContactAt = now
      if (projection.state === 'terminal')
        await this.stopBindingObserver(binding)
      if (projection.state !== 'admitted')
        return this.checkResult(
          input,
          {
            ...projection,
            admitted: false,
            proof: null,
            offline: false,
          },
          startedMs
        )
      const proof = this.mintProof(binding, now)
      this.proofs.set(binding.executionId, proof)
      this.telemetry.proofs.minted += 1
      return this.checkResult(
        input,
        {
          ...projection,
          admitted: true,
          proof,
          offline: false,
        },
        startedMs
      )
    } catch (error) {
      if (!(error instanceof ServerUnreachable)) throw error
      const graced = this.gracedProof(binding, now)
      if (graced) this.telemetry.proofs.offlineServed += 1
      if (graced)
        return this.checkResult(
          input,
          {
            admitted: true,
            state: 'admitted',
            reasonCode: 'harness-version-uncertified',
            level: 'L1',
            proof: graced,
            offline: true,
          },
          startedMs
        )
      return this.checkResult(
        input,
        {
          admitted: false,
          state: 'repair_required',
          reasonCode: 'server-unreachable',
          level: 'L1',
          proof: null,
          offline: true,
        },
        startedMs
      )
    }
  }

  private pidFileFor(sessionKey: string): string {
    const safe = sessionKey.replace(/[^a-zA-Z0-9_-]/g, '_')
    return join(this.dataDir, 'observers', `${safe}.pid`)
  }

  private async ensureProcessObserver(
    sessionKey: string,
    binding: StoredBinding
  ): Promise<'alive' | 'started' | 'skipped' | 'failed'> {
    const existing = this.processObservers.get(sessionKey)
    if (existing?.isAlive()) return 'alive'
    if (existing) this.processObservers.delete(sessionKey)
    if (
      !this.processObserverCommand?.length ||
      !binding.hostPid ||
      !binding.hostStartedAt ||
      !binding.hostComm ||
      !binding.hostIdentity ||
      process.platform !== 'linux'
    )
      return 'skipped'
    const birth = await readProcessBirth(binding.hostPid).catch(() => null)
    if (
      birth?.startedAt !== binding.hostStartedAt ||
      birth.comm !== binding.hostComm
    )
      return 'failed'
    const credential = await loadObserverCredential(
      this.dataDir,
      binding.observerId
    )
    if (!credential) return 'failed'
    await this.updateGuardEvidence(binding, {})
    const supervisor = new ObserverSupervisor(
      {
        command: this.processObserverCommand[0],
        args: [
          ...this.processObserverCommand.slice(1),
          String(binding.hostPid),
        ],
        env: {
          PROJECTS_API_URL: process.env['PROJECTS_API_URL'],
          PROJECTS_ORGANIZATION_ID: binding.organizationId,
          PROJECTS_OBSERVER_CREDENTIAL: credential,
          PROJECTS_OBSERVER_ID: binding.observerId,
          PROJECTS_OBSERVER_INCARNATION: binding.observerIncarnation,
          PROJECTS_EXECUTION_ID: binding.executionId,
          PROJECTS_HARNESS_SESSION_ID: binding.harnessSessionId,
          PROJECTS_EXTERNAL_SESSION_ID: binding.nativeSessionId,
          PROJECTS_HARNESS_KEY: binding.harnessKey,
          PROJECTS_HARNESS_VERSION: binding.harnessVersion ?? undefined,
          PROJECTS_PROJECT_ID: binding.projectId,
          PROJECTS_HOST_IDENTITY: binding.hostIdentity,
          PROJECTS_HOST_STARTED_AT: binding.hostStartedAt,
          PROJECTS_HOST_COMM: binding.hostComm,
          PROJECTS_CAPABILITY_REVISION: String(binding.capabilityRevision),
          PROJECTS_GUARD_EVIDENCE_PATH: this.guardEvidencePath(binding),
        },
        pidFile: this.pidFileFor(
          `process:${sessionKey}:${binding.observerIncarnation}`
        ),
      },
      {
        onExit: () => {
          if (this.processObservers.get(sessionKey) === supervisor)
            this.processObservers.delete(sessionKey)
        },
      }
    )
    if (!supervisor.start()) return 'failed'
    this.processObservers.set(sessionKey, supervisor)
    return 'started'
  }

  /**
   * Ensure a supervised observer for the session. Bounded: 3 spawns per
   * 60 s window, then exhausted until the window lapses. No internal
   * sleeping: the guard's hold loop is the wait.
   */
  private async ensureObserver(
    sessionKey: string,
    binding: StoredBinding
  ): Promise<'alive' | 'started' | 'skipped' | 'exhausted' | 'failed'> {
    const existing = this.observers.get(sessionKey)
    if (existing?.isAlive()) return 'alive'
    if (existing) this.observers.delete(sessionKey)
    const recipe = binding.observerCommand
    if (!recipe || recipe.length === 0 || !recipe[0]) return 'skipped'
    const now = this.now()
    const attempts = this.repairAttempts.get(sessionKey)
    if (attempts && now - attempts.windowStart < 60) {
      if (attempts.count >= 3) return 'exhausted'
      attempts.count += 1
    } else {
      this.repairAttempts.set(sessionKey, { count: 1, windowStart: now })
    }
    const supervisor = new ObserverSupervisor(
      {
        command: recipe[0],
        args: recipe.slice(1),
        inheritEnv: true,
        env: {
          PROJECTS_HARNESS_SESSION_ID: binding.harnessSessionId,
          PROJECTS_EXECUTION_ID: binding.executionId,
          PROJECTS_RUN_ID: binding.runId,
          PROJECTS_PROJECT_ID: binding.projectId,
          PROJECTS_EXTERNAL_SESSION_ID: binding.nativeSessionId,
        },
        pidFile: this.pidFileFor(
          `${sessionKey}:${binding.observerIncarnation}`
        ),
      },
      {
        onExit: () => {
          if (this.observers.get(sessionKey) === supervisor)
            this.observers.delete(sessionKey)
        },
      }
    )
    if (!supervisor.start()) return 'failed'
    this.observers.set(sessionKey, supervisor)
    return 'started'
  }

  /**
   * Heal loop body: reload bindings (an attach that just landed releases
   * this very call), ensure a supervised observer within budget, then
   * force a fresh server derivation. Bounded by the guard's hold window.
   */
  async heal(input: {
    harness: string
    sessionId: string
    agentId: string | null
    tool: string | null
    toolUseId: string | null
    toolClass: string
  }): Promise<CheckVerdict> {
    await this.load()
    const startedMs = this.millis()
    this.telemetry.heals.total += 1
    for (const [sessionId, binding] of await loadBindings(this.dataDir))
      this.bindings.set(sessionId, binding)
    const binding = this.bindings.get(input.sessionId)
    if (!binding || !this.server) {
      this.telemetry.heals.stillDenied += 1
      this.recordLatency(this.telemetry.healLatencyMs, startedMs)
      await this.record({
        at: this.now(),
        sessionId: input.sessionId,
        harness: input.harness,
        agentId: input.agentId,
        tool: input.tool,
        toolUseId: input.toolUseId,
        toolClass: input.toolClass,
        decision: 'hold',
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
      })
      return {
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
        level: 'L1',
        proof: null,
        offline: false,
      }
    }
    const sessionKey = `${input.harness}:${input.sessionId}`
    const processObserver = await this.ensureProcessObserver(
      sessionKey,
      binding
    )
    this.telemetry.observer[`process:${processObserver}`] =
      (this.telemetry.observer[`process:${processObserver}`] ?? 0) + 1
    const observer = await this.ensureObserver(sessionKey, binding)
    this.telemetry.observer[observer] =
      (this.telemetry.observer[observer] ?? 0) + 1
    // Force a fresh server derivation (no cache) so a repair that just
    // landed releases the held call immediately.
    this.proofs.delete(binding.executionId)
    const verdict = await this.check(input)
    if (verdict.admitted) this.telemetry.heals.released += 1
    else this.telemetry.heals.stillDenied += 1
    this.recordLatency(this.telemetry.healLatencyMs, startedMs)
    if (!verdict.admitted) {
      await this.record({
        at: this.now(),
        sessionId: input.sessionId,
        harness: input.harness,
        agentId: input.agentId,
        tool: input.tool,
        toolUseId: input.toolUseId,
        toolClass: input.toolClass,
        decision: 'hold',
        state: verdict.state,
        reasonCode: verdict.reasonCode,
        note: `observer:${observer}`,
      })
    }
    return verdict
  }

  /**
   * One-line admission readout for git hooks (`state[:reason]`). Fresh
   * server derivation, no proof minted, nothing recorded: the ledger
   * holds guard decisions, not informational reads.
   */
  async admissionForExecution(executionId: string): Promise<string> {
    await this.load()
    const binding = [...this.bindings.values()].find(
      (entry) => entry.executionId === executionId
    )
    if (!binding) return 'unbound'
    if (this.bypassed.has(executionId))
      return 'repair_required:guard-bypass-detected'
    if (!this.server) return 'unknown(server-unreachable)'
    try {
      const projection = await this.server.readAdmission(executionId)
      this.lastServerContactAt = this.now()
      // Git trailers need the covering segment, not the state: only an
      // admitted projection with a live segment stamps a provable value.
      // Anything else stamps honestly and CI provenance rejects it.
      if (projection.state === 'admitted' && projection.admissionSegmentId)
        return projection.admissionSegmentId
      return projection.reasonCode
        ? `${projection.state}:${projection.reasonCode}`
        : projection.state
    } catch (error) {
      if (error instanceof ServerUnreachable)
        return 'unknown(server-unreachable)'
      throw error
    }
  }

  /** Stop all supervised observers (shutdown, tests). */
  stopObservers(): void {
    for (const supervisor of this.observers.values()) supervisor.stop()
    this.observers.clear()
    for (const supervisor of this.processObservers.values()) supervisor.stop()
    this.processObservers.clear()
    for (const timer of this.credentialTimers.values()) clearTimeout(timer)
    this.credentialTimers.clear()
  }

  async shutdown(): Promise<void> {
    this.stopObservers()
    await pruneObserverCredentials(this.dataDir, new Set())
  }

  status(): {
    bindings: number
    proofs: number
    provenSessions: number
    revoked: number
    lastServerContactAt: number
    telemetry: BrokerTelemetry
    budgets: BudgetVerdict[]
  } {
    return {
      bindings: this.bindings.size,
      proofs: this.proofs.size,
      provenSessions: this.proven.size,
      revoked: this.bypassed.size,
      lastServerContactAt: this.lastServerContactAt,
      telemetry: JSON.parse(JSON.stringify(this.telemetry)) as BrokerTelemetry,
      budgets: evaluateBudgets(this.telemetry),
    }
  }

  private titleTaskId(text: string): string {
    return `title:${createHash('sha256').update(text).digest('hex')}`
  }

  private persistTaskMaps(): void {
    const data: Record<string, Record<string, unknown>> = {}
    for (const [sessionKey, map] of this.taskMaps)
      data[sessionKey] = Object.fromEntries(map)
    void (async () => {
      try {
        await mkdir(this.dataDir, { recursive: true })
        await writeFile(
          join(this.dataDir, 'task-maps.json'),
          JSON.stringify(data)
        )
      } catch {
        // Memory map stands; persistence retries on the next delta.
      }
    })()
  }

  private scheduleSync(
    listKey: string,
    runId: string,
    snapshot: NativeTaskSyncSnapshot
  ): void {
    const existing = this.pendingSync.get(listKey)
    if (existing?.timer) clearTimeout(existing.timer)
    const timer = setTimeout(() => void this.flushSync(listKey), 250)
    timer.unref()
    this.pendingSync.set(listKey, { runId, snapshot, timer })
  }

  private async flushSync(listKey: string): Promise<void> {
    const pending = this.pendingSync.get(listKey)
    if (!pending) return
    this.pendingSync.delete(listKey)
    const hash = createHash('sha256')
      .update(JSON.stringify(pending.snapshot))
      .digest('hex')
    if (this.sentSyncHashes.get(listKey) === hash) return
    if (!this.server?.syncNativeTasks) {
      await this.record({
        at: this.now(),
        sessionId: '',
        harness: '',
        agentId: null,
        tool: `mirror:${listKey}`,
        toolUseId: null,
        toolClass: 'mirror',
        decision: 'deny',
        state: null,
        reasonCode: null,
        note: 'no-sync-port',
      })
      return
    }
    try {
      const result = await this.server.syncNativeTasks(
        pending.runId,
        pending.snapshot
      )
      if (result.ok) {
        this.sentSyncHashes.set(listKey, hash)
      } else {
        await this.record({
          at: this.now(),
          sessionId: '',
          harness: '',
          agentId: null,
          tool: `mirror:${listKey}`,
          toolUseId: null,
          toolClass: 'mirror',
          decision: 'deny',
          state: null,
          reasonCode: null,
          note: result.error ?? 'sync-failed',
        })
      }
    } catch {
      await this.record({
        at: this.now(),
        sessionId: '',
        harness: '',
        agentId: null,
        tool: `mirror:${listKey}`,
        toolUseId: null,
        toolClass: 'mirror',
        decision: 'deny',
        state: null,
        reasonCode: null,
        note: 'sync-threw',
      })
    }
  }

  /** Flush all pending mirror syncs immediately (tests, shutdown). */
  async flushTodos(): Promise<void> {
    for (const [listKey, pending] of [...this.pendingSync]) {
      if (pending.timer) clearTimeout(pending.timer)
      this.pendingSync.set(listKey, {
        runId: pending.runId,
        snapshot: pending.snapshot,
      })
      await this.flushSync(listKey)
    }
  }

  /**
   * Native todo mirror intake (soft obligation, never a gate). Full-list
   * tools sync title-addressed snapshots; Claude Task deltas merge into a
   * per-session map that syncs under its own list so Task and TodoWrite
   * mirrors never clobber each other.
   */
  async mirrorTodos(input: {
    harness: string
    sessionId: string
    extraction: TodoExtraction
  }): Promise<{ accepted: boolean; reason?: string }> {
    await this.load()
    if (!isTodoExtraction(input.extraction))
      return { accepted: false, reason: 'bad-extraction' }
    const binding = this.bindings.get(input.sessionId)
    if (!binding) {
      await this.record({
        at: this.now(),
        sessionId: input.sessionId,
        harness: input.harness,
        agentId: null,
        tool: `mirror:${input.extraction.kind}`,
        toolUseId: null,
        toolClass: 'mirror',
        decision: 'deny',
        state: null,
        reasonCode: null,
        note: 'no-binding',
      })
      return { accepted: false, reason: 'no-binding' }
    }
    const source = {
      harnessKey: binding.harnessKey,
      sessionId: binding.harnessSessionId,
    }
    if (input.extraction.kind === 'full-list') {
      const tasks = input.extraction.items.map((item, position) => ({
        externalTaskId: this.titleTaskId(item.text),
        title: item.text,
        content: item.text,
        ...(item.activeForm ? { activeForm: item.activeForm } : {}),
        status: toSyncStatus(item.status),
        position,
      }))
      // Dedupe repeated titles: project each external identity once.
      const seen = new Set<string>()
      const unique = tasks.filter((task) => {
        if (seen.has(task.externalTaskId)) return false
        seen.add(task.externalTaskId)
        return true
      })
      this.scheduleSync(`native-todos:${binding.runId}`, binding.runId, {
        source: { ...source, listId: `native-todos:${binding.runId}` },
        authoritative: true,
        tasks: unique,
      })
      return { accepted: true }
    }
    const sessionKey = `${input.harness}:${input.sessionId}`
    let map = this.taskMaps.get(sessionKey)
    if (!map) {
      map = new Map()
      this.taskMaps.set(sessionKey, map)
    }
    const delta = input.extraction
    if (delta.kind === 'task-created') {
      map.set(delta.taskId, {
        subject: delta.subject,
        ...(delta.description ? { description: delta.description } : {}),
        status: 'pending',
      })
    } else if (delta.kind === 'task-completed') {
      const existing = map.get(delta.taskId)
      map.set(delta.taskId, {
        subject: delta.subject,
        ...(existing?.description ? { description: existing.description } : {}),
        status: 'completed',
      })
    } else {
      const existing = map.get(delta.taskId)
      map.set(delta.taskId, {
        subject: delta.subject ?? existing?.subject ?? delta.taskId,
        ...(existing?.description ? { description: existing.description } : {}),
        status: delta.status ?? existing?.status ?? 'pending',
      })
    }
    this.persistTaskMaps()
    const tasks = [...map].map(([taskId, entry], position) => ({
      externalTaskId: `task:${taskId}`,
      title: entry.subject,
      content: entry.description ?? entry.subject,
      status: toSyncStatus(entry.status),
      position,
    }))
    this.scheduleSync(`native-tasks:${binding.runId}`, binding.runId, {
      source: { ...source, listId: `native-tasks:${binding.runId}` },
      authoritative: true,
      tasks,
    })
    return { accepted: true }
  }

  /**
   * Worker self-attach from a session-start hook. The worker asserts only
   * its execution id plus delegation token (hook env, or the launcher's
   * pid-keyed pending claim under cleared env); every lineage fact in the
   * stored binding is server-derived. Attach without a reachable server
   * always refuses.
   */
  async attach(candidate: {
    harness: string
    sessionId: string
    transcriptPath: string | null
    reporterPid: number | null
    harnessVersion?: string | null
    executionId?: string | null
    delegationToken?: string | null
  }): Promise<{ attached: boolean; reason?: string; recipe: boolean }> {
    await this.load()
    const note = async (
      reason: string,
      decision: 'allow' | 'deny' = 'deny'
    ) => {
      this.telemetry.attach[reason] = (this.telemetry.attach[reason] ?? 0) + 1
      await this.record({
        at: this.now(),
        sessionId: candidate.sessionId,
        harness: candidate.harness,
        agentId: null,
        tool: 'attach',
        toolUseId: null,
        toolClass: 'attach',
        decision,
        state: null,
        reasonCode: null,
        note: reason,
      })
    }
    if (!candidate.harness || !candidate.sessionId) {
      await note('attach:no-identity')
      return { attached: false, reason: 'no-identity', recipe: false }
    }
    const existing = this.bindings.get(candidate.sessionId)
    let host: Awaited<ReturnType<typeof findHarnessProcess>> = null
    if (candidate.reporterPid)
      host = await findHarnessProcess(candidate.harness, candidate.reporterPid)
    const bootId = host
      ? await readFile('/proc/sys/kernel/random/boot_id', 'utf8').catch(
          () => null
        )
      : null
    const hostIdentity =
      host && bootId
        ? `${hostname()}:${bootId.trim()}:${host.pid}:${host.startedAt}`
        : null
    let executionId = candidate.executionId?.trim() || null
    let delegationToken = candidate.delegationToken?.trim() || null
    let pendingPid: number | null = null
    if ((!executionId || !delegationToken) && host) {
      const pending = await readPendingAttach(this.dataDir, host.pid)
      if (pending) {
        executionId = pending.executionId
        delegationToken = pending.delegationToken
        pendingPid = host.pid
      }
    }
    if (!executionId || !delegationToken) {
      await note('attach:incomplete')
      return { attached: false, reason: 'incomplete', recipe: false }
    }
    if (!this.server) {
      await note('attach:unverified')
      return { attached: false, reason: 'unverified', recipe: false }
    }
    let facts: AttachFacts
    const verifyStartedMs = this.millis()
    try {
      facts = await this.server.verifyAttach({
        executionId,
        delegationToken,
        nativeSessionId: candidate.sessionId,
        harnessKey: candidate.harness,
        harnessVersion: candidate.harnessVersion ?? null,
        hostIdentity,
      })
      this.recordLatency(this.telemetry.attachLatencyMs, verifyStartedMs)
    } catch (error) {
      if (error instanceof AttachRejected) {
        await note(`attach:${error.reasonCode}`)
        return { attached: false, reason: error.reasonCode, recipe: false }
      }
      await note('attach:verify-failed')
      return { attached: false, reason: 'verify-failed', recipe: false }
    }
    if (
      (facts.hostIdentity !== undefined &&
        facts.hostIdentity !== hostIdentity) ||
      (facts.harnessVersion !== undefined &&
        facts.harnessVersion !== (candidate.harnessVersion ?? null))
    ) {
      await note('attach:identity-mismatch')
      return { attached: false, reason: 'identity-mismatch', recipe: false }
    }
    if (pendingPid) await consumePendingAttach(this.dataDir, pendingPid)
    await sweepPendingAttach(this.dataDir).catch(() => {})
    // Complete the supervised-observer recipe where a tailer exists.
    let recipe: string[] | undefined
    const companion = companionHarness(candidate.harness)
    if (companion && candidate.transcriptPath && host) {
      const presenceBinary = await findOnPath('876-projects-presence')
      if (presenceBinary)
        recipe = observerRecipe(
          presenceBinary,
          companion,
          candidate.transcriptPath,
          host.pid
        )
    }
    const binding: StoredBinding = {
      organizationId: facts.organizationId,
      projectId: facts.projectId,
      runId: facts.runId,
      executionId: facts.executionId,
      harnessSessionId: facts.harnessSessionId,
      harnessKey: facts.harnessKey,
      nativeSessionId: candidate.sessionId,
      observerId: facts.observerId,
      observerIncarnation: facts.observerIncarnation,
      capabilityRevision: facts.capabilityRevision,
      ...(facts.credentialExpiresAt
        ? { credentialExpiresAt: facts.credentialExpiresAt }
        : {}),
      harnessVersion: candidate.harnessVersion ?? null,
      ...(host && hostIdentity
        ? {
            hostPid: host.pid,
            hostStartedAt: host.startedAt,
            hostComm: host.comm,
            hostIdentity,
          }
        : {}),
      ...(recipe ? { observerCommand: recipe } : {}),
    }
    for (const previous of this.bindings.values()) {
      if (
        previous.executionId !== binding.executionId ||
        previous.nativeSessionId === binding.nativeSessionId
      )
        continue
      await this.stopBindingObserver(previous)
      this.bindings.delete(previous.nativeSessionId)
      this.proven.delete(`${previous.harnessKey}:${previous.nativeSessionId}`)
      await deleteBinding(this.dataDir, previous.nativeSessionId)
    }
    if (existing) await this.stopBindingObserver(existing)
    this.proven.delete(`${candidate.harness}:${candidate.sessionId}`)
    this.bindings.set(candidate.sessionId, binding)
    await saveBinding(this.dataDir, binding)
    await saveObserverCredential(
      this.dataDir,
      binding.observerId,
      facts.credential
    )
    this.scheduleCredentialExpiry(binding)
    await writeSessionRecord(this.dataDir, {
      harness: candidate.harness,
      externalSessionId: candidate.sessionId,
      location: candidate.transcriptPath ?? '',
      hostIdentity: hostname(),
      lastValidated: this.now(),
      adapterVersion: `${candidate.harness}-1`,
    }).catch(() => {})
    const processObserver = await this.ensureProcessObserver(
      `${binding.harnessKey}:${binding.nativeSessionId}`,
      binding
    )
    await note(
      processObserver === 'started' || processObserver === 'alive'
        ? 'attach:ok'
        : 'attach:partial',
      'allow'
    )
    return {
      attached: true,
      recipe: processObserver === 'started' || processObserver === 'alive',
    }
  }

  /** Local derivation for broker-owned facts (used by the repair engine). */
  deriveLocal(
    facts: AdmissionFacts,
    now?: number
  ): ReturnType<typeof deriveAdmission> {
    return deriveAdmission(facts, now ?? this.now())
  }
}

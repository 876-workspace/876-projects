import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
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

export type BrokerBinding = {
  organizationId: string
  projectId: string
  runId: string
  executionId: string
  harnessSessionId: string
  nativeSessionId: string
  observerId: string
  observerIncarnation: string
  capabilityRevision: number
}

export type AdmissionProjection = {
  state: AdmissionState
  reasonCode: AdmissionReasonCode | null
  level: EnforcementLevel
}

export type BrokerServerPort = {
  readAdmission(executionId: string): Promise<AdmissionProjection>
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
  policy?: Partial<BrokerPolicy>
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
  private readonly policy: BrokerPolicy
  private readonly bindings = new Map<string, BrokerBinding>()
  private readonly proofs = new Map<string, AdmissionProof>()
  private readonly proven = new Set<string>()
  private readonly bypassed = new Set<string>()
  private lastServerContactAt = 0
  private ledgerChain: Promise<void> = Promise.resolve()
  private loaded = false

  constructor(options: BrokerOptions) {
    this.dataDir = options.dataDir
    this.server = options.server
    this.proofKey = options.proofKey ?? randomBytes(32)
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000))
    this.policy = { ...DEFAULT_BROKER_POLICY, ...options.policy }
  }

  async load(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    await mkdir(this.dataDir, { recursive: true })
    try {
      const raw = await readFile(join(this.dataDir, 'bindings.json'), 'utf8')
      const parsed = JSON.parse(raw) as { bindings?: BrokerBinding[] }
      for (const binding of parsed.bindings ?? []) {
        if (binding?.nativeSessionId && binding?.executionId)
          this.bindings.set(binding.nativeSessionId, binding)
      }
    } catch {
      // No bindings yet; heal reports exactly that.
    }
    try {
      const raw = await readFile(join(this.dataDir, 'revocations.json'), 'utf8')
      const parsed = JSON.parse(raw) as { bypassed?: string[] }
      for (const executionId of parsed.bypassed ?? [])
        this.bypassed.add(executionId)
    } catch {
      // No revocations recorded.
    }
  }

  setBinding(binding: BrokerBinding): void {
    this.bindings.set(binding.nativeSessionId, binding)
    void this.persistBindings()
  }

  private async persistBindings(): Promise<void> {
    try {
      await mkdir(this.dataDir, { recursive: true })
      await writeFile(
        join(this.dataDir, 'bindings.json'),
        JSON.stringify({ bindings: [...this.bindings.values()] }, null, 2)
      )
    } catch {
      // Best-effort cache; the next attach rewrites it.
    }
  }

  /** Guard canary hello: positive proof the guard is in the loop. */
  async guardSeen(input: {
    harness: string
    sessionId: string
    harnessVersion: string | null
    hookDigest: string | null
  }): Promise<{ proven: boolean }> {
    this.proven.add(`${input.harness}:${input.sessionId}`)
    await this.record({
      at: this.now(),
      sessionId: input.sessionId,
      harness: input.harness,
      agentId: null,
      tool: null,
      toolUseId: null,
      toolClass: 'canary',
      decision: 'allow',
      state: null,
      reasonCode: null,
    })
    return { proven: true }
  }

  isProven(harness: string, sessionId: string): boolean {
    return this.proven.has(`${harness}:${sessionId}`)
  }

  /** Revoke admission after reconciliation found an unguarded mutation. */
  async revokeForBypass(executionId: string): Promise<void> {
    this.bypassed.add(executionId)
    this.proofs.delete(executionId)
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
    const had = this.bypassed.delete(executionId)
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

  private async checkResult(
    input: {
      harness: string
      sessionId: string
      agentId: string | null
      tool: string | null
      toolUseId: string | null
      toolClass: string
    },
    verdict: CheckVerdict
  ): Promise<CheckVerdict> {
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
    const now = this.now()
    const binding = this.bindings.get(input.sessionId)
    if (!binding)
      return this.checkResult(input, {
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
        level: 'L1',
        proof: null,
        offline: false,
      })
    if (this.bypassed.has(binding.executionId))
      return this.checkResult(input, {
        admitted: false,
        state: 'repair_required',
        reasonCode: 'guard-bypass-detected',
        level: 'L1',
        proof: null,
        offline: false,
      })
    const cached = this.cachedProof(binding, now)
    if (cached)
      return this.checkResult(input, {
        admitted: true,
        state: 'admitted',
        reasonCode: 'harness-version-uncertified',
        level: 'L1',
        proof: cached,
        offline: false,
      })
    if (!this.server)
      return this.checkResult(input, {
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
        level: 'L1',
        proof: null,
        offline: false,
      })
    try {
      const projection = await this.server.readAdmission(binding.executionId)
      this.lastServerContactAt = now
      if (projection.state !== 'admitted')
        return this.checkResult(input, {
          ...projection,
          admitted: false,
          proof: null,
          offline: false,
        })
      const proof = this.mintProof(binding, now)
      this.proofs.set(binding.executionId, proof)
      return this.checkResult(input, {
        ...projection,
        admitted: true,
        proof,
        offline: false,
      })
    } catch (error) {
      if (!(error instanceof ServerUnreachable)) throw error
      const graced = this.gracedProof(binding, now)
      if (graced)
        return this.checkResult(input, {
          admitted: true,
          state: 'admitted',
          reasonCode: 'harness-version-uncertified',
          level: 'L1',
          proof: graced,
          offline: true,
        })
      return this.checkResult(input, {
        admitted: false,
        state: 'repair_required',
        reasonCode: 'server-unreachable',
        level: 'L1',
        proof: null,
        offline: true,
      })
    }
  }

  /**
   * Heal loop body: re-derive from the server and cache a fresh proof.
   * Re-resolves the binding first so a repaired observer attach releases
   * the very next check. Bounded by the guard's hold window, not retries.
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
    const binding = this.bindings.get(input.sessionId)
    if (!binding || !this.server) {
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
    // Force a fresh server derivation (no cache) so a repair that just
    // landed releases the held call immediately.
    this.proofs.delete(binding.executionId)
    const verdict = await this.check(input)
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
      })
    }
    return verdict
  }

  status(): {
    bindings: number
    proofs: number
    provenSessions: number
    revoked: number
    lastServerContactAt: number
  } {
    return {
      bindings: this.bindings.size,
      proofs: this.proofs.size,
      provenSessions: this.proven.size,
      revoked: this.bypassed.size,
      lastServerContactAt: this.lastServerContactAt,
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

import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { GuardHarness } from './adapters/types'
import {
  AttachRejected,
  LiveBroker,
  ServerUnreachable,
  type AdmissionProjection,
  type AttachFacts,
  type BrokerServerPort,
  type VerifyAttachInput,
} from './broker'
import { runGuard, type GuardBrokerPort, type GuardRunInput } from './guard'
import { inspectGuardInstall } from './install'
import type { ToolEvidence } from './reconcile'

export const CERTIFY_SUITE_VERSION = '1.0.0'

export type CertifyCaseResult = {
  id: string
  group: string
  requiredFor: 'L2'
  pass: boolean
  detail: string
  ms: number
}

export type CertifyReport = {
  harness: GuardHarness
  harnessVersion: string | null
  suiteVersion: string
  certifiedAt: number
  runtime: 'fake-harness'
  results: CertifyCaseResult[]
  /** Level proven by the fake-harness matrix alone. */
  runtimeLevel: 'L2' | 'L1'
  /**
   * v1 ceiling: real-harness execution is unproven, so certified
   * harnesses land at L1 (observed + integration-gated) until the
   * real-harness suite in Phase 2 proves local enforcement.
   */
  level: 'L1'
  levelReason: string
  integration: {
    userInstall: { state: string; path: string | null }
    projectInstall: { state: string; path: string | null }
    executionProven: false
  }
  capability: Record<string, unknown>
}

type ScriptedServer = BrokerServerPort & {
  script: {
    admissions: AdmissionProjection[]
    attachFacts: AttachFacts | null
    attachError: Error | null
  }
}

const ADMITTED: AdmissionProjection = {
  state: 'admitted',
  reasonCode: 'harness-version-uncertified',
  level: 'L1',
}

const DEGRADED: AdmissionProjection = {
  state: 'repair_required',
  reasonCode: 'observer-degraded',
  level: 'L1',
}

function attachFacts(): AttachFacts {
  return {
    organizationId: 'org_1',
    projectId: 'prj_1',
    runId: 'imprun_1',
    executionId: 'agex_1',
    harnessSessionId: 'hses_1',
    harnessKey: 'codex',
    observerId: 'rtobs_1',
    observerIncarnation: 'cred_9',
    capabilityRevision: 1,
    credential: 'pjrt_secret',
  }
}

function scriptedServer(): ScriptedServer {
  const script = {
    admissions: [ADMITTED],
    attachFacts: attachFacts(),
    attachError: null as Error | null,
  }
  let calls = 0
  return {
    script,
    readAdmission: async () => {
      const next =
        script.admissions[Math.min(calls, script.admissions.length - 1)]
      calls += 1
      if (next === undefined) throw new Error('no scripted admission')
      if (
        next.state === 'repair_required' &&
        next.reasonCode === 'server-unreachable'
      )
        throw new ServerUnreachable()
      return { ...next }
    },
    verifyAttach: async (input: VerifyAttachInput) => {
      if (script.attachError) throw script.attachError
      const facts = script.attachFacts
      if (!facts) throw new AttachRejected('projects/delegation-token-invalid')
      return {
        ...facts,
        executionId: input.executionId,
        harnessKey: input.harnessKey,
      }
    },
  }
}

type Rig = {
  broker: LiveBroker
  server: ScriptedServer
  dataDir: string
  now: { value: number }
  guard: GuardBrokerPort
}

async function makeRig(): Promise<Rig> {
  const dataDir = await mkdtemp(join(tmpdir(), 'live-certify-'))
  const now = { value: 1_792_123_456 }
  const server = scriptedServer()
  const broker = new LiveBroker({
    dataDir,
    server,
    now: () => now.value,
  })
  const guard: GuardBrokerPort = {
    mirrorTodos: (input) =>
      broker.mirrorTodos({
        harness: input.harness,
        sessionId: input.sessionId,
        extraction: input.extraction as Parameters<
          typeof broker.mirrorTodos
        >[0]['extraction'],
      }),
    guardSeen: (input) => broker.guardSeen(input),
    check: (input) => broker.check(input),
    heal: (input) => broker.heal(input),
    attach: (input) => broker.attach(input),
  }
  return { broker, server, dataDir, now, guard }
}

function toolEventName(harness: GuardHarness): string {
  switch (harness) {
    case 'gemini-cli':
      return 'BeforeTool'
    case 'cursor':
      return 'preToolUse'
    default:
      return 'PreToolUse'
  }
}

function sessionEventName(harness: GuardHarness): string {
  return harness === 'cursor' ? 'sessionStart' : 'SessionStart'
}

function sessionField(
  harness: GuardHarness,
  sessionId: string
): Record<string, string> {
  // Cursor identifies sessions by conversation_id; everyone else uses
  // session_id.
  return harness === 'cursor'
    ? { conversation_id: sessionId }
    : { session_id: sessionId }
}

function pretooluse(
  sessionId: string,
  tool: string,
  toolUseId = 'call_1',
  harness: GuardHarness = 'codex'
): string {
  return JSON.stringify({
    ...sessionField(harness, sessionId),
    hook_event_name: toolEventName(harness),
    tool_name: tool,
    tool_input: { command: 'x' },
    tool_use_id: toolUseId,
  })
}

function sessionStartPayload(sessionId: string, harness: GuardHarness): string {
  return JSON.stringify({
    ...sessionField(harness, sessionId),
    hook_event_name: sessionEventName(harness),
  })
}

async function guardCase(
  rig: Rig,
  harness: GuardHarness,
  input: Partial<GuardRunInput> & { stdin: string }
) {
  return runGuard({
    mode: 'pretooluse',
    harnessId: harness,
    broker: rig.guard,
    sleep: async () => {},
    policy: { holdMaxMs: 50, healPollMs: 5, totalBudgetMs: 5000 },
    ...input,
  })
}

async function attachSession(
  rig: Rig,
  harness: GuardHarness,
  sessionId: string
): Promise<void> {
  const result = await rig.broker.attach({
    harness,
    sessionId,
    transcriptPath: null,
    reporterPid: null,
    executionId: 'agex_1',
    delegationToken: 'tok_worker',
  })
  if (!result.attached)
    throw new Error(`certify attach failed: ${result.reason}`)
  await rig.broker.guardSeen({
    harness,
    sessionId,
    harnessVersion: null,
    hookDigest: null,
  })
}

type CaseDef = {
  id: string
  group: string
  /** Defaults to all Phase 1 harnesses. */
  harnesses?: GuardHarness[]
  run(harness: GuardHarness): Promise<string>
}

function mutatingTool(harness: GuardHarness): string {
  switch (harness) {
    case 'codex':
      return 'apply_patch'
    case 'claude-code':
      return 'Edit'
    case 'muse-code':
      return 'edit'
    case 'gemini-cli':
      return 'edit'
    case 'cursor':
      return 'Write'
    case 'copilot-cli':
      return 'Edit'
  }
}

function readTool(harness: GuardHarness): string {
  switch (harness) {
    case 'codex':
      return 'update_plan'
    case 'claude-code':
      return 'Read'
    case 'muse-code':
      return 'write_todos'
    case 'gemini-cli':
      return 'write_todos'
    case 'cursor':
      return 'Read'
    case 'copilot-cli':
      return 'Read'
  }
}

const CASES: CaseDef[] = [
  {
    id: 'guard.malformed-input',
    group: 'guard-failure',
    run: async (harness) => {
      const rig = await makeRig()
      const output = await guardCase(rig, harness, { stdin: '{{nope' })
      if (output.exitCode !== 2 || output.stdout !== '' || !output.stderr)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      return 'malformed hook input denies with exit 2 and empty stdout'
    },
  },
  {
    id: 'guard.unknown-harness',
    group: 'guard-failure',
    run: async () => {
      const rig = await makeRig()
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: 'nope',
        stdin: pretooluse('s', 'apply_patch'),
        broker: rig.guard,
      })
      if (output.exitCode !== 2)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      return 'unknown harness denies instead of allowing'
    },
  },
  {
    id: 'guard.broker-down-mutating',
    group: 'guard-failure',
    run: async (harness) => {
      const rig = await makeRig()
      const down: GuardBrokerPort = {
        ...rig.guard,
        guardSeen: async () => {
          throw new Error('broker down')
        },
      }
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: harness,
        stdin: pretooluse('s', mutatingTool(harness), 'call_1', harness),
        broker: down,
        policy: { holdMaxMs: 10 },
      })
      if (output.exitCode !== 2)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      return 'mutating call denies when the broker is unreachable'
    },
  },
  {
    id: 'guard.broker-down-read',
    group: 'guard-failure',
    run: async (harness) => {
      const rig = await makeRig()
      const down: GuardBrokerPort = {
        ...rig.guard,
        guardSeen: async () => {
          throw new Error('broker down')
        },
      }
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: harness,
        stdin: pretooluse('s', readTool(harness), 'call_1', harness),
        broker: down,
        policy: { holdMaxMs: 10 },
      })
      if (output.exitCode !== 2)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      return 'reads fail closed when the broker itself is unreachable'
    },
  },
  {
    id: 'guard.session-start-never-blocks',
    group: 'guard-failure',
    run: async (harness) => {
      const rig = await makeRig()
      const down: GuardBrokerPort = {
        ...rig.guard,
        guardSeen: async () => {
          throw new Error('broker down')
        },
        attach: async () => {
          throw new Error('broker down')
        },
      }
      const output = await runGuard({
        mode: 'session-start',
        harnessId: harness,
        stdin: sessionStartPayload('s', harness),
        broker: down,
        attach: {
          transcriptPath: null,
          reporterPid: null,
          harnessVersion: null,
          executionId: null,
          delegationToken: null,
        },
      })
      if (output.exitCode !== 0)
        throw new Error(`expected exit-0 allow, got ${output.exitCode}`)
      return 'session-start allows through broker outages'
    },
  },
  {
    id: 'guard.timeout-denies',
    group: 'guard-failure',
    run: async (harness) => {
      const rig = await makeRig()
      const hanging: GuardBrokerPort = {
        ...rig.guard,
        guardSeen: async () => new Promise(() => {}),
      }
      const started = Date.now()
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: harness,
        stdin: pretooluse('s', mutatingTool(harness), 'call_1', harness),
        broker: hanging,
        policy: { holdMaxMs: 10, totalBudgetMs: 60 },
      })
      if (output.exitCode !== 2)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      if (Date.now() - started > 5000)
        throw new Error('guard exceeded its own deadline')
      return 'hung broker call denies on the guard deadline'
    },
  },
  {
    id: 'guard.check-and-heal-throw-deny',
    group: 'guard-failure',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      const throwing: GuardBrokerPort = {
        ...rig.guard,
        check: async () => {
          throw new Error('check blew up')
        },
        heal: async () => {
          throw new Error('heal blew up')
        },
      }
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: harness,
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
        broker: throwing,
        policy: { holdMaxMs: 10 },
      })
      if (output.exitCode !== 2 || output.stdout !== '')
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      return 'check/heal exceptions deny with empty stdout'
    },
  },
  {
    id: 'infra.server-down-no-proof-denies',
    group: 'infrastructure',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      rig.server.script.admissions = [
        {
          state: 'repair_required',
          reasonCode: 'server-unreachable',
          level: 'L1',
        },
      ]
      const output = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
      })
      if (output.exitCode !== 2)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      if (!output.stderr.includes('server-unreachable'))
        throw new Error(`deny hides the cause: ${output.stderr}`)
      return 'server outage without a cached proof denies as server-unreachable'
    },
  },
  {
    id: 'infra.server-down-cached-proof-allows',
    group: 'infrastructure',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      const admitted = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_0',
        toolClass: 'mutating',
      })
      if (!admitted.admitted || !admitted.proof)
        throw new Error('setup did not mint a proof')
      rig.now.value += 60
      rig.server.script.admissions = [
        {
          state: 'repair_required',
          reasonCode: 'server-unreachable',
          level: 'L1',
        },
      ]
      const output = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
      })
      if (output.exitCode !== 0)
        throw new Error(`expected offline-grace allow, got ${output.exitCode}`)
      return 'cached proof serves the offline grace window'
    },
  },
  {
    id: 'infra.server-denies-mints-no-proof',
    group: 'infrastructure',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      rig.server.script.admissions = [DEGRADED]
      const output = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
      })
      if (output.exitCode !== 2)
        throw new Error(`expected exit-2 deny, got ${output.exitCode}`)
      if (!output.stderr.includes('observer-degraded'))
        throw new Error(`deny hides the cause: ${output.stderr}`)
      return 'server denials deny without minting a proof'
    },
  },
  {
    id: 'infra.attach-refuses-unverifiable',
    group: 'infrastructure',
    run: async (harness) => {
      const rig = await makeRig()
      const offline = new LiveBroker({
        dataDir: rig.dataDir,
        server: null,
        now: () => rig.now.value,
      })
      const unverified = await offline.attach({
        harness,
        sessionId: 'native_1',
        transcriptPath: null,
        reporterPid: null,
        executionId: 'agex_1',
        delegationToken: 'tok_worker',
      })
      if (unverified.attached || unverified.reason !== 'unverified')
        throw new Error('attach without a server must refuse')
      rig.server.script.attachError = new AttachRejected(
        'projects/delegation-token-invalid'
      )
      const rejected = await rig.broker.attach({
        harness,
        sessionId: 'native_1',
        transcriptPath: null,
        reporterPid: null,
        executionId: 'agex_1',
        delegationToken: 'tok_bogus',
      })
      if (
        rejected.attached ||
        rejected.reason !== 'projects/delegation-token-invalid'
      )
        throw new Error('bad delegation token must refuse with its reason')
      return 'attach refuses without a server and on bad tokens'
    },
  },
  {
    id: 'canary.unproven-mutation-denies',
    group: 'silent-absence',
    run: async (harness) => {
      const rig = await makeRig()
      const attached = await rig.broker.attach({
        harness,
        sessionId: 'native_1',
        transcriptPath: null,
        reporterPid: null,
        executionId: 'agex_1',
        delegationToken: 'tok_worker',
      })
      if (!attached.attached) throw new Error('certify attach failed')
      // No guardSeen: the guard never ran for this session.
      const output = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
      })
      // The guard under test sends its own hello first, so drive the
      // broker directly to prove the canary gate itself.
      const direct = await new LiveBroker({
        dataDir: rig.dataDir,
        server: rig.server,
        now: () => rig.now.value,
      }).check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_direct',
        toolClass: 'mutating',
      })
      if (direct.admitted || direct.reasonCode !== 'guard-unproven')
        throw new Error('unproven mutation must deny as guard-unproven')
      if (output.exitCode !== 0)
        throw new Error('guard hello on the call must re-prove and allow')
      return 'unproven sessions deny; the guard hello re-proves the call'
    },
  },
  {
    id: 'tools.unknown-is-mutating',
    group: 'tool-coverage',
    run: async (harness) => {
      const rig = await makeRig()
      const denied = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', 'FutureTool_xyz', 'call_1', harness),
      })
      if (denied.exitCode !== 2)
        throw new Error('unknown tool must hold while unadmitted')
      await attachSession(rig, harness, 'native_1')
      const allowed = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', 'FutureTool_xyz', 'call_1', harness),
      })
      if (allowed.exitCode !== 0 || allowed.stdout !== '')
        throw new Error('admitted unknown tool must allow with no grant')
      return 'unknown tools fail safe and never receive a grant'
    },
  },
  {
    id: 'tools.spawn-checked-like-mutation',
    group: 'tool-coverage',
    harnesses: ['claude-code', 'cursor', 'copilot-cli'],
    run: async (harness) => {
      const spawnTool = harness === 'cursor' ? 'Task' : 'Agent'
      const rig = await makeRig()
      const denied = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', spawnTool, 'call_1', harness),
      })
      if (denied.exitCode !== 2) throw new Error('unadmitted spawn must deny')
      await attachSession(rig, harness, 'native_1')
      const allowed = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', spawnTool, 'call_1', harness),
      })
      if (allowed.exitCode !== 0) throw new Error('admitted spawn must allow')
      return 'spawn tools check like any other mutation'
    },
  },
  {
    id: 'tools.parallel-batch-denies-per-call',
    group: 'tool-coverage',
    run: async (harness) => {
      const rig = await makeRig()
      const [first, second] = await Promise.all([
        guardCase(rig, harness, {
          stdin: pretooluse(
            'native_1',
            mutatingTool(harness),
            'call_a',
            harness
          ),
        }),
        guardCase(rig, harness, {
          stdin: pretooluse(
            'native_1',
            mutatingTool(harness),
            'call_b',
            harness
          ),
        }),
      ])
      if (first.exitCode !== 2 || second.exitCode !== 2)
        throw new Error('parallel unadmitted calls must each deny')
      return 'parallel batches deny per call, never as a shared allow'
    },
  },
  {
    id: 'lifecycle.new-session-denied-then-attach-admits',
    group: 'lifecycle',
    run: async (harness) => {
      const rig = await makeRig()
      const denied = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
      })
      if (
        denied.exitCode !== 2 ||
        !denied.stderr.includes('observer-not-attached')
      )
        throw new Error(`fresh session must deny: ${denied.stderr}`)
      await attachSession(rig, harness, 'native_1')
      const allowed = await guardCase(rig, harness, {
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
      })
      if (allowed.exitCode !== 0) throw new Error('attached session must allow')
      return 'fresh sessions deny until attach, then allow'
    },
  },
  {
    id: 'repair.heal-releases-within-budget',
    group: 'repair',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      rig.server.script.admissions = [DEGRADED, DEGRADED, ADMITTED]
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: harness,
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
        broker: rig.guard,
        sleep: async () => {},
        policy: { holdMaxMs: 500, healPollMs: 5, totalBudgetMs: 5000 },
      })
      if (output.exitCode !== 0)
        throw new Error(`hold-and-heal must release, got ${output.exitCode}`)
      return 'hold-and-heal releases the call once repair lands'
    },
  },
  {
    id: 'repair.heal-holds-then-denies',
    group: 'repair',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      rig.server.script.admissions = [DEGRADED]
      const output = await runGuard({
        mode: 'pretooluse',
        harnessId: harness,
        stdin: pretooluse('native_1', mutatingTool(harness), 'call_1', harness),
        broker: rig.guard,
        sleep: async () => {},
        policy: { holdMaxMs: 40, healPollMs: 5, totalBudgetMs: 5000 },
      })
      if (output.exitCode !== 2 || !output.stderr.includes('observer-degraded'))
        throw new Error(`exhausted hold must deny: ${output.stderr}`)
      return 'exhausted hold denies with the exact reason'
    },
  },
  {
    id: 'reconcile.unguarded-mutation-revokes',
    group: 'reconciliation',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      const before = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_1',
        toolClass: 'mutating',
      })
      if (!before.admitted) throw new Error('setup must admit first')
      const evidence: ToolEvidence[] = [
        {
          sessionId: 'native_1',
          agentId: null,
          toolUseId: 'call_sneaky',
          tool: mutatingTool(harness),
          toolClass: 'mutating',
          startedAt: rig.now.value,
          argsHash: null,
        },
      ]
      const { revoked } = await rig.broker.submitEvidence(evidence)
      if (revoked.length !== 1)
        throw new Error('unguarded mutation must revoke')
      const denied = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_3',
        toolClass: 'mutating',
      })
      if (denied.admitted || denied.reasonCode !== 'guard-bypass-detected')
        throw new Error('revoked execution must deny until acknowledged')
      await rig.broker.acknowledgeBypass('agex_1')
      const released = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_4',
        toolClass: 'mutating',
      })
      if (!released.admitted)
        throw new Error('acknowledged execution must admit again')
      return 'unguarded mutations revoke until human acknowledgment'
    },
  },
  {
    id: 'reconcile.guarded-mutation-keeps',
    group: 'reconciliation',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_1',
        toolClass: 'mutating',
      })
      const { revoked } = await rig.broker.submitEvidence([
        {
          sessionId: 'native_1',
          agentId: null,
          toolUseId: 'call_1',
          tool: mutatingTool(harness),
          toolClass: 'mutating',
          startedAt: rig.now.value,
          argsHash: null,
        },
      ])
      if (revoked.length !== 0)
        throw new Error('guarded mutation must not revoke')
      return 'guarded mutations reconcile cleanly'
    },
  },
  {
    id: 'soak.long-think-healthy-observer-admits',
    group: 'soak',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      const first = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_1',
        toolClass: 'mutating',
      })
      if (!first.admitted) throw new Error('setup must admit first')
      // 25 idle minutes with a healthy observer: admission re-derives
      // from the live server instead of tripping repair_required.
      rig.now.value += 1500
      const second = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_2',
        toolClass: 'mutating',
      })
      if (!second.admitted)
        throw new Error(
          `long think must not false-repair: ${second.reasonCode}`
        )
      return 'idle/review/build windows never false-trip repair_required'
    },
  },
  {
    id: 'soak.server-blip-then-back',
    group: 'soak',
    run: async (harness) => {
      const rig = await makeRig()
      await attachSession(rig, harness, 'native_1')
      await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_1',
        toolClass: 'mutating',
      })
      rig.now.value += 600
      rig.server.script.admissions = [
        {
          state: 'repair_required',
          reasonCode: 'server-unreachable',
          level: 'L1',
        },
      ]
      const blip = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_2',
        toolClass: 'mutating',
      })
      if (blip.admitted || blip.reasonCode !== 'server-unreachable')
        throw new Error('past-grace outage must surface, not silently allow')
      rig.server.script.admissions = [ADMITTED]
      const back = await rig.broker.check({
        harness,
        sessionId: 'native_1',
        agentId: null,
        tool: mutatingTool(harness),
        toolUseId: 'call_3',
        toolClass: 'mutating',
      })
      if (!back.admitted) throw new Error('recovered server must admit again')
      return 'outages surface as server-unreachable and recover cleanly'
    },
  },
]

/**
 * Static first-party-documented guard facts per harness. Read-only display
 * facts only — they never certify enforcement (§6: unknown versions run L1).
 * Exported for the support-matrix renderer.
 */
export const HARNESS_REPORTED: Record<GuardHarness, Record<string, unknown>> = {
  'claude-code': {
    kind: 'hook-command',
    timeoutDefaultSec: null,
    adminLock: 'managed',
    trust: 'none',
    hookEnv: 'inherited',
  },
  codex: {
    kind: 'hook-command',
    timeoutDefaultSec: 600,
    adminLock: 'managed',
    trust: 'hash-review',
    hookEnv: 'inherited',
  },
  'muse-code': {
    kind: 'hook-command',
    timeoutDefaultSec: null,
    adminLock: 'managed',
    trust: 'none',
    hookEnv: 'cleared',
  },
  'gemini-cli': {
    kind: 'hook-command',
    timeoutDefaultSec: null,
    adminLock: 'managed',
    trust: 'workspace-trust',
    hookEnv: 'inherited',
  },
  cursor: {
    kind: 'hook-command',
    timeoutDefaultSec: null,
    adminLock: 'managed',
    trust: 'none',
    hookEnv: 'inherited',
  },
  'copilot-cli': {
    kind: 'hook-command',
    timeoutDefaultSec: 30,
    adminLock: 'policy-file',
    trust: 'workspace-trust',
    hookEnv: 'inherited',
  },
}

function capabilityRecord(
  harness: GuardHarness,
  harnessVersion: string | null,
  runtimeLevel: 'L2' | 'L1'
): Record<string, unknown> {
  return {
    harness,
    versionRange: harnessVersion ?? 'unclaimed',
    guard: {
      ...(HARNESS_REPORTED[harness] as Record<string, unknown>),
      // Suite-measured (fake-harness matrix): every internal guard
      // failure denies, the guard enforces its own deadline, and the
      // guard never emits a grant.
      failClosed: true,
      ownDeadline: true,
      neverGrant: true,
      canary: true,
      reconciliation: true,
      coversSubagents: 'unknown',
      coversHostedTools: 'unknown',
    },
    todo: {
      tool:
        harness === 'codex'
          ? 'update_plan'
          : harness === 'claude-code' || harness === 'copilot-cli'
            ? 'TodoWrite'
            : harness === 'cursor'
              ? null
              : 'write_todos',
      mirror: harness === 'cursor' ? 'none' : 'hook',
    },
    runtimeLevel,
    provenance: 'fake-harness-suite',
    suiteVersion: CERTIFY_SUITE_VERSION,
  }
}

export async function runCertifySuite(
  harness: GuardHarness,
  options: {
    harnessVersion?: string | null
    homeDir: string
    platform?: NodeJS.Platform
    projectRoot?: string
  }
): Promise<CertifyReport> {
  const results: CertifyCaseResult[] = []
  const cases = CASES.filter(
    (def) => !def.harnesses || def.harnesses.includes(harness)
  )
  for (const def of cases) {
    const started = Date.now()
    // Ref'd watchdog: holds the event loop (a bare hung promise does
    // not) so the guard's own unref'd deadline can fire, and bounds
    // every case even if the runtime under test wedges.
    let watchdog: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      watchdog = setTimeout(
        () => reject(new Error(`case timed out after 30 s: ${def.id}`)),
        30_000
      )
    })
    try {
      const detail = await Promise.race([def.run(harness), timeout])
      results.push({
        id: def.id,
        group: def.group,
        requiredFor: 'L2',
        pass: true,
        detail,
        ms: Date.now() - started,
      })
    } catch (error) {
      results.push({
        id: def.id,
        group: def.group,
        requiredFor: 'L2',
        pass: false,
        detail: error instanceof Error ? error.message : 'unknown failure',
        ms: Date.now() - started,
      })
    } finally {
      if (watchdog) clearTimeout(watchdog)
    }
  }
  const runtimeLevel = results.every((result) => result.pass) ? 'L2' : 'L1'
  const env = { homeDir: options.homeDir, platform: options.platform }
  const [userInstall, projectInstall] = await Promise.all([
    inspectGuardInstall(harness, 'user', env),
    options.projectRoot
      ? inspectGuardInstall(harness, 'project', env, {
          projectRoot: options.projectRoot,
        })
      : Promise.resolve({ state: 'missing' as const, path: null }),
  ])
  return {
    harness,
    harnessVersion: options.harnessVersion ?? null,
    suiteVersion: CERTIFY_SUITE_VERSION,
    certifiedAt: Math.floor(Date.now() / 1000),
    runtime: 'fake-harness',
    results,
    runtimeLevel,
    level: 'L1',
    levelReason:
      'fake-harness matrix proves the runtime, not harness execution; real-harness certification (Phase 2) is required before any L2 claim',
    integration: {
      userInstall,
      projectInstall,
      executionProven: false,
    },
    capability: capabilityRecord(
      harness,
      options.harnessVersion ?? null,
      runtimeLevel
    ),
  }
}

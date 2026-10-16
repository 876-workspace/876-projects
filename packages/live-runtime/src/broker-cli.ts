import { readFile, rm } from 'node:fs/promises'
import {
  attachFactsSchema,
  executionAdmissionSchema,
  runtimeAdmissionEvidenceSchema,
} from '@876/projects/admission'
import {
  AttachRejected,
  LiveBroker,
  ServerUnreachable,
  type BrokerServerPort,
  type NativeTaskSyncSnapshot,
  type VerifyAttachInput,
} from './broker'
import {
  deleteBinding,
  deleteObserverCredential,
  loadBindings,
  parseBinding,
  saveBinding,
  saveObserverCredential,
  type StoredBinding,
} from './bindings'
import { brokerCall, brokerDataDir, brokerSocketPath, serveBroker } from './ipc'
import {
  observeHarnessProcess,
  resolveProcessObserverCommand,
} from './observer'

function flag(name: string): string | null {
  const argv = process.argv.slice(2)
  const index = argv.indexOf(name)
  if (index < 0 || index + 1 >= argv.length) return null
  return argv[index + 1] ?? null
}

/**
 * Minimal admission-projection client. Production wiring passes a delegation
 * token with execution.self.read; full operator-credential support lands
 * with the shared config helper in the next increment.
 */
function serverPortFromEnv(): BrokerServerPort | null {
  const apiUrl = process.env['PROJECTS_API_URL']?.trim()
  const organizationId = process.env['PROJECTS_ORGANIZATION_ID']?.trim()
  const token =
    process.env['PROJECTS_BROKER_TOKEN']?.trim() ||
    process.env['PROJECTS_DELEGATION_TOKEN']?.trim()
  if (!apiUrl || !organizationId || !token) return null
  return {
    readAdmission: async (executionId: string) => {
      const url =
        `${apiUrl}/v1/organizations/${encodeURIComponent(organizationId)}` +
        `/delivery/executions/${encodeURIComponent(executionId)}/admission`
      let response: Response
      try {
        response = await fetch(url, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000),
        })
      } catch {
        throw new ServerUnreachable()
      }
      if (response.status >= 500) throw new ServerUnreachable()
      const body = (await response.json()) as {
        data?: unknown
        error?: { code?: string }
      }
      if (!response.ok || !body.data)
        throw new Error(
          `admission projection failed: ${body.error?.code ?? response.status}`
        )
      return executionAdmissionSchema.parse(body.data)
    },
    verifyAttach: async (input: VerifyAttachInput) => {
      const url =
        `${apiUrl}/v1/organizations/${encodeURIComponent(organizationId)}` +
        `/delivery/executions/${encodeURIComponent(input.executionId)}/attach`
      let response: Response
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            delegationToken: input.delegationToken,
            nativeSessionId: input.nativeSessionId,
            harnessKey: input.harnessKey,
            ...(input.hostIdentity ? { hostIdentity: input.hostIdentity } : {}),
            ...(input.harnessVersion
              ? { harnessVersion: input.harnessVersion }
              : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        })
      } catch {
        throw new ServerUnreachable()
      }
      if (response.status >= 500) throw new ServerUnreachable()
      const body = (await response.json().catch(() => ({}))) as {
        data?: unknown
        error?: { code?: string }
      }
      if (!response.ok || !body.data)
        throw new AttachRejected(body.error?.code ?? `http-${response.status}`)
      return attachFactsSchema.parse(body.data)
    },
    syncNativeTasks: async (
      runId: string,
      snapshot: NativeTaskSyncSnapshot
    ) => {
      const url =
        `${apiUrl}/v1/organizations/${encodeURIComponent(organizationId)}` +
        `/delivery/runs/${encodeURIComponent(runId)}/tasks/sync`
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(snapshot),
          signal: AbortSignal.timeout(10_000),
        })
        const body = (await response.json().catch(() => ({}))) as {
          error?: { code?: string }
        }
        if (!response.ok)
          return {
            ok: false,
            error: body.error?.code ?? `http-${response.status}`,
          }
        return { ok: true }
      } catch {
        return { ok: false, error: 'unreachable' }
      }
    },
  }
}

async function serve() {
  const dataDir = flag('--data-dir') ?? brokerDataDir()
  const socketPath = flag('--socket') ?? brokerSocketPath()
  const broker = new LiveBroker({
    dataDir,
    server: serverPortFromEnv(),
    processObserverCommand:
      resolveProcessObserverCommand(
        process.platform,
        process.execPath,
        process.argv[1]
      ) ?? undefined,
  })
  await broker.load()
  // A stale socket from a crashed broker would refuse binds; remove it.
  await rm(socketPath, { force: true })
  const { close } = await serveBroker(socketPath, async (method, params) => {
    switch (method) {
      case 'guardSeen':
        return broker.guardSeen({
          harness: String(params['harness'] ?? ''),
          sessionId: String(params['sessionId'] ?? ''),
          harnessVersion:
            typeof params['harnessVersion'] === 'string'
              ? params['harnessVersion']
              : null,
          hookDigest:
            typeof params['hookDigest'] === 'string'
              ? params['hookDigest']
              : null,
        })
      case 'check':
        return broker.check({
          harness: String(params['harness'] ?? ''),
          sessionId: String(params['sessionId'] ?? ''),
          agentId:
            typeof params['agentId'] === 'string' ? params['agentId'] : null,
          tool: typeof params['tool'] === 'string' ? params['tool'] : null,
          toolUseId:
            typeof params['toolUseId'] === 'string'
              ? params['toolUseId']
              : null,
          toolClass: String(params['toolClass'] ?? 'mutating'),
        })
      case 'heal':
        return broker.heal({
          harness: String(params['harness'] ?? ''),
          sessionId: String(params['sessionId'] ?? ''),
          agentId:
            typeof params['agentId'] === 'string' ? params['agentId'] : null,
          tool: typeof params['tool'] === 'string' ? params['tool'] : null,
          toolUseId:
            typeof params['toolUseId'] === 'string'
              ? params['toolUseId']
              : null,
          toolClass: String(params['toolClass'] ?? 'mutating'),
        })
      case 'todos': {
        const extraction = params['extraction']
        if (
          typeof extraction !== 'object' ||
          extraction === null ||
          typeof (extraction as { kind?: unknown }).kind !== 'string'
        )
          throw new Error('malformed todo extraction')
        return broker.mirrorTodos({
          harness: String(params['harness'] ?? ''),
          sessionId: String(params['sessionId'] ?? ''),
          extraction: extraction as Parameters<
            typeof broker.mirrorTodos
          >[0]['extraction'],
        })
      }
      case 'attach': {
        return broker.attach({
          harness: String(params['harness'] ?? ''),
          sessionId: String(params['sessionId'] ?? ''),
          transcriptPath:
            typeof params['transcriptPath'] === 'string'
              ? params['transcriptPath']
              : null,
          reporterPid:
            typeof params['reporterPid'] === 'number'
              ? params['reporterPid']
              : null,
          harnessVersion:
            typeof params['harnessVersion'] === 'string'
              ? params['harnessVersion']
              : null,
          executionId:
            typeof params['executionId'] === 'string'
              ? params['executionId']
              : null,
          delegationToken:
            typeof params['delegationToken'] === 'string'
              ? params['delegationToken']
              : null,
        })
      }
      case 'evidence': {
        const items = params['evidence']
        if (!Array.isArray(items)) throw new Error('malformed evidence batch')
        return broker.submitEvidence(
          items.map((item) => {
            const record = item as Record<string, unknown>
            const toolClass = record['toolClass']
            if (
              typeof record['sessionId'] !== 'string' ||
              typeof record['tool'] !== 'string' ||
              (toolClass !== 'mutating' &&
                toolClass !== 'spawn' &&
                toolClass !== 'read-only' &&
                toolClass !== 'control-plane') ||
              typeof record['startedAt'] !== 'number'
            )
              throw new Error('malformed tool evidence')
            return {
              sessionId: record['sessionId'],
              agentId:
                typeof record['agentId'] === 'string'
                  ? record['agentId']
                  : null,
              toolUseId:
                typeof record['toolUseId'] === 'string'
                  ? record['toolUseId']
                  : null,
              tool: record['tool'],
              toolClass,
              startedAt: record['startedAt'],
              argsHash:
                typeof record['argsHash'] === 'string'
                  ? record['argsHash']
                  : null,
            }
          })
        )
      }
      case 'status':
        return broker.status()
      case 'acknowledge':
        return {
          acknowledged: await broker.acknowledgeBypass(
            String(params['executionId'] ?? '')
          ),
        }
      case 'admission':
        return {
          admission: await broker.admissionForExecution(
            String(params['executionId'] ?? '')
          ),
        }
      default:
        throw new Error(`unknown broker method: ${method}`)
    }
  })
  const shutdown = () => {
    void broker.shutdown().finally(() => close().finally(() => process.exit(0)))
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  process.stdout.write(`876-broker listening on ${socketPath}\n`)
}

async function observe() {
  const rawPid = process.argv[3]
  const pid = Number(rawPid)
  const startedAt = process.env['PROJECTS_HOST_STARTED_AT']
  const comm = process.env['PROJECTS_HOST_COMM']
  const hostIdentity = process.env['PROJECTS_HOST_IDENTITY']
  const credential = process.env['PROJECTS_OBSERVER_CREDENTIAL']
  const apiUrl = process.env['PROJECTS_API_URL']
  const organizationId = process.env['PROJECTS_ORGANIZATION_ID']
  const externalSessionId = process.env['PROJECTS_EXTERNAL_SESSION_ID']
  const executionId = process.env['PROJECTS_EXECUTION_ID']
  const harnessSessionId = process.env['PROJECTS_HARNESS_SESSION_ID']
  const harnessKey = process.env['PROJECTS_HARNESS_KEY']
  const observerIncarnation = process.env['PROJECTS_OBSERVER_INCARNATION']
  const guardEvidencePath = process.env['PROJECTS_GUARD_EVIDENCE_PATH']
  const capabilityRevision = Number(process.env['PROJECTS_CAPABILITY_REVISION'])
  if (
    !Number.isSafeInteger(pid) ||
    pid <= 1 ||
    !startedAt ||
    !comm ||
    !hostIdentity ||
    !credential ||
    !apiUrl ||
    !organizationId ||
    !externalSessionId ||
    !executionId ||
    !harnessSessionId ||
    !harnessKey ||
    !observerIncarnation ||
    !guardEvidencePath ||
    !Number.isSafeInteger(capabilityRevision)
  )
    throw new Error('process observer identity or transport missing')
  const lifetime = new AbortController()
  process.once('SIGINT', () => lifetime.abort())
  process.once('SIGTERM', () => lifetime.abort())
  let lastRevision = 0
  await observeHarnessProcess(
    { pid, startedAt, comm },
    lifetime.signal,
    async (processAlive) => {
      const guard = runtimeAdmissionEvidenceSchema
        .pick({
          guardGeneration: true,
          guardHelloSeen: true,
          guardPreToolSeen: true,
          guardBypassDetected: true,
          hookState: true,
        })
        .parse(JSON.parse(await readFile(guardEvidencePath, 'utf8')))
      lastRevision = Math.max(Date.now(), lastRevision + 1)
      const admissionEvidence = runtimeAdmissionEvidenceSchema.parse({
        executionId,
        harnessSessionId,
        nativeSessionId: externalSessionId,
        hostIdentity,
        observerIncarnation,
        revision: lastRevision,
        harnessVersion: process.env['PROJECTS_HARNESS_VERSION'] ?? null,
        processAlive,
        capabilityRevision,
        ...guard,
      })
      const response = await fetch(
        `${apiUrl}/v1/organizations/${encodeURIComponent(organizationId)}/runtime/observers/heartbeat`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${credential}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            admissionEvidence,
          }),
          signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(5000)]),
        }
      )
      if (!response.ok)
        throw new Error(`process observer heartbeat failed: ${response.status}`)
    }
  )
}

async function main() {
  const [command] = process.argv.slice(2)
  const socketPath =
    flag('--socket') ||
    process.env['PROJECTS_BROKER_SOCKET']?.trim() ||
    brokerSocketPath()
  if (command === 'serve') {
    await serve()
    return
  }
  if (command === 'observe') {
    await observe()
    return
  }
  if (command === 'status') {
    const status = await brokerCall(socketPath, 'status')
    process.stdout.write(`${JSON.stringify(status, null, 2)}\n`)
    return
  }
  if (command === 'admission') {
    // Informational readout for git hooks: never fails, prints unknown
    // when the daemon is unreachable so hooks stamp honestly.
    const executionId = flag('--execution') ?? ''
    try {
      const result = (await brokerCall(socketPath, 'admission', {
        executionId,
      })) as { admission?: unknown }
      process.stdout.write(
        `${typeof result.admission === 'string' ? result.admission : 'unknown'}\n`
      )
    } catch {
      process.stdout.write('unknown(broker-unreachable)\n')
    }
    return
  }
  if (command === 'bind') {
    const raw = flag('--binding-json')
    if (!raw) {
      process.stderr.write(
        'Usage: 876-broker bind --binding-json <json> [--credential <token>] [--data-dir <dir>]\n'
      )
      process.exitCode = 2
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      process.stderr.write('876-broker bind: binding is not valid JSON.\n')
      process.exitCode = 2
      return
    }
    let binding: StoredBinding
    try {
      binding = parseBinding(parsed)
    } catch {
      process.stderr.write('876-broker bind: binding failed validation.\n')
      process.exitCode = 2
      return
    }
    const dataDir = flag('--data-dir') ?? brokerDataDir()
    const previous = await loadBindings(dataDir)
    for (const old of previous.values()) {
      if (
        old.nativeSessionId === binding.nativeSessionId ||
        old.executionId === binding.executionId
      ) {
        await deleteObserverCredential(dataDir, old.observerId)
        if (old.nativeSessionId !== binding.nativeSessionId)
          await deleteBinding(dataDir, old.nativeSessionId)
      }
    }
    await saveBinding(dataDir, binding)
    const credential = flag('--credential')
    if (credential)
      await saveObserverCredential(dataDir, binding.observerId, credential)
    process.stdout.write(
      `${JSON.stringify({ bound: binding.nativeSessionId, executionId: binding.executionId })}\n`
    )
    return
  }
  if (command === 'acknowledge') {
    const executionId = flag('--execution')
    const reason = flag('--reason')
    if (!executionId || !reason) {
      process.stderr.write(
        'Usage: 876-broker acknowledge --execution <id> --reason <text>\n'
      )
      process.exitCode = 2
      return
    }
    const result = (await brokerCall(socketPath, 'acknowledge', {
      executionId,
    })) as { acknowledged?: boolean }
    process.stdout.write(
      result.acknowledged
        ? `revocation cleared for ${executionId} (${reason})\n`
        : `no revocation recorded for ${executionId}\n`
    )
    return
  }
  process.stderr.write(
    'Usage: 876-broker <serve|status|admission|acknowledge|bind>\n'
  )
  process.exitCode = 2
}

void main().catch((error) => {
  process.stderr.write(
    `876-broker failed: ${error instanceof Error ? error.message : 'unknown'}\n`
  )
  process.exitCode = 1
})

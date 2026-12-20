import { describeApiError } from '../api-error.js'
import type { RexClient } from '../runtimes/rex-client.js'
import { type RexLaunch } from '../runtimes/rex-runner.js'
import type { DelegationApi } from './delegations.js'
import { readMachineId } from './machine.js'
import { closeEarlierAttempts } from './resume-launch.js'

export type RexAttemptResult = {
  attemptNumber: number
  label: string
  blockRef: string
  pid: number | null
}

export async function launchRexAttempt(input: {
  api: DelegationApi
  client: RexClient
  runInRex: (launch: RexLaunch, client: RexClient) => Promise<{ blockRef: string; pid: number | null }>
  homeDir: string
  sessionId: string
  attemptNumber: number
  launch: RexLaunch
  deadlineAt?: string
}): Promise<RexAttemptResult> {
  const { api, client, runInRex, homeDir, sessionId, attemptNumber, launch, deadlineAt } = input
  const label = `${sessionId}#${attemptNumber}`
  await closeEarlierAttempts(client, sessionId, attemptNumber)
  let started: { blockRef: string; pid: number | null }
  try {
    started = await runInRex({ ...launch, label }, client)
  } catch (error) {
    await api.projects.delivery.delegation
      .runtimeUpdate(api.organizationId, sessionId, {
        provider: 'rex',
        authority: 'projects',
        runtimeStatus: 'startup_failed',
        terminationReason: `Attempt ${attemptNumber} did not start: ${
          error instanceof Error ? error.message : String(error)
        }`.slice(0, 1000),
        metadata: {
          rexAttempt: attemptNumber,
          ...(deadlineAt ? { deadlineAt } : {}),
        },
      })
      .catch(() => null)
    throw error
  }
  const machineId = await readMachineId(homeDir).catch(() => null)
  const updated = await api.projects.delivery.delegation.runtimeUpdate(
    api.organizationId,
    sessionId,
    {
      provider: 'rex',
      authority: 'projects',
      runtimeStatus: 'running',
      threadRef: started.blockRef,
      ...(started.pid ? { pid: started.pid } : {}),
      ...(machineId ? { machineId } : {}),
      metadata: {
        rexRef: started.blockRef,
        rexAttempt: attemptNumber,
        ...(deadlineAt ? { deadlineAt } : {}),
      },
    }
  )
  if (updated.error || !updated.data)
    throw new Error(
      updated.error ? describeApiError(updated.error) : 'runtime update failed'
    )
  return { attemptNumber, label, ...started }
}

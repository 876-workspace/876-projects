import { z } from 'zod'
import { operationLockSchema } from '../types/operation-locks.js'
import { request } from '../request.js'
import type { RequestOptions } from '../types.js'
import type { Runtime } from '../runtime.js'
import {
  fleetAccountListSchema,
  fleetStatusSchema,
  collectionLeaseSchema,
  machineCommandSchema,
  machineEnrollmentSchema,
  machineHeartbeatResponseSchema,
  machineOpenSessionsResponseSchema,
  machineSchema,
  machineSessionStatesResponseSchema,
  type CleanupReport,
  type CollectionLeaseRequest,
  type EnrollMachine,
  type MachineCommandRequest,
  type MachineHeartbeat,
  type MachineSessionsQuery,
  type MachineSessionStates,
} from '../machines.js'
import {
  claimResultSchema,
  executionBoardSchema,
  executionBoardReleaseQueuesSchema,
  releaseQueueResultSchema,
  type ReleaseQueueClaim,
  type ReleaseQueueLease,
  type ReleaseQueueEnqueue,
  type ReleaseQueueFinish,
  executionRequestSchema,
  type AcknowledgeExecutionRequest,
  type ClaimExecutionRequest,
  type FinishExecutionRequest,
  type MoveExecutionRequest,
  type PostExecutionRequest,
  type ReleaseExecutionRequest,
} from '../execution-requests.js'
import {
  ackDaemonCommandResponseSchema,
  daemonCommandListSchema,
  daemonCommandSchema,
  type AckDaemonCommandInput,
  type ReportDaemonCommandResultInput,
  type SubmitDelegateStartInput,
  relaunchExecutionResultSchema,
  type RelaunchExecutionInput,
  type SubmitHeavyJobInput,
} from '../daemon-commands.js'

export function createFleetResource(
  runtime: Runtime,
  base: (organizationId: string) => string
) {
  const release = (
    organizationId: string,
    repositoryId: string,
    action: string
  ) =>
    `${base(organizationId)}/release-queues/${encodeURIComponent(repositoryId)}/${action}`
  return {
    releaseQueues(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/release-queues`,
          signal: options.signal,
        },
        executionBoardReleaseQueuesSchema
      )
    },
    claimRelease(
      organizationId: string,
      repositoryId: string,
      body: ReleaseQueueClaim,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: release(organizationId, repositoryId, 'claim'),
          body,
          signal: options.signal,
        },
        operationLockSchema
      )
    },
    renewRelease(
      organizationId: string,
      repositoryId: string,
      body: ReleaseQueueLease,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: release(organizationId, repositoryId, 'renew'),
          body,
          signal: options.signal,
        },
        operationLockSchema
      )
    },
    releaseClaim(
      organizationId: string,
      repositoryId: string,
      body: ReleaseQueueLease,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: release(organizationId, repositoryId, 'release'),
          body,
          signal: options.signal,
        },
        z.object({ released: z.literal(true) })
      )
    },
    enqueueReleaseMerges(
      organizationId: string,
      repositoryId: string,
      body: ReleaseQueueEnqueue,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: release(organizationId, repositoryId, 'enqueue'),
          body,
          signal: options.signal,
        },
        releaseQueueResultSchema
      )
    },
    finishRelease(
      organizationId: string,
      repositoryId: string,
      body: ReleaseQueueFinish,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: release(organizationId, repositoryId, 'finish'),
          body,
          signal: options.signal,
        },
        releaseQueueResultSchema
      )
    },
    retrieve(
      organizationId: string,
      query: RequestOptions & {
        machine?: string
        /** Also list accounts the owner has disabled. */
        includeDisabled?: boolean
      } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/fleet`,
          query: {
            ...(query.machine ? { machine: query.machine } : {}),
            ...(query.includeDisabled ? { includeDisabled: 'true' } : {}),
          },
          signal: query.signal,
        },
        fleetStatusSchema
      )
    },
    /** The accounts `retrieve` returns, without machines, agents or locks. */
    accounts(
      organizationId: string,
      query: RequestOptions & {
        /** Also list accounts the owner has disabled. */
        includeDisabled?: boolean
      } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/fleet/accounts`,
          query: query.includeDisabled ? { includeDisabled: 'true' } : {},
          signal: query.signal,
        },
        fleetAccountListSchema
      )
    },
  }
}

export function createMachinesResource(
  runtime: Runtime,
  base: (organizationId: string) => string
) {
  return {
    enroll(
      organizationId: string,
      input: EnrollMachine,
      options: RequestOptions & { machineCredential?: string } = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/enroll`,
          body: input,
          signal: options.signal,
          headers: options.machineCredential
            ? { 'x-876-machine-token': options.machineCredential }
            : undefined,
        },
        machineEnrollmentSchema
      )
    },
    /** Posts an execution request for this machine; posting a key again returns the live request. */
    postExecutionRequest(
      organizationId: string,
      machine: string,
      credential: string,
      input: PostExecutionRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/execution-requests`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        executionRequestSchema
      )
    },
    /** One claim round: the machine reports its state and takes at most one waiting request. */
    claimExecutionRequest(
      organizationId: string,
      machine: string,
      credential: string,
      input: ClaimExecutionRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/execution-requests/claim`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        claimResultSchema
      )
    },
    acknowledgeExecutionRequest(
      organizationId: string,
      machine: string,
      credential: string,
      key: string,
      input: AcknowledgeExecutionRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/execution-requests/${encodeURIComponent(key)}/acknowledge`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        z.object({ acknowledged: z.boolean() })
      )
    },
    releaseExecutionRequest(
      organizationId: string,
      machine: string,
      credential: string,
      key: string,
      input: ReleaseExecutionRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/execution-requests/${encodeURIComponent(key)}/release`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        z.object({ released: z.boolean() })
      )
    },
    finishExecutionRequest(
      organizationId: string,
      machine: string,
      credential: string,
      key: string,
      input: FinishExecutionRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/execution-requests/${encodeURIComponent(key)}/finish`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        z.object({ finished: z.boolean() })
      )
    },
    /** Every open execution request by machine, as the caller may see them. */
    executionBoard(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/execution-requests`,
          signal: options.signal,
        },
        executionBoardSchema
      )
    },
    cancelExecutionRequest(
      organizationId: string,
      key: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/execution-requests/${encodeURIComponent(key)}/cancel`,
          body: {},
          signal: options.signal,
        },
        executionRequestSchema
      )
    },
    /** `--move`: a waiting request goes to another machine or account in its route list. */
    moveExecutionRequest(
      organizationId: string,
      key: string,
      input: MoveExecutionRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/execution-requests/${encodeURIComponent(key)}/move`,
          body: input,
          signal: options.signal,
        },
        executionRequestSchema
      )
    },
    collectionLease(
      organizationId: string,
      machine: string,
      credential: string,
      input: CollectionLeaseRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/collection-lease`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        collectionLeaseSchema
      )
    },
    heartbeat(
      organizationId: string,
      machine: string,
      credential: string,
      input: MachineHeartbeat,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/heartbeat`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        machineHeartbeatResponseSchema
      )
    },
    /**
     * What the machine holds about its sessions; the answer says which of them
     * the server holds the same. Authorized by the machine credential.
     */
    sessionStates(
      organizationId: string,
      machine: string,
      credential: string,
      input: MachineSessionStates,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/session-states`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        machineSessionStatesResponseSchema
      )
    },
    /**
     * Open sessions bound to one machine, or with a query every session with a
     * native reference; authorized by the machine credential.
     */
    openSessions(
      organizationId: string,
      machine: string,
      credential: string,
      options: RequestOptions & { query?: MachineSessionsQuery } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/open-sessions`,
          ...(options.query ? { query: options.query } : {}),
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        machineOpenSessionsResponseSchema
      )
    },
    /** Asks a machine's daemon to run a cleanup pass or stop one process. */
    command(
      organizationId: string,
      machine: string,
      input: MachineCommandRequest,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/commands`,
          body: input,
          signal: options.signal,
        },
        machineCommandSchema
      )
    },
    /** The daemon's cleanup report; completes the command it answers. */
    cleanupReport(
      organizationId: string,
      machine: string,
      credential: string,
      report: CleanupReport,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/cleanup-report`,
          body: report,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        z.object({ recorded: z.boolean() })
      )
    },
    drain(
      organizationId: string,
      machine: string,
      draining: boolean,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/drain`,
          body: { draining },
          signal: options.signal,
        },
        machineSchema
      )
    },
    revoke(
      organizationId: string,
      machine: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/revoke`,
          body: {},
          signal: options.signal,
        },
        z.object({ revoked: z.boolean() })
      )
    },
    /**
     * Marks a machine's stuck agent bindings lost: bindings still marked
     * running with no heartbeat for 15 minutes and no process on the machine.
     */
    endStuckAgents(
      organizationId: string,
      machine: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/machines/${encodeURIComponent(machine)}/stuck-agents/end`,
          body: {},
          signal: options.signal,
        },
        z.object({ ended: z.number().int().nonnegative() })
      )
    },
  }
}

export function createDaemonCommandsResource(
  runtime: Runtime,
  base: (organizationId: string) => string
) {
  return {
    submitHeavyJob(
      organizationId: string,
      input: SubmitHeavyJobInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/daemon/commands`,
          body: { ...input, kind: 'heavy_job' },
          signal: options.signal,
        },
        daemonCommandSchema
      )
    },
    submitDelegateStart(
      organizationId: string,
      input: Omit<SubmitDelegateStartInput, 'kind'>,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/daemon/commands`,
          body: { ...input, kind: 'delegate_start' },
          signal: options.signal,
        },
        daemonCommandSchema
      )
    },
    /** Start a fresh attempt at an ended worker on the machine it first used. */
    relaunchExecution(
      organizationId: string,
      executionId: string,
      input: RelaunchExecutionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/executions/${encodeURIComponent(executionId)}/relaunch`,
          body: input,
          signal: options.signal,
        },
        relaunchExecutionResultSchema
      )
    },
    retrieve(
      organizationId: string,
      commandId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/daemon/commands/${encodeURIComponent(commandId)}`,
          signal: options.signal,
        },
        daemonCommandSchema
      )
    },
    listForMachine(
      organizationId: string,
      machineId: string,
      credential: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/daemon/commands`,
          query: { machineId },
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        daemonCommandListSchema
      )
    },
    ack(
      organizationId: string,
      commandId: string,
      credential: string,
      input: AckDaemonCommandInput = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/daemon/commands/${encodeURIComponent(commandId)}/ack`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        ackDaemonCommandResponseSchema
      )
    },
    reportResult(
      organizationId: string,
      commandId: string,
      credential: string,
      input: ReportDaemonCommandResultInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/daemon/commands/${encodeURIComponent(commandId)}/result`,
          body: input,
          signal: options.signal,
          headers: { 'x-876-machine-token': credential },
        },
        daemonCommandSchema
      )
    },
  }
}

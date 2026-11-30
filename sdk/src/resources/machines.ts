import { z } from 'zod'
import { request } from '../request.js'
import type { RequestOptions } from '../types.js'
import type { Runtime } from '../runtime.js'
import {
  fleetStatusSchema,
  collectionLeaseSchema,
  machineCommandSchema,
  machineEnrollmentSchema,
  machineHeartbeatResponseSchema,
  machineSchema,
  type CleanupReport,
  type CollectionLeaseRequest,
  type EnrollMachine,
  type MachineCommandRequest,
  type MachineHeartbeat,
} from '../machines.js'
import {
  ackDaemonCommandResponseSchema,
  daemonCommandListSchema,
  daemonCommandSchema,
  type AckDaemonCommandInput,
  type ReportDaemonCommandResultInput,
  type SubmitHeavyJobInput,
} from '../daemon-commands.js'

export function createFleetResource(
  runtime: Runtime,
  base: (organizationId: string) => string
) {
  return {
    retrieve(
      organizationId: string,
      query: RequestOptions & { machine?: string } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/fleet`,
          query: query.machine ? { machine: query.machine } : undefined,
          signal: query.signal,
        },
        fleetStatusSchema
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
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/daemon/commands`,
          query: { machineId },
          signal: options.signal,
        },
        daemonCommandListSchema
      )
    },
    ack(
      organizationId: string,
      commandId: string,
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
        },
        ackDaemonCommandResponseSchema
      )
    },
    reportResult(
      organizationId: string,
      commandId: string,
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
        },
        daemonCommandSchema
      )
    },
  }
}

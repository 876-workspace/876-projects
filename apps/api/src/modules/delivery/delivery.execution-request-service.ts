import { createHash } from 'node:crypto'
import type {
  AcknowledgeExecutionRequest,
  ClaimExecutionRequest,
  ClaimResult,
  ExecutionBoard,
  ExecutionRequest,
  FinishExecutionRequest,
  MoveExecutionRequest,
  PostExecutionRequest,
  ReleaseExecutionRequest,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { reconcileTenantIfDue } from '../agent-sessions/agent-session.service.js'
import * as requests from '../execution-requests/index.js'
import type { FleetViewer } from './delivery.fleet-access.js'
import * as repository from './delivery.machine-repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')

/** Resolves the tenant and checks the machine's credential; null means refused. */
async function authorizeMachine(
  organizationId: string,
  machineId: string,
  token: string | null
): Promise<ServiceResult<string>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (
    !token ||
    !(await repository.findMachineCredential(tenant.data.id, machineId, hash(token)))
  )
    return { data: null, error: getError('projects/forbidden') }
  return { data: tenant.data.id, error: null }
}

export async function postRequest(
  organizationId: string,
  machineId: string,
  token: string | null,
  body: PostExecutionRequest
): Promise<ServiceResult<ExecutionRequest>> {
  const tenant = await authorizeMachine(organizationId, machineId, token)
  if (tenant.error) return tenant
  return requests.postExecutionRequest(
    tenant.data,
    { ...body, machineId },
    nowUnixSeconds()
  )
}

export async function claim(
  organizationId: string,
  machineId: string,
  token: string | null,
  body: ClaimExecutionRequest
): Promise<ServiceResult<ClaimResult>> {
  const tenant = await authorizeMachine(organizationId, machineId, token)
  if (tenant.error) return tenant
  return {
    data: await requests.claimExecutionRequest(
      tenant.data,
      machineId,
      body,
      nowUnixSeconds()
    ),
    error: null,
  }
}

export async function acknowledge(
  organizationId: string,
  machineId: string,
  token: string | null,
  key: string,
  body: AcknowledgeExecutionRequest
): Promise<ServiceResult<{ acknowledged: boolean }>> {
  const tenant = await authorizeMachine(organizationId, machineId, token)
  if (tenant.error) return tenant
  return {
    data: await requests.acknowledgeExecutionRequest(
      tenant.data,
      machineId,
      key,
      body,
      nowUnixSeconds()
    ),
    error: null,
  }
}

export async function release(
  organizationId: string,
  machineId: string,
  token: string | null,
  key: string,
  body: ReleaseExecutionRequest
): Promise<ServiceResult<{ released: boolean }>> {
  const tenant = await authorizeMachine(organizationId, machineId, token)
  if (tenant.error) return tenant
  return {
    data: await requests.releaseExecutionRequest(
      tenant.data,
      machineId,
      key,
      body,
      nowUnixSeconds()
    ),
    error: null,
  }
}

export async function finish(
  organizationId: string,
  machineId: string,
  token: string | null,
  key: string,
  body: FinishExecutionRequest
): Promise<ServiceResult<{ finished: boolean }>> {
  const tenant = await authorizeMachine(organizationId, machineId, token)
  if (tenant.error) return tenant
  return {
    data: await requests.finishExecutionRequest(
      tenant.data,
      machineId,
      key,
      body,
      nowUnixSeconds()
    ),
    error: null,
  }
}

export async function cancel(
  organizationId: string,
  key: string
): Promise<ServiceResult<ExecutionRequest>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  return requests.cancelExecutionRequest(tenant.data.id, key, nowUnixSeconds())
}

export async function move(
  organizationId: string,
  key: string,
  body: MoveExecutionRequest
): Promise<ServiceResult<ExecutionRequest>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  return requests.moveExecutionRequest(tenant.data.id, key, body, nowUnixSeconds())
}

export async function board(
  organizationId: string,
  viewer: FleetViewer
): Promise<ServiceResult<ExecutionBoard>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  await reconcileTenantIfDue(tenant.data.id)
  return {
    data: await requests.executionBoard(tenant.data.id, viewer, nowUnixSeconds()),
    error: null,
  }
}

export async function listQueue(
  organizationId: string,
  viewer: FleetViewer
): Promise<ServiceResult<{ requests: ExecutionRequest[] }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  return {
    data: {
      requests: await requests.listExecutionRequests(
        tenant.data.id,
        viewer,
        nowUnixSeconds()
      ),
    },
    error: null,
  }
}

import { Request } from '../request'
import type { Runtime } from '../runtime'
import {
  ClientApprovalListSchema,
  ClientApprovalSchema,
  DeletedClientApprovalSchema,
} from '../types/client-approval.schema'
import type {
  ClientApproval,
  ClientApprovalCreateParams,
  ClientApprovalDecideParams,
  ClientApprovalList,
  ClientApprovalListParams,
  ClientApprovalUpdateParams,
  DeletedClientApproval,
  RequestOptions,
} from '../types'

const path = (base: string, id?: string) => (id ? `${base}/${encodeURIComponent(id)}` : base)

/** `billing.clientApprovals.*` — tenant-scoped customer time-approval packets. */
export function createBillingClientApprovalsResource(runtime: Runtime) {
  const base = '/api/v1/client-approvals'
  return {
    list(params: ClientApprovalListParams = {}, options?: RequestOptions) {
      return Request<ClientApprovalList>(
        runtime,
        { method: 'GET', path: base, query: params as Record<string, string | number | boolean | undefined>, signal: options?.signal },
        ClientApprovalListSchema
      )
    },
    create(params: ClientApprovalCreateParams, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'POST', path: base, body: params, signal: options?.signal },
        ClientApprovalSchema
      )
    },
    retrieve(id: string, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'GET', path: path(base, id), signal: options?.signal },
        ClientApprovalSchema
      )
    },
    update(id: string, params: ClientApprovalUpdateParams, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'PATCH', path: path(base, id), body: params, signal: options?.signal },
        ClientApprovalSchema
      )
    },
    del(id: string, options?: RequestOptions) {
      return Request<DeletedClientApproval>(
        runtime,
        { method: 'DELETE', path: path(base, id), signal: options?.signal },
        DeletedClientApprovalSchema
      )
    },
    submit(id: string, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'POST', path: `${path(base, id)}/submit`, signal: options?.signal },
        ClientApprovalSchema
      )
    },
    approve(id: string, params: ClientApprovalDecideParams = {}, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'POST', path: `${path(base, id)}/approve`, body: params, signal: options?.signal },
        ClientApprovalSchema
      )
    },
    reject(id: string, params: ClientApprovalDecideParams, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'POST', path: `${path(base, id)}/reject`, body: params, signal: options?.signal },
        ClientApprovalSchema
      )
    },
    recall(id: string, options?: RequestOptions) {
      return Request<ClientApproval>(
        runtime,
        { method: 'POST', path: `${path(base, id)}/recall`, signal: options?.signal },
        ClientApprovalSchema
      )
    },
  }
}

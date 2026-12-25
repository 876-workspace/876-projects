import {
  dashboardLayoutSchema,
  type LayoutSurface,
  type SaveDashboardLayout,
} from '../dashboard-layouts.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { ActorRequestOptions } from '../types.js'

/** Service callers name the acting person and the permissions they hold. */
export interface DashboardLayoutRequestOptions extends ActorRequestOptions {
  actorPermissions?: readonly string[]
}

function headers({
  actorUserId,
  actorPermissions,
}: DashboardLayoutRequestOptions) {
  return {
    ...(actorUserId ? { 'x-actor-user-id': actorUserId } : {}),
    ...(actorPermissions
      ? { 'x-actor-permissions': actorPermissions.join(',') }
      : {}),
  }
}

export function createDashboardLayoutsResource(runtime: Runtime) {
  const path = (organizationId: string, surface: LayoutSurface) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/dashboard-layouts/${surface}`
  const call = (
    method: 'GET' | 'PUT' | 'DELETE',
    organizationId: string,
    surface: LayoutSurface,
    options: DashboardLayoutRequestOptions,
    body?: SaveDashboardLayout
  ) =>
    request(
      runtime,
      {
        method,
        path: path(organizationId, surface),
        body,
        headers: headers(options),
        signal: options.signal,
      },
      dashboardLayoutSchema
    )
  return {
    /** The layout this person sees: their own, else the organization's. */
    retrieve(
      organizationId: string,
      surface: LayoutSurface,
      options: DashboardLayoutRequestOptions = {}
    ) {
      return call('GET', organizationId, surface, options)
    },
    save(
      organizationId: string,
      surface: LayoutSurface,
      input: SaveDashboardLayout,
      options: DashboardLayoutRequestOptions = {}
    ) {
      return call('PUT', organizationId, surface, options, input)
    },
    /** Removes the person's own layout, so the default applies again. */
    reset(
      organizationId: string,
      surface: LayoutSurface,
      options: DashboardLayoutRequestOptions = {}
    ) {
      return call('DELETE', organizationId, surface, options)
    },
  }
}

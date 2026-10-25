export interface HostContext {
  accessToken?: string
  organizationId?: string
  actorUserId?: string
  requestId?: string
}

export function contextHeaders(context: HostContext): Record<string, string> {
  return {
    ...(context.requestId ? { 'x-request-id': context.requestId } : {}),
    ...(context.accessToken
      ? { 'x-projects-user-token': context.accessToken }
      : {}),
    ...(context.organizationId
      ? { 'x-projects-organization-id': context.organizationId }
      : {}),
    ...(context.actorUserId
      ? { 'x-projects-actor-user-id': context.actorUserId }
      : {}),
  }
}

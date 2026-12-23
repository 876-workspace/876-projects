import type { AccessContext } from '@876/projects/shared/core/access/index'

export type ProjectsAccessContextResult =
  | { status: 'ok'; context: AccessContext }
  | { status: 'unavailable'; code: string }

export type ApiContext =
  | { response: Response; orgId?: undefined; userId?: undefined }
  | { response: null; orgId: string; userId: string }

/** `ApiContext` plus whether each reported module is available. */
export type ApiAccess<Reported extends string = never> =
  | Extract<ApiContext, { response: Response }>
  | (Extract<ApiContext, { response: null }> &
      ([Reported] extends [never]
        ? unknown
        : { modules: Record<Reported, boolean> }))

export type CrmAccessViewer = {
  membershipId: string
  userId: string
  permissions: string[]
  canReadMembers: boolean
  canManageAppAccess: boolean
  canInviteMembers?: boolean
  canManageMembers?: boolean
}

export type CrmAccessResult =
  | { status: 'ok'; viewer: CrmAccessViewer }
  | { status: 'unavailable'; code: string }

export type PortalAccess = {
  orgId: string
  userId: string
}

export type OnboardingCompletion = {
  object: 'onboarding_completion'
  organization_id: string
  access_status: 'active'
}

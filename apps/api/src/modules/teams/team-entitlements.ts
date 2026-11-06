import { providers } from '../../providers/index.js'
import type { TeamEntitlementResolver } from '@876/projects/providers'

export const unavailableTeamEntitlements: TeamEntitlementResolver = async () =>
  null

export const resolveTeamEntitlements: TeamEntitlementResolver = (
  organizationId
) => providers.entitlements.resolveTeamEntitlements(organizationId)

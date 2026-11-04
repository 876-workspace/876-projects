import type { EntitlementsProvider } from '@876/projects/providers'
import { localIdentityRepository as repository } from '../identity/local.repository.js'

/** Local entitlement records stay owned by the existing local identity tables. */
export const entitlementsLocal: EntitlementsProvider = {
  async resolveModules(organizationId) {
    if (!(await repository.organization(organizationId))?.active) return []
    return (await repository.modules(organizationId)).map((row) => row.key)
  },
  async resolveTeamEntitlements(organizationId) {
    if (!(await repository.organization(organizationId))?.active) return null
    return {
      maxTeams: null,
      maxHierarchyDepth: null,
      privateTeams: true,
      groupSync: false,
      perTeamPolicy: true,
      privateTeamspaces: true,
    }
  },
}

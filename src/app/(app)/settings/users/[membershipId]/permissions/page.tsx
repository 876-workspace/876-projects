import {
  PermissionMatrix,
  matrixModulesFromCatalog,
} from '@/components/access/permission-matrix'
import { appPermissionCatalogs } from '@876/projects/shared/core/access/catalogs'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { loadMemberAppMemberships } from '../../_data.js'

export default async function MemberPermissionsPage({
  params,
}: {
  params: Promise<{ membershipId: string }>
}) {
  const { membershipId } = await params
  const context = await requireProjectsContext()
  const result = await loadMemberAppMemberships(context.orgId, membershipId)

  if (result.error)
    return (
      <ProjectsNotice
        title="Permissions could not be loaded"
        description={result.error.message}
      />
    )

  return (
    <div className="flex flex-col gap-6">
      {result.memberships
        .filter((membership) => membership.entitled)
        .map((membership) => {
          const catalog = appPermissionCatalogs[membership.app_slug]
          return (
            <ProjectsCard
              key={membership.app_id}
              className="flex flex-col gap-3"
            >
              <ProjectsSectionHeading
                title={membership.app_name}
                detail={membership.app_role?.name ?? 'No access'}
              />
              {catalog ? (
                <PermissionMatrix
                  modules={matrixModulesFromCatalog(catalog)}
                  held={membership.effective_permissions}
                />
              ) : (
                <p className="text-fg-muted text-small">
                  Permission details are not available for this app.
                </p>
              )}
            </ProjectsCard>
          )
        })}
    </div>
  )
}

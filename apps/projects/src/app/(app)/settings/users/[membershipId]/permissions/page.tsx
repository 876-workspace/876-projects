import {
  PermissionMatrix,
  matrixModulesFromCatalog,
} from '@876/access-ui/permission-matrix'
import { appPermissionCatalogs } from '@876/core/access/catalogs'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { loadMemberAppMemberships } from '../../_data'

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
            <section
              key={membership.app_id}
              aria-label={`${membership.app_name} permissions`}
              className="flex flex-col gap-3"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-fg text-[13px] font-medium">
                  {membership.app_name}
                </h3>
                <span className="text-fg-muted text-[11.5px]">
                  {membership.app_role?.name ?? 'No access'}
                </span>
              </div>
              {catalog ? (
                <PermissionMatrix
                  modules={matrixModulesFromCatalog(catalog)}
                  held={membership.effective_permissions}
                />
              ) : (
                <p className="text-fg-muted text-[12.5px]">
                  Permission details are not available for this app.
                </p>
              )}
            </section>
          )
        })}
    </div>
  )
}

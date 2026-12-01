import {
  PermissionMatrix,
  matrixModulesFromCatalog,
} from '@/components/access/permission-matrix'
import { appPermissionCatalogs } from '@876/projects/shared/core/access/catalogs'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'

import { loadMemberAppMemberships } from '../../_data.js'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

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
      <Callout
        tone="negative"
        role="alert"
        label="Permissions could not be loaded"
      >
        {result.error.message}
      </Callout>
    )

  return (
    <div className="flex flex-col gap-6">
      {result.memberships
        .filter((membership) => membership.entitled)
        .map((membership) => {
          const catalog = appPermissionCatalogs[membership.app_slug]
          return (
            <Card key={membership.app_id}>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>
                  {membership.app_name}
                </CardTitle>
                <CardDescription>
                  {membership.app_role?.name ?? 'No access'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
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
              </CardContent>
            </Card>
          )
        })}
    </div>
  )
}

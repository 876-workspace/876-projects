import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { PageTitle } from '@/design-system/layout/page'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { DocsPolicyForm } from '@/features/docs/settings/docs-policy-form'

export const metadata = { title: 'Documentation' }

export default async function DocumentationSettingsPage() {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'settings.view',
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.docs.policy.retrieveOrganization(orgId)

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Documentation</PageTitle>
          <p className="sr-only">
            Defaults for every project and the floor projects may not go below.
            Projects can only make these stricter.
          </p>
        </PageHeader.Title>
      </PageHeader.Root>
      {result.error || !result.data ? (
        <Callout
          tone="negative"
          role="alert"
          label="Documentation settings could not be loaded"
        >
          {result.error?.message ?? 'Try again in a moment.'}
        </Callout>
      ) : (
        <DocsPolicyForm
          endpoint="/api/docs-policy"
          record={result.data}
          effective={null}
          floor={null}
          canEdit={canAccess(access, 'settings.edit')}
          scopeLabel="organization"
        />
      )}
    </div>
  )
}

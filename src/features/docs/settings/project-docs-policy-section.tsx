import { Callout } from '@/design-system/data/callout'
import { SectionHeading } from '@/components/patterns/section'
import { projects } from '@/lib/clients/projects'
import { DocsPolicyForm } from './docs-policy-form'

/** Project, Settings, Documentation: inherited values show their source (D08). */
export async function ProjectDocsPolicySection({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const [record, effective] = await Promise.all([
    projects.docs.policy.retrieve(orgId, projectId),
    projects.docs.policy.effective(orgId, projectId),
  ])
  return (
    <section className="mt-8 flex flex-col gap-4">
      <SectionHeading title="Documentation" />
      {record.error || !record.data || effective.error || !effective.data ? (
        <Callout
          tone="negative"
          role="alert"
          label="Documentation settings could not be loaded"
        >
          {record.error?.message ??
            effective.error?.message ??
            'Try again in a moment.'}
        </Callout>
      ) : (
        <DocsPolicyForm
          endpoint={`/api/projects/${encodeURIComponent(projectId)}/docs/policy`}
          record={record.data}
          effective={effective.data}
          floor={effective.data.floor}
          canEdit={canEdit}
          scopeLabel="project"
        />
      )}
    </section>
  )
}

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function DocsSources({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const result = await projects.software.sources(orgId, projectId)
  if (result.error)
    return (
      <ProjectsNotice
        title="Source observations unavailable"
        description={result.error.message}
      />
    )
  if (!result.data.length) return null
  return (
    <section className="border-line rounded-md border p-4">
      <h2 className="font-medium">Capabilities and sources</h2>
      <p className="text-fg-muted mt-1 text-[13px]">
        Observed capabilities compose this Project’s documentation. Confirmed
        manual category choices take precedence.
      </p>
      {result.data.map(({ source, detection }) => (
        <details key={source.id} className="mt-4">
          <summary className="cursor-pointer">
            {source.packageIdentity ?? source.rootPath ?? 'Local workspace'}
          </summary>
          <p className="mt-2 text-[13px]">
            {[
              ...new Set(detection.capabilities.map((item) => item.capability)),
            ].join(' · ') || 'No capabilities detected yet'}
          </p>
          <pre className="mt-2 overflow-auto text-[12px] whitespace-pre-wrap">
            {JSON.stringify({ source, detection }, null, 2)}
          </pre>
        </details>
      ))}
    </section>
  )
}

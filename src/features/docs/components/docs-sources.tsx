import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="Source observations unavailable"
      >
        {result.error.message}
      </Callout>
    )
  if (!result.data.length) return null
  return (
    <section className="border-line rounded-md border p-4">
      <h2 className="font-medium">Capabilities and sources</h2>
      <p className="text-fg-muted text-small mt-1">
        Observed capabilities compose this Project’s documentation. Confirmed
        manual category choices take precedence.
      </p>
      {result.data.map(({ source, detection }) => (
        <details key={source.id} className="mt-4">
          <summary className="cursor-pointer">
            {source.packageIdentity ?? source.rootPath ?? 'Local workspace'}
          </summary>
          <p className="text-small mt-2">
            {[
              ...new Set(detection.capabilities.map((item) => item.capability)),
            ].join(' · ') || 'No capabilities detected yet'}
          </p>
          <pre className="text-caption mt-2 overflow-auto whitespace-pre-wrap">
            {JSON.stringify({ source, detection }, null, 2)}
          </pre>
        </details>
      ))}
    </section>
  )
}

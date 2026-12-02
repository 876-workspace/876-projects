import 'server-only'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function AuthorizationEvidenceData({
  orgId,
  issueId,
  sessionIds,
}: {
  orgId: string
  issueId: string
  sessionIds: string[]
}) {
  const results = await Promise.all(
    sessionIds
      .slice(0, 5)
      .map((sessionId) =>
        projects.delivery.sessions.currentAuthorization(
          orgId,
          sessionId,
          issueId
        )
      )
  )
  return (
    <section className="mt-6 flex flex-col gap-3">
      {results.map((result, index) => {
        if (result.error)
          return (
            <Callout
              tone="warning"
              role="status"
              label="Authorization evidence could not be loaded"
              key={sessionIds[index]}
            >
              {result.error.message}
            </Callout>
          )
        if (result.data.events.length === 0) return null
        return (
          <details key={result.data.sessionId}>
            <summary className="text-fg-muted cursor-pointer text-sm">
              Authorization evidence · {result.data.events.length} events
            </summary>
            <p className="text-sm">
              Granted:{' '}
              {result.data.permission.authorizedActions.join(', ') || 'none'}
              {' · '}Prohibited:{' '}
              {result.data.permission.prohibitions.join(', ') || 'none'}
            </p>
            <ul className="mt-2 flex flex-col gap-2">
              {result.data.events.map((event) => (
                <li key={event.id} className="text-sm">
                  <time>{new Date(event.at * 1000).toISOString()}</time>
                  <blockquote className="border-border border-l-2 pl-3">
                    {event.evidenceQuote}
                  </blockquote>
                </li>
              ))}
            </ul>
          </details>
        )
      })}
    </section>
  )
}

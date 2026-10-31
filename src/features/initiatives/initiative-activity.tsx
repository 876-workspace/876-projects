import type { InitiativeEvent, ResourcePin } from '@876/projects/contracts'

import { formatDateTime } from '@/features/projects/format-date'

const EVENT_TEXT: Record<string, string> = {
  created: 'created the Initiative',
  status_changed: 'changed the status',
  health_changed: 'changed the health',
  owner_changed: 'changed the owner',
  lead_team_changed: 'changed the lead Team',
  dates_changed: 'changed the dates',
  project_attached: 'attached a Project',
  project_detached: 'detached a Project',
  parent_changed: 'moved the Initiative',
  update_published: 'published an Update',
  archived: 'archived the Initiative',
  restored: 'restored the Initiative',
}

export function describeEvent(event: InitiativeEvent): string {
  const text = EVENT_TEXT[event.type] ?? event.type.replaceAll('_', ' ')
  return event.from || event.to
    ? `${text}${event.from ? ` from ${event.from}` : ''}${event.to ? ` to ${event.to}` : ''}`
    : text
}

export function InitiativeResources({
  pins,
}: {
  pins: readonly ResourcePin[]
}) {
  return (
    <section aria-label="Resources" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Resources</h2>
      {pins.length === 0 ? (
        <p className="text-fg-muted text-small">No resources are pinned.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {pins.map((pin) => (
            <li key={pin.id} className="text-small">
              {pin.url ? (
                <a
                  href={pin.url}
                  rel="noreferrer noopener"
                  target="_blank"
                  className="text-info hover:underline"
                >
                  {pin.title}
                </a>
              ) : (
                <span>{pin.title}</span>
              )}{' '}
              <span className="text-fg-muted text-caption">
                {pin.kind === 'internal' ? 'Internal record' : 'Link'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function InitiativeActivity({
  events,
  people,
}: {
  events: readonly InitiativeEvent[]
  people: Readonly<Record<string, string>>
}) {
  return (
    <section aria-label="Activity" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Activity</h2>
      {events.length === 0 ? (
        <p className="text-fg-muted text-small">No activity yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {events.map((event) => (
            <li key={event.id} className="text-small">
              <span className="text-fg font-medium">
                {event.actorType === 'user' && event.actorId
                  ? (people[event.actorId] ?? 'Former member')
                  : event.actorType === 'agent'
                    ? 'An agent'
                    : 'The system'}
              </span>{' '}
              {describeEvent(event)}{' '}
              <span className="text-fg-muted text-caption">
                {formatDateTime(event.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

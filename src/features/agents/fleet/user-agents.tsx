import { AgentPresenceCard } from '@/features/agents/agent-presence-card'
import type { UserGroup } from './group-by-user'
import { GroupPlace, UserGroupHeading } from './group-heading'

/** One person's live cards under one heading. Home and Agents both use it. */
export function UserAgents({
  user,
  now,
  onSelect,
}: {
  user: UserGroup
  now: number
  onSelect: (id: string) => void
}) {
  const places = user.projects.flatMap((project) =>
    project.machines.map((machine) => ({
      id: `${project.id} ${machine.id ?? 'none'}`,
      project: project.label,
      machine,
    }))
  )
  return (
    <section
      aria-label={`Agents of ${user.label}`}
      data-testid="user-group"
      className="space-y-4"
    >
      <UserGroupHeading
        label={user.label}
        avatar={user.avatar}
        running={user.running}
        stalled={user.stalled}
      >
        {places.length === 1 ? <GroupPlace {...places[0]!} /> : null}
      </UserGroupHeading>
      {places.map(({ id, project, machine }) => (
        <div key={id} className="space-y-1">
          {places.length > 1 ? (
            <h3>
              <GroupPlace project={project} machine={machine} />
            </h3>
          ) : null}
          <ul className="space-y-3">
            {machine.sessions.map((session) => (
              <AgentPresenceCard
                key={session.id}
                session={session}
                now={now}
                onSelect={onSelect}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

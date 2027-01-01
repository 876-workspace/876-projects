import { AgentPresenceCard } from '@/features/agents/agent-presence-card'
import type { UserGroup } from './group-by-user'
import { PersonCards } from './person-cards'

/** One person's sessions as cards, by project and machine. */
export function UserAgents({
  user,
  now,
  onSelect,
}: {
  user: UserGroup
  now: number
  onSelect: (id: string) => void
}) {
  return (
    <PersonCards
      label={user.label}
      avatar={user.avatar}
      running={user.running}
      stalled={user.stalled}
      places={user.projects.flatMap((project) =>
        project.machines.map((machine) => ({
          id: `${project.id} ${machine.id ?? 'none'}`,
          project: project.label,
          machine,
          cards: machine.sessions.map((session) => (
            <AgentPresenceCard
              key={session.id}
              session={session}
              now={now}
              onSelect={onSelect}
            />
          )),
        }))
      )}
    />
  )
}

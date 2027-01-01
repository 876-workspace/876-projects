import type { ReactNode } from 'react'

import type { MachineGroup } from './group-by-machine'
import { GroupPlace, UserGroupHeading } from './group-heading'

export type CardPlace = {
  id: string
  project: string | null
  /** Left out where the machine is not read. */
  machine?: Pick<MachineGroup, 'id' | 'label' | 'state'>
  /** The cards, as list items. */
  cards: ReactNode
}

const UNKNOWN_MACHINE = { id: null, label: '', state: null }

/** One person's live cards under one heading. Home and Agents both use it. */
export function PersonCards({
  label,
  avatar,
  running,
  stalled,
  places,
}: {
  label: string
  avatar: string | null
  running: number
  stalled: number
  places: CardPlace[]
}) {
  const place = ({ project, machine }: CardPlace) => (
    <GroupPlace project={project} machine={machine ?? UNKNOWN_MACHINE} />
  )
  return (
    <section
      aria-label={`Agents of ${label}`}
      data-testid="user-group"
      className="space-y-4"
    >
      <UserGroupHeading
        label={label}
        avatar={avatar}
        running={running}
        stalled={stalled}
      >
        {places.length === 1 ? place(places[0]!) : null}
      </UserGroupHeading>
      {places.map((entry) => (
        <div key={entry.id} className="space-y-1">
          {places.length > 1 ? <h3>{place(entry)}</h3> : null}
          <ul className="space-y-3">{entry.cards}</ul>
        </div>
      ))}
    </section>
  )
}

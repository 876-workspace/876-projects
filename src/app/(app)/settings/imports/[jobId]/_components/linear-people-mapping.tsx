'use client'

import type { LinearPerson } from '@876/projects/integration'
import { useState } from 'react'

import { importJobsClient } from '@/lib/client'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { Callout } from '@/design-system/data/callout'
import { NativeSelect } from '@/design-system/forms/native-select'

export type MappableMember = {
  userId: string
  name: string
  email: string | null
}

type Props = {
  jobId: string
  people: readonly LinearPerson[]
  members: readonly MappableMember[]
  /** Mapping is possible only before the commit. */
  editable: boolean
}

function matchLabel(person: LinearPerson): string {
  if (person.matchedBy === 'email') return 'Matched by verified email'
  if (person.matchedBy === 'manual') return 'Matched manually'
  return 'Historical attribution only'
}

/** Review step before commit: confirm or change which 876 member each Linear person is. */
export function LinearPeopleMapping({
  jobId,
  people,
  members,
  editable,
}: Props) {
  const [rows, setRows] = useState<readonly LinearPerson[]>(people)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function onChange(person: LinearPerson, value: string) {
    if (pendingId) return
    setPendingId(person.linearId)
    setError(null)
    const result = await importJobsClient.mapLinearPerson(
      jobId,
      person.linearId,
      value === '' ? null : value
    )
    setPendingId(null)
    if (result.error || !result.data) {
      setError(result.error?.message ?? 'The person could not be mapped.')
      return
    }
    setRows(result.data)
  }

  return (
    <ProjectsTableCard
      title="People"
      footer={`${rows.filter((row) => row.userId).length} of ${rows.length} matched`}
    >
      {error ? (
        <Callout tone="negative" role="alert" label="Mapping not saved">
          {error}
        </Callout>
      ) : null}
      <ProjectsTable
        caption="Linear people and their 876 members"
        columns={[
          { key: 'person', header: 'Linear person' },
          { key: 'member', header: '876 member' },
          { key: 'status', header: 'Status' },
        ]}
      >
        {rows.length === 0 ? (
          <ProjectsTableEmpty
            colSpan={3}
            title="No Linear people were fetched"
          />
        ) : (
          rows.map((person) => (
            <tr key={person.linearId}>
              <td className="text-small">
                <span className="text-fg block">
                  {person.name ?? person.linearId}
                </span>
                {person.email ? (
                  <span className="text-fg-muted text-caption block">
                    {person.email}
                  </span>
                ) : null}
              </td>
              <td>
                <NativeSelect
                  aria-label={`876 member for ${person.name ?? person.linearId}`}
                  value={person.userId ?? ''}
                  disabled={!editable || pendingId !== null}
                  onChange={(event) =>
                    void onChange(person, event.target.value)
                  }
                >
                  <option value="">
                    No match (historical attribution only)
                  </option>
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name}
                      {member.email ? ` · ${member.email}` : ''}
                    </option>
                  ))}
                </NativeSelect>
              </td>
              <td className="text-fg-muted text-small">{matchLabel(person)}</td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}

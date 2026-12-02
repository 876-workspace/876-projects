'use client'

import type { LinearPerson } from '@876/projects/integration'
import { useState } from 'react'

import { importJobsClient } from '@/lib/client'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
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
    <Card>
      <CardHeader>
        <CardTitle>People</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {error ? (
          <div className="px-card pb-3">
            <Callout tone="negative" role="alert" label="Mapping not saved">
              {error}
            </Callout>
          </div>
        ) : null}
        <Table>
          <TableCaption className="sr-only">
            Linear people and their 876 members
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Linear person</TableHead>
              <TableHead>876 member</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="text-fg-muted py-12 text-center"
                >
                  No Linear people were fetched
                </TableCell>
              </TableRow>
            ) : (
              rows.map((person) => (
                <TableRow key={person.linearId}>
                  <TableCell className="text-small">
                    <span className="text-fg block">
                      {person.name ?? person.linearId}
                    </span>
                    {person.email ? (
                      <span className="text-fg-muted text-caption block">
                        {person.email}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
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
                  </TableCell>
                  <TableCell className="text-fg-muted text-small">
                    {matchLabel(person)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="text-fg-muted text-caption border-t">
        {`${rows.filter((row) => row.userId).length} of ${rows.length} matched`}
      </CardFooter>
    </Card>
  )
}

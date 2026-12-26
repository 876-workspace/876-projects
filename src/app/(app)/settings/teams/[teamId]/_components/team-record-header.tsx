import { notFound } from 'next/navigation'

import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { RecordStepper } from '@/features/records/record-stepper'
import { TeamMark } from '@/features/records/team-mark'
import { loadTeam } from '@/lib/records/loaders'

/** The team's header, drawn by its layout. */
export async function TeamRecordHeader({
  orgId,
  teamId,
}: {
  orgId: string
  teamId: string
}) {
  const result = await loadTeam(orgId, teamId)
  // A team the caller may not open and a missing one look the same.
  if (result.error || !result.data) notFound()
  const team = result.data
  return (
    <>
      <RecordStepper
        recordId={team.id}
        basePath="/settings/teams"
        listLabel="Teams"
        noun="team"
      />
      <RecordDetail.Header
        media={<TeamMark name={team.name} size="lg" />}
        title={team.name}
        meta={[team.key]}
      />
    </>
  )
}

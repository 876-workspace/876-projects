import { notFound } from 'next/navigation'

import { SparklesIcon } from '@/components/ui/icons'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { RecordStepper } from '@/features/records/record-stepper'
import { loadInitiative } from '@/lib/records/loaders'

import { initiativeRecordActions } from './initiative-actions'
import {
  HEALTH_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  initiativeHealthTone,
} from './initiative-display'

/** The initiative's header, drawn by its layout. */
export async function InitiativeRecordHeader({
  orgId,
  initiativeId,
  canEdit,
}: {
  orgId: string
  initiativeId: string
  canEdit: boolean
}) {
  const result = await loadInitiative(orgId, initiativeId)
  if (result.error?.code === 'projects/initiative-not-found') notFound()
  // The page under this says why the initiative could not be read.
  if (result.error || !result.data) return null
  const initiative = result.data
  return (
    <>
      <RecordStepper
        recordId={initiative.id}
        basePath="/initiatives"
        listLabel="Initiatives"
        noun="initiative"
      />
      <RecordDetail.Header
        media={
          <IconTile tone="amber" variant="solid" size="xl">
            <SparklesIcon aria-hidden="true" />
          </IconTile>
        }
        title={initiative.name}
        status={
          initiative.archivedAt
            ? { label: 'Archived', tone: 'neutral' }
            : initiative.health === 'at-risk' ||
                initiative.health === 'off-track'
              ? {
                  label: HEALTH_LABEL[initiative.health],
                  tone: initiativeHealthTone(initiative.health),
                }
              : null
        }
        meta={[
          STATUS_LABEL[initiative.status],
          initiative.priority === 'none'
            ? null
            : PRIORITY_LABEL[initiative.priority],
        ]}
        actions={initiativeRecordActions({ id: initiative.id, canEdit })}
      />
    </>
  )
}

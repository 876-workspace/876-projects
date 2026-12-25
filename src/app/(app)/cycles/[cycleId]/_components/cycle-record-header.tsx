import { notFound } from 'next/navigation'

import { CycleHeader } from '@/features/projects/components/cycle-header'
import { RecordStepper } from '@/features/records/record-stepper'
import { loadCycle, loadProject } from '@/lib/records/loaders'

/** The cycle's header, drawn by its layout. */
export async function CycleRecordHeader({
  orgId,
  cycleId,
  canEdit,
}: {
  orgId: string
  cycleId: string
  canEdit: boolean
}) {
  const result = await loadCycle(orgId, cycleId)
  if (result.error?.code === 'projects/cycle-not-found') notFound()
  // The page under this says why the cycle could not be read.
  if (result.error || !result.data) return null
  const cycle = result.data
  const project = cycle.projectId
    ? await loadProject(orgId, cycle.projectId)
    : null
  return (
    <>
      <RecordStepper
        recordId={cycle.id}
        basePath="/cycles"
        listLabel="Cycles"
        noun="cycle"
      />
      <CycleHeader
        cycle={cycle}
        projectName={project?.data?.name ?? null}
        canEdit={canEdit}
      />
    </>
  )
}

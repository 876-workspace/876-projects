import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import type { ApprovalTarget } from '@/lib/client/approvals'
import { ApprovalPanel } from './approval-panel.js'

/** The approval of one Plan or Goal, read on the server. */
export async function ApprovalData({
  orgId,
  target,
  canEdit,
}: {
  orgId: string
  target: ApprovalTarget
  canEdit: boolean
}) {
  const result = await projects.delivery.approvals.state(orgId, target)
  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The approval could not be loaded"
      >
        {result.error?.message ?? 'Please try again.'}
      </Callout>
    )
  return <ApprovalPanel target={target} state={result.data} canEdit={canEdit} />
}

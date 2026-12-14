import Link from 'next/link'
import { projects } from '@/lib/clients/projects'

export async function MilestoneProvenance({
  orgId,
  goalId,
  projectId,
  canPromote = false,
}: {
  orgId: string
  goalId?: string
  projectId?: string
  canPromote?: boolean
}) {
  if (goalId) {
    const result = await projects.projects.getMilestonePromotion(orgId, goalId)
    const receipt = result.data?.receipt
    if (receipt)
      return (
        <p className="text-small">
          Created Project:{' '}
          <Link
            className="underline"
            href={`/projects/${encodeURIComponent(receipt.project.id)}`}
          >
            {receipt.project.name}
          </Link>
          .
          {canPromote ? (
            <>
              {' '}
              <Link
                className="underline"
                href={`/goals/${encodeURIComponent(goalId)}/promote`}
              >
                Review moves
              </Link>
            </>
          ) : null}
        </p>
      )
    return canPromote ? (
      <Link
        className="text-small underline"
        href={`/goals/${encodeURIComponent(goalId)}/promote`}
      >
        Create Project from milestone
      </Link>
    ) : null
  }
  if (!projectId) return null
  const result = await projects.projects.getMilestoneOrigin(orgId, projectId)
  const receipt = result.data?.receipt
  return receipt ? (
    <p className="text-small">
      Promoted from{' '}
      <Link
        className="underline"
        href={`/goals/${encodeURIComponent(receipt.sourceGoal.id)}`}
      >
        {receipt.sourceGoal.name}
      </Link>
      .
    </p>
  ) : null
}

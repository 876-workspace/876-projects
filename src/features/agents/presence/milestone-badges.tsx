import type { RunMilestone } from '@876/projects/contracts'
import { CheckIcon } from '@/components/ui/icons'
import { useNewEvidence } from './use-new-evidence'

const labels: Record<RunMilestone['kind'], string> = {
  'plan-posted': 'Plan posted',
  'worker-launched': 'Worker launched',
  'report-filed': 'Report filed',
  'verification-passed': 'Verification passed',
  'verification-failed': 'Verification failed',
  'pr-opened': 'PR opened',
  'pr-merged': 'PR merged',
  deployed: 'Deployed',
}

export function MilestoneBadges({
  milestones,
  runId,
}: {
  milestones: RunMilestone[]
  runId?: string
}) {
  const celebrated = milestones.filter(
    (m) => m.kind === 'pr-merged' || m.kind === 'verification-passed'
  )
  const fresh = useNewEvidence(
    celebrated.map((m) => `${m.kind}:${m.source.id}`)
  )
  if (!milestones.length) return null
  return (
    <ul aria-label="Earned milestones" className="flex flex-wrap gap-1.5">
      {milestones.map((milestone) => (
        <li
          key={`${milestone.kind}-${milestone.source.id}`}
          className={
            fresh.has(`${milestone.kind}:${milestone.source.id}`)
              ? 'live-delivery-celebrate'
              : undefined
          }
        >
          <a
            href={
              milestone.source.type === 'execution-report'
                ? `/reports/runs/${encodeURIComponent(milestone.source.id)}`
                : milestone.source.type === 'execution'
                  ? `/runs/executions/${encodeURIComponent(milestone.source.id)}`
                  : milestone.source.type === 'run-task' && runId
                    ? `/runs/${encodeURIComponent(runId)}?section=tasks#task-${encodeURIComponent(milestone.source.id)}`
                    : milestone.source.url
            }
            className="bg-surface-2 text-fg-muted hover:text-fg inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs underline-offset-2 hover:underline"
          >
            <CheckIcon aria-hidden className="text-good size-3 stroke-[3]" />
            {labels[milestone.kind]}
          </a>
        </li>
      ))}
    </ul>
  )
}

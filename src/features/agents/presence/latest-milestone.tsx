import type { RunMilestone } from '@876/projects/contracts'
import { cn } from '@/lib/utils'
import { useNewEvidence } from './use-new-evidence'

/** Launches and reports come by the dozen, so they never stand for the Run. */
const LABELS: Partial<Record<RunMilestone['kind'], string>> = {
  'plan-posted': 'Plan posted',
  'verification-passed': 'Verification passed',
  'verification-failed': 'Verification failed',
  'pr-opened': 'PR opened',
  'pr-merged': 'PR merged',
  deployed: 'Deployed',
}

function milestoneHref({ source }: RunMilestone, runId?: string): string {
  const id = encodeURIComponent(source.id)
  if (source.type === 'execution-report') return `/reports/runs/${id}`
  if (source.type === 'execution') return `/runs/executions/${id}`
  if (source.type === 'run-task' && runId)
    return `/runs/${encodeURIComponent(runId)}?section=tasks#task-${id}`
  return source.url
}

/** The newest recorded result of a Run, linked to its evidence. */
export function LatestMilestone({
  milestones,
  runId,
}: {
  milestones: RunMilestone[]
  runId?: string
}) {
  const latest = milestones
    .filter(({ kind }) => LABELS[kind])
    .reduce<RunMilestone | null>(
      (newest, entry) => (newest && newest.at > entry.at ? newest : entry),
      null
    )
  const key = latest ? `${latest.kind}:${latest.source.id}` : ''
  const fresh = useNewEvidence(
    latest?.kind === 'pr-merged' || latest?.kind === 'verification-passed'
      ? [key]
      : []
  )
  if (!latest) return null
  return (
    <span
      className={cn(
        'text-fg-muted inline-flex gap-1',
        fresh.has(key) && 'live-delivery-celebrate'
      )}
    >
      <span aria-hidden>·</span>
      <a
        data-testid="latest-milestone"
        href={milestoneHref(latest, runId)}
        className={cn(
          'focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2',
          latest.kind === 'verification-failed' && 'text-bad'
        )}
      >
        {LABELS[latest.kind]}
      </a>
    </span>
  )
}

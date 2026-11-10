import Link from 'next/link'
import type { Execution, RunTask } from '@876/projects/contracts'
import type { ExecutionReview, ReviewFinding } from '@876/projects/reviews'
import { StatusChip } from '@/design-system/data/status-dot'
import { VERDICT_LABEL, VERDICT_TONE, findingLabel } from './review-labels'

/** Attempts of one Brief with the latest review verdict of each. */
export function BriefAttempts({
  executions,
  reviews,
}: {
  executions: Execution[]
  reviews: ExecutionReview[] | null
}) {
  if (executions.length === 0) return null
  const attempts = [...executions].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  )
  return (
    <div className="mt-3 max-w-full overflow-x-auto">
      <table aria-label="Attempts" className="text-small w-full">
        <thead>
          <tr>
            <th className="text-left">Attempt</th>
            <th className="text-left">Execution</th>
            <th className="text-left">Review</th>
          </tr>
        </thead>
        <tbody>
          {attempts.map((execution, index) => {
            const latest = reviews
              ?.filter((review) => review.executionId === execution.id)
              .sort((a, b) => b.createdAt - a.createdAt)[0]
            return (
              <tr key={execution.id}>
                <td>{index + 1}</td>
                <td>
                  <Link
                    className="underline underline-offset-4"
                    href={`/runs/executions/${encodeURIComponent(execution.id)}#review`}
                  >
                    {execution.status}
                  </Link>
                </td>
                <td>
                  {reviews === null ? (
                    'Review unavailable'
                  ) : latest ? (
                    <StatusChip tone={VERDICT_TONE[latest.verdict]}>
                      {VERDICT_LABEL[latest.verdict]}
                    </StatusChip>
                  ) : (
                    'not reviewed'
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Correction tasks under the Brief they correct, with their finding labels. */
export function BriefCorrections({
  briefId,
  tasks,
  findings,
}: {
  briefId: string
  tasks: RunTask[]
  findings: ReviewFinding[]
}) {
  const corrections = tasks
    .filter((task) => task.taskClass === 'correction')
    .map((task) => ({
      task,
      findings: findings.filter(
        (finding) =>
          finding.briefId === briefId &&
          finding.remediations.some(
            (remediation) => remediation.correctionTaskId === task.id
          )
      ),
    }))
    .filter((correction) => correction.findings.length > 0)
  if (corrections.length === 0) return null
  return (
    <section aria-label="Corrections" className="mt-3">
      <h4 className="text-small font-medium">Corrections</h4>
      <ul className="flex flex-col gap-1">
        {corrections.map(({ task, findings: addressed }) => (
          <li key={task.id} className="text-small">
            <Link
              className="underline underline-offset-4"
              href={`/runs/corrections/${encodeURIComponent(task.id)}`}
            >
              {task.title}
            </Link>{' '}
            · {addressed.map((f) => findingLabel(f.position)).join(', ')} ·{' '}
            {task.status}
          </li>
        ))}
      </ul>
    </section>
  )
}

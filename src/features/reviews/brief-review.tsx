import Link from 'next/link'
import type { Execution, RunTask } from '@876/projects/contracts'
import type { ExecutionReview, ReviewFinding } from '@876/projects/reviews'
import { Badge } from '@/design-system/primitives/badge'
import { VERDICT_LABEL, VERDICT_TONE } from './review-labels'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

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
      <Table aria-label="Attempts">
        <TableHeader>
          <TableRow>
            <TableHead>Attempt</TableHead>
            <TableHead>Execution</TableHead>
            <TableHead>Review</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {attempts.map((execution, index) => {
            const latest = reviews
              ?.filter((review) => review.executionId === execution.id)
              .sort((a, b) => b.createdAt - a.createdAt)[0]
            return (
              <TableRow key={execution.id}>
                <TableCell className="whitespace-normal">{index + 1}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link
                    className="underline underline-offset-4"
                    href={`/runs/executions/${encodeURIComponent(execution.id)}#review`}
                  >
                    {execution.status}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-normal">
                  {reviews === null ? (
                    'Review unavailable'
                  ) : latest ? (
                    <Badge tone={VERDICT_TONE[latest.verdict]}>
                      {VERDICT_LABEL[latest.verdict]}
                    </Badge>
                  ) : (
                    'not reviewed'
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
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
            · {addressed.map((f) => f.label).join(', ')} · {task.status}
          </li>
        ))}
      </ul>
    </section>
  )
}

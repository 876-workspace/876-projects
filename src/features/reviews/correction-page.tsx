import Link from 'next/link'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { Markdown } from '@/components/ui/components/markdown'
import { ExecutionAttribution } from '@/features/delivery/components/execution-attribution'
import { projects } from '@/lib/clients/projects'
import { StatusChip } from '@/design-system/data/status-dot'
import {
  FINDING_STATUS_LABEL,
  FINDING_STATUS_TONE,
  SEVERITY_LABEL,
  findingLabel,
} from './review-labels'

const linkClass = 'underline underline-offset-4'

export async function CorrectionPage({
  orgId,
  taskId,
}: {
  orgId: string
  taskId: string
}) {
  const [task, all] = await Promise.all([
    projects.delivery.tasks.retrieve(orgId, taskId),
    projects.reviews.findings.list(orgId),
  ])
  const failure = task.error ?? all.error
  if (failure)
    return (
      <ProjectsNotice
        title="Correction could not be loaded"
        description={failure.message}
      />
    )
  const findings = all.data
    .filter((finding) =>
      finding.remediations.some((r) => r.correctionTaskId === taskId)
    )
    .sort((a, b) => a.position - b.position)
  const remediations = findings.flatMap((finding) =>
    finding.remediations.filter((r) => r.correctionTaskId === taskId)
  )
  const originalId = findings[0]?.executionId ?? null
  const correctingIds = [
    ...new Set([
      ...(task.data.workerExecutions ?? []).map((execution) => execution.id),
      ...remediations.flatMap((r) => (r.executionId ? [r.executionId] : [])),
    ]),
  ].filter((id) => id !== originalId)
  const [original, ...correcting] = await Promise.all(
    [originalId, ...correctingIds].map((id) =>
      id ? projects.delivery.executions.retrieve(orgId, id) : null
    )
  )
  const briefId = findings[0]?.briefId ?? null
  const verificationIds = [
    ...new Set(
      remediations.flatMap((r) => (r.verificationId ? [r.verificationId] : []))
    ),
  ]
  return (
    <div className="flex flex-col gap-6">
      <ProjectsCard>
        <ProjectsSectionHeading title="Objective" />
        <h2 className="text-small font-medium">{task.data.title}</h2>
        <p className="text-fg-muted text-caption">Status: {task.data.status}</p>
        <Markdown content={task.data.description} />
      </ProjectsCard>
      <ProjectsCard>
        <ProjectsSectionHeading title="Findings" />
        {findings.length === 0 ? (
          <p className="text-fg-muted text-small">No findings.</p>
        ) : (
          <ul aria-label="Findings" className="flex flex-col gap-2">
            {findings.map((finding) => (
              <li key={finding.id} className="text-small flex flex-wrap gap-2">
                <span className="font-medium">
                  {findingLabel(finding.position)}
                </span>
                <span>{finding.title}</span>
                <span>Severity: {SEVERITY_LABEL[finding.severity]}</span>
                <StatusChip tone={FINDING_STATUS_TONE[finding.status]}>
                  Status: {FINDING_STATUS_LABEL[finding.status]}
                </StatusChip>
              </li>
            ))}
          </ul>
        )}
      </ProjectsCard>
      <ProjectsCard>
        <ProjectsSectionHeading title="Original work" />
        {briefId && original?.data ? (
          <Link
            className={`${linkClass} text-small`}
            href={`/runs/${encodeURIComponent(original.data.runId)}?section=briefs`}
          >
            Original Brief
          </Link>
        ) : (
          <p className="text-fg-muted text-small">
            Original Brief unavailable.
          </p>
        )}
        {original?.data ? (
          <>
            <Link
              className={`${linkClass} text-small block`}
              href={`/runs/executions/${encodeURIComponent(original.data.id)}`}
            >
              Original Execution
            </Link>
            <ExecutionAttribution execution={original.data} />
          </>
        ) : (
          <p className="text-fg-muted text-small">
            Original Execution unavailable.
          </p>
        )}
      </ProjectsCard>
      <ProjectsCard>
        <ProjectsSectionHeading title="Correcting Executions" />
        {correcting.length === 0 ? (
          <p className="text-fg-muted text-small">
            No correcting Execution yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {correcting.map((result, index) =>
              result?.data ? (
                <li key={result.data.id}>
                  <Link
                    className={`${linkClass} text-small`}
                    href={`/runs/executions/${encodeURIComponent(result.data.id)}`}
                  >
                    Execution · {result.data.status}
                  </Link>
                  <ExecutionAttribution execution={result.data} />
                </li>
              ) : (
                <li key={correctingIds[index]} className="text-small">
                  Execution unavailable
                </li>
              )
            )}
          </ul>
        )}
      </ProjectsCard>
      <ProjectsCard>
        <ProjectsSectionHeading title="Verification" />
        {verificationIds.length === 0 ? (
          <p className="text-fg-muted text-small">No verification linked.</p>
        ) : (
          <ul className="text-small flex flex-col gap-1">
            {verificationIds.map((id) => {
              const owner = remediations.find((r) => r.verificationId === id)
              return (
                <li key={id}>
                  {owner?.executionId ? (
                    <Link
                      className={linkClass}
                      href={`/runs/executions/${encodeURIComponent(owner.executionId)}#verification`}
                    >
                      Verification {id}
                    </Link>
                  ) : (
                    `Verification ${id}`
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </ProjectsCard>
    </div>
  )
}

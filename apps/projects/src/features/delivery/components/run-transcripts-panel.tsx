import type { Execution } from '@876/projects/contracts'
import type { DeliveryRunSources } from '@/types/delivery-run-detail'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { TranscriptSearch } from './transcript-search'
import { TraceTimeline } from './trace-timeline'

function formatArtifactSize(byteSize: number) {
  if (byteSize < 1024) return `${byteSize} B`
  if (byteSize < 1024 * 1024) return `${(byteSize / 1024).toFixed(1)} KB`
  return `${(byteSize / (1024 * 1024)).toFixed(1)} MB`
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function ArchiveLinks({
  href,
  previewLabel,
  canDownload,
}: {
  href: string
  previewLabel: string
  canDownload: boolean
}) {
  return (
    <div className="flex gap-3 text-[12.5px]">
      <a
        href={`${href}?preview=1`}
        target="_blank"
        rel="noreferrer"
        className={linkClass}
      >
        {previewLabel}
      </a>
      {canDownload ? (
        <a href={`${href}?download=1`} className={linkClass}>
          Download
        </a>
      ) : null}
    </div>
  )
}

export function RunTranscriptsPanel({
  runId,
  transcripts,
  traces,
  capturePolicy,
  canDownloadArchives,
  executions,
}: {
  runId: string
  transcripts: Awaited<DeliveryRunSources['transcripts']>
  traces: Awaited<DeliveryRunSources['traces']>
  capturePolicy: Awaited<DeliveryRunSources['capturePolicy']>
  canDownloadArchives: boolean
  executions: Execution[]
}) {
  if (transcripts.error)
    return (
      <ProjectsNotice
        title="Transcript archive could not be loaded"
        description={transcripts.error.message}
      />
    )
  if (traces.error)
    return (
      <ProjectsNotice
        title="Trace archive could not be loaded"
        description={traces.error.message}
      />
    )

  const transcriptRows = transcripts.data
  const traceRows = traces.data
  const capturedTranscripts = transcriptRows.filter(
    (row) =>
      row.capturePolicy !== 'metadata-only' &&
      row.redactionStatus === 'redacted' &&
      (row.captureStatus === 'captured' || row.captureStatus === 'incomplete')
  ).length
  const capturedTraces = traceRows.filter(
    (row) =>
      row.redactionStatus === 'redacted' &&
      (row.captureStatus === 'captured' || row.captureStatus === 'incomplete')
  ).length
  const transcriptCaptureDisabled =
    capturePolicy?.data?.transcriptCapture === 'off'
  const traceCaptureDisabled = capturePolicy?.data?.traceCapture === 'off'
  const executionIds = new Set(executions.map((execution) => execution.id))
  const childExecutions = new Map<string, Execution[]>()
  for (const execution of executions) {
    const parentId = execution.parentExecutionId
    if (!parentId || !executionIds.has(parentId)) continue
    const children = childExecutions.get(parentId) ?? []
    children.push(execution)
    childExecutions.set(parentId, children)
  }
  const roots = executions.filter(
    (execution) =>
      !execution.parentExecutionId ||
      !executionIds.has(execution.parentExecutionId)
  )

  function renderParticipant(
    execution: Execution,
    depth: number,
    visited: Set<string>
  ) {
    if (visited.has(execution.id)) return null
    const nextVisited = new Set(visited).add(execution.id)
    const children = childExecutions.get(execution.id) ?? []
    const transcriptCount = transcriptRows.filter(
      (row) => row.executionId === execution.id
    ).length
    const traceCount = traceRows.filter(
      (row) => row.executionId === execution.id
    ).length
    return (
      <li key={execution.id} className="py-2">
        <div style={{ paddingInlineStart: `${depth * 20}px` }}>
          <p className="text-fg text-[12.5px] font-medium">
            {execution.role} · {execution.harnessKey ?? 'Unknown harness'}
            {execution.modelKey ? ` · ${execution.modelKey}` : ''}
          </p>
          <p className="text-fg-muted text-[11.5px]">
            {transcriptCount} transcript chunks · {traceCount} trace bundles ·{' '}
            {execution.status}
          </p>
        </div>
        {children.length ? (
          <ul className="divide-line divide-y">
            {children.map((child) =>
              renderParticipant(child, depth + 1, nextVisited)
            )}
          </ul>
        ) : null}
      </li>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h2 className="text-fg text-[13.5px] font-medium">
          Transcripts &amp; traces
        </h2>
        <p className="text-fg-muted mt-1 text-[12.5px]">
          Human archive · {capturedTranscripts}/{transcriptRows.length}{' '}
          transcript chunks · {capturedTraces}/{traceRows.length} trace bundles
        </p>
      </div>

      {executions.length ? (
        <section aria-label="Participants" className="min-w-0">
          <ProjectsCard>
            <ProjectsSectionHeading title="Participants" />
            <ul className="divide-line divide-y">
              {roots.map((execution) =>
                renderParticipant(execution, 0, new Set())
              )}
            </ul>
          </ProjectsCard>
        </section>
      ) : null}

      <section aria-label="Transcripts" className="min-w-0">
        <ProjectsCard>
          <ProjectsSectionHeading title="Transcripts" />
          {transcriptRows.length === 0 ? (
            <p className="text-fg-muted mt-2 text-[12.5px]">
              {transcriptCaptureDisabled
                ? 'Disabled by Project policy.'
                : 'No transcript capture is available for this Run.'}
            </p>
          ) : (
            <ul className="divide-line mt-3 divide-y">
              {transcriptRows.map((row) => {
                const ready =
                  (row.captureStatus === 'captured' ||
                    row.captureStatus === 'incomplete') &&
                  row.redactionStatus === 'redacted'
                const statusLabel =
                  row.capturePolicy === 'metadata-only' &&
                  row.captureStatus === 'captured'
                    ? 'metadata only'
                    : row.captureStatus
                const participant = row.sourceAgentId
                  ? `Sub-agent ${row.sourceAgentId}`
                  : (row.modelKey ?? row.harnessKey ?? 'Main session')
                const href = `/api/delivery/runs/${encodeURIComponent(runId)}/agent-artifacts/transcript/${encodeURIComponent(row.id)}`

                return (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-fg text-[12.5px] font-medium">
                        {participant} · chunk {row.chunkIndex + 1}
                      </p>
                      <p className="text-fg-muted text-[11.5px]">
                        {row.harnessKey ?? 'Unknown harness'}
                        {row.modelKey ? ` · ${row.modelKey}` : ''}
                        {' · '}
                        {statusLabel}
                        {ready ? ' · redacted' : ''}
                        {' · '}
                        {formatArtifactSize(row.byteSize)}
                      </p>
                    </div>
                    {ready ? (
                      <div className="flex flex-wrap items-center gap-4">
                        <ArchiveLinks
                          href={href}
                          previewLabel="Preview 128 KiB"
                          canDownload={canDownloadArchives}
                        />
                        <TranscriptSearch runId={runId} transcriptId={row.id} />
                      </div>
                    ) : (
                      <span className="text-fg-muted text-[12.5px]">
                        {statusLabel}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </ProjectsCard>
      </section>

      <section aria-label="Trace bundles" className="min-w-0">
        <ProjectsCard>
          <ProjectsSectionHeading title="Trace bundles" />
          {traceRows.length === 0 ? (
            <p className="text-fg-muted mt-2 text-[12.5px]">
              {traceCaptureDisabled
                ? 'Disabled by Project policy.'
                : 'No trace capture is available for this Run.'}
            </p>
          ) : (
            <ul className="divide-line mt-3 divide-y">
              {traceRows.map((row) => {
                const ready =
                  (row.captureStatus === 'captured' ||
                    row.captureStatus === 'incomplete') &&
                  row.redactionStatus === 'redacted'
                const href = `/api/delivery/runs/${encodeURIComponent(runId)}/agent-artifacts/trace/${encodeURIComponent(row.id)}`

                return (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-fg text-[12.5px] font-medium">
                        {row.modelKey ?? row.harnessKey ?? 'Session'} · bundle{' '}
                        {row.chunkIndex + 1}
                      </p>
                      <p className="text-fg-muted text-[11.5px]">
                        {row.eventCount} events · {row.captureStatus}
                        {ready ? ' · redacted' : ''}
                        {' · '}
                        {formatArtifactSize(row.byteSize)}
                      </p>
                    </div>
                    {ready ? (
                      <div className="flex flex-wrap items-center gap-4">
                        <ArchiveLinks
                          href={href}
                          previewLabel="Preview events"
                          canDownload={canDownloadArchives}
                        />
                        <TraceTimeline runId={runId} traceId={row.id} />
                      </div>
                    ) : (
                      <span className="text-fg-muted text-[12.5px]">
                        {row.captureStatus}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </ProjectsCard>
      </section>
    </div>
  )
}

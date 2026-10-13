import type { ProjectTemplate } from '@876/projects-ui/templates/types'
import { formatDay } from '@876/projects-ui/finance/format-money'

import { StatusDot } from '@/design-system/data/status-dot'

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div>
      <dt className="text-fg-muted text-[11px]">{label}</dt>
      <dd
        className={
          mono
            ? 'text-fg mt-0.5 font-mono text-[11.5px]'
            : 'text-fg mt-0.5 text-[12.5px]'
        }
      >
        {value}
      </dd>
    </div>
  )
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-fg-muted text-[11px]">{label}</dt>
      <dd className="text-fg mt-0.5 text-[12.5px] font-medium tabular-nums">
        {value}
      </dd>
    </div>
  )
}

/** Projects-owned rendering of the template summary card. */
export function ProjectsTemplateSummary({
  template,
}: {
  template: ProjectTemplate
}) {
  return (
    <section aria-label="Template summary">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-fg text-[13.5px] font-medium">{template.name}</h3>
          <p className="text-fg-muted mt-1 text-[12px]">
            {template.description ?? '—'}
          </p>
        </div>
        <StatusDot tone="neutral">{`v${template.currentVersion}`}</StatusDot>
      </div>

      <dl className="border-line mt-4 grid gap-4 border-y py-4 sm:grid-cols-4">
        <Fact label="Key" value={template.key} mono />
        <Fact
          label="Source project"
          value={template.sourceProjectId ?? '—'}
          mono
        />
        <Fact label="Created" value={formatDay(template.createdAt)} />
        <Fact label="Updated" value={formatDay(template.updatedAt)} />
      </dl>

      <dl className="mt-4 grid gap-4 sm:grid-cols-4">
        <Count label="Milestones" value={template.counts.milestones} />
        <Count label="Task lists" value={template.counts.taskLists} />
        <Count label="Work items" value={template.counts.workItems} />
        <Count label="Dependencies" value={template.counts.dependencies} />
      </dl>
    </section>
  )
}

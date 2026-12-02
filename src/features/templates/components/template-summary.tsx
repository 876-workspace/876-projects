import type { ProjectTemplate } from '@/features/templates/types'
import { formatDay } from '@/features/finance/format-money'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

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
      <dt className="text-fg-muted text-caption">{label}</dt>
      <dd
        className={
          mono
            ? 'text-fg text-caption mt-0.5 font-mono'
            : 'text-fg text-small mt-0.5'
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
      <dt className="text-fg-muted text-caption">{label}</dt>
      <dd className="text-fg text-small mt-0.5 font-medium tabular-nums">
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
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {template.name}
        </CardTitle>
        <CardDescription>{`v${template.currentVersion}`}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-fg-muted text-caption mt-1">
          {template.description ?? '—'}
        </p>

        <dl className="mt-4 grid gap-4 sm:grid-cols-4">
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
          <Count label="Goals" value={template.counts.goals} />
          <Count label="Task lists" value={template.counts.taskLists} />
          <Count label="Work items" value={template.counts.workItems} />
          <Count label="Dependencies" value={template.counts.dependencies} />
        </dl>
      </CardContent>
    </Card>
  )
}

import { recordDisplayName } from '@/lib/records/display-name'
import { personLabel } from '@/lib/people/display'
import Link from 'next/link'
import type {
  ProjectActivityActorKind,
  ProjectActivityUnionItem,
} from '@876/projects/project-reads'
import {
  resolveActivityAgentIcon,
  type ActivityAgentIdentity,
} from '@/features/projects/activity-agent'
import { ActivityAgentMark } from '@/features/projects/components/activity-agent-mark'
import { Badge } from '@/design-system/primitives/badge'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

export type ProjectActivityUnionViewProps = {
  projectId: string
  items: readonly ProjectActivityUnionItem[]
  nextCursor: string | null
  hasMore: boolean
  userLabels?: Readonly<Record<string, string>>
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
}

const ENTITY_BADGES: Record<ProjectActivityUnionItem['entityType'], string> = {
  project: 'Project',
  issue: 'Issue',
  plan: 'Plan',
  run: 'Run',
}

function actorBadgeTone(
  kind: ProjectActivityActorKind
): 'info' | 'warning' | 'neutral' {
  switch (kind) {
    case 'human':
      return 'info'
    case 'agent':
      return 'warning'
    case 'system':
      return 'neutral'
  }
}

function itemAgentExecutionId(item: ProjectActivityUnionItem): string | null {
  if (item.actorKind !== 'agent') return null
  if (typeof item.metadata?.executionId === 'string') {
    return item.metadata.executionId
  }
  return item.actorId
}

function actorBadgeLabel(
  item: ProjectActivityUnionItem,
  userLabels: Readonly<Record<string, string>>,
  agentActors: Readonly<Record<string, ActivityAgentIdentity>>
): string {
  if (item.actorKind === 'human') {
    const name = personLabel(userLabels, item.actorId, 'Member')
    return `Human · ${name}`
  }
  if (item.actorKind === 'agent') {
    const execId = itemAgentExecutionId(item)
    const resolved = execId ? agentActors[execId] : undefined
    if (resolved) return `Agent · ${recordDisplayName(resolved.label, 'Unknown', execId)}`
    const identity =
      item.metadata?.agentName ??
      item.metadata?.modelName ??
      item.metadata?.harnessName
    const name = recordDisplayName(
      typeof identity === 'string' && identity.trim() !== execId ? identity : null,
      '',
      item.actorId
    )
    return name ? `Agent · ${name}` : 'Agent'
  }
  return 'System'
}

export function formatCanonicalEventDescription(
  item: ProjectActivityUnionItem
): string {
  const raw = item.eventType.includes('.')
    ? item.eventType.split('.').slice(1).join(' ')
    : item.eventType
  const action = raw
    .replaceAll('_', ' ')
    .replaceAll('-', ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())

  if (item.field && item.fromValue !== null && item.toValue !== null) {
    return `${action} (${item.field}): ${item.fromValue} → ${item.toValue}`
  }
  if (item.fromValue !== null && item.toValue !== null) {
    return `${action}: ${item.fromValue} → ${item.toValue}`
  }
  if (item.toValue !== null) {
    return `${action}: ${item.toValue}`
  }
  return action
}

export function ProjectActivityUnionView({
  projectId,
  items,
  nextCursor,
  hasMore,
  userLabels = {},
  agentActors = {},
}: ProjectActivityUnionViewProps) {
  const days = new Map<string, ProjectActivityUnionItem[]>()
  for (const item of items) {
    const day = new Date(item.createdAt * 1000).toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })
    const group = days.get(day)
    if (group) group.push(item)
    else days.set(day, [item])
  }

  const nextHref =
    hasMore && nextCursor
      ? `/projects/${encodeURIComponent(projectId)}/activity?cursor=${encodeURIComponent(nextCursor)}`
      : null

  return (
    <section
      data-slot="project-activity-union"
      aria-label="Project activity feed"
      className="flex flex-col gap-4"
    >
      {items.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-fg-muted text-sm">
            No canonical activity events recorded yet for this project or its
            Issues, Plans, and Runs.
          </p>
        </Card>
      ) : (
        Array.from(days, ([day, entries]) => (
          <section key={day} aria-label={day}>
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>
                  {day}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="border-line border-l">
                  {entries.map((item) => {
                    const execId = itemAgentExecutionId(item)
                    const agentActor = execId ? agentActors[execId] : undefined
                    const label = actorBadgeLabel(item, userLabels, agentActors)
                    const agentMark =
                      item.actorKind === 'agent'
                        ? resolveActivityAgentIcon({
                            actor: agentActor,
                            label,
                            metadata: item.metadata,
                          })
                        : null
                    return (
                      <li
                        key={item.id}
                        className="text-small relative pb-4 pl-5 last:pb-0"
                      >
                        <span className="bg-fg-muted absolute top-2 -left-[3px] size-1.5 rounded-full" />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="border-line bg-filled text-fg-muted rounded-xs border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                            {ENTITY_BADGES[item.entityType]}
                          </span>
                          <Link
                            href={item.href}
                            className="focus-visible:outline-info text-fg hover:text-info font-medium hover:underline focus-visible:outline-2"
                          >
                            {item.entityLabel}
                          </Link>
                          <Badge tone={actorBadgeTone(item.actorKind)}>
                            <span className="inline-flex items-center gap-1">
                              {agentMark ? (
                                <ActivityAgentMark
                                  iconKey={agentMark.iconKey}
                                  name={agentMark.iconName}
                                />
                              ) : null}
                              {label}
                            </span>
                          </Badge>
                        </div>
                        <p className="text-fg-body mt-1 text-xs">
                          {formatCanonicalEventDescription(item)}
                        </p>
                      </li>
                    )
                  })}
                </ul>
              </CardContent>
            </Card>
          </section>
        ))
      )}
      {nextHref ? (
        <div>
          <Link
            href={nextHref}
            className="border-line bg-raised hover:bg-filled focus-visible:outline-info text-fg inline-flex min-h-[44px] items-center rounded-sm border px-3.5 py-2 text-xs font-medium focus-visible:outline-2"
          >
            Load more activity
          </Link>
        </div>
      ) : null}
    </section>
  )
}

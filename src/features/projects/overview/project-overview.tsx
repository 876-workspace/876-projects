'use client'

import { fromOverviewEvent } from '@/features/activity/activity-sources'
import { RecentActivity } from '@/features/activity/recent-activity'
import { toActivityEntries } from '@/features/activity/to-activity-entry'
import { defaultLayout, type LayoutTile } from '@876/projects/contracts'
import type {
  Label,
  Project,
  ProjectOverview as ProjectOverviewPayload,
  ResourcePin,
  StatusUpdate,
} from '@876/projects/contracts'
import type {
  ProjectProgress,
  ProjectProgressHistory,
} from '@876/projects/project-progress'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { RecoverableSection } from '@/design-system/layout/recoverable-section'
import {
  LayoutGrid,
  type LayoutEditorOptions,
} from '@/features/layouts/layout-grid'
import type { ActivityAgentIdentity } from '@/features/projects/activity-agent'
import { projectStatusTone } from '@/features/projects/status-tones'
import { ProjectMark } from '@/features/projects/project-mark'
import { formatProjectStatus } from '@/features/projects/status-badges'

import { HealthBadge } from './health-badge.js'
import {
  HeadlineGrid,
  metricCount,
  type ProjectMetrics,
} from './headline-grid.js'
import {
  formatPrecisionDate,
  projectIssuesHref,
  sinceLastUpdate,
} from './overview-model.js'
import {
  DeliveryRow,
  ProgressTile,
  ScopeChartTile,
  useDrilldown,
} from './progress-panel.js'
import {
  ConflictAndErrors,
  ProjectNameEditor,
  ProjectProperties,
  SummaryEditor,
} from './project-properties.js'
import { ReadinessPanel } from './readiness-panel.js'
import { ResourcesPanel } from './resources-panel.js'
import { UpdatesPanel } from './updates-panel.js'
import { useProjectMutation } from './use-project-mutation.js'
import {
  InsightList,
  InsightTile,
  type InsightListRow,
} from '@/design-system/insights'
import {
  NextIssuesTile,
  type NextIssuesState,
} from '@/features/projects/components/next-issues-tile'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/design-system/overlays/sheet'

export type ActiveIssue = {
  id: string
  identifier: string
  title: string
  /** A person's name or the agent holding the Issue; null when nobody is. */
  assignee: string | null
}

export type ProjectOverviewProps = {
  project: Project
  canEdit: boolean
  memberLabels: Readonly<Record<string, string>>
  teams: ProjectOverviewPayload['teams']
  members?: ProjectOverviewPayload['members']
  labels: readonly Label[]
  updates: readonly StatusUpdate[]
  drafts: readonly StatusUpdate[]
  pins: readonly ResourcePin[]
  progress: ProjectProgress
  history: ProjectProgressHistory | null
  recentActivity: ProjectOverviewPayload['recentActivity']
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
  activeIssues: readonly ActiveIssue[]
  now: number
  /** The metric batch for this Project; a failed batch is passed down, never thrown. */
  metrics?: ProjectMetrics
  /** Ready Issues that unblock the most work. */
  nextIssues?: NextIssuesState
  /** The record's header actions, built on the server after its checks. */
  actions?: readonly PageAction[]
  /** Inline controls under the header (Follow), and client islands. */
  controls?: ReactNode
  /** Section tabs shown directly beneath the project header. */
  tabs?: ReactNode
  /** Linked initiatives shown beneath the section tabs. */
  initiatives?: ReactNode
  /** The viewer's tiles in order; the built-in layout when left out. */
  layout?: { tiles: readonly LayoutTile[]; editor?: LayoutEditorOptions }
  /** Insight tiles in the layout, drawn on the server, by `slotKey`. */
  insightSlots?: Record<string, ReactNode>
}

type Health = 'on-track' | 'at-risk' | 'off-track'

function attentionRows({
  project,
  progress,
  metrics,
  now,
}: {
  project: Project
  progress: ProjectProgress
  metrics: ProjectMetrics | undefined
  now: number
}): InsightListRow[] {
  const id = encodeURIComponent(project.id)
  const rows: InsightListRow[] = []
  if (project.health === 'at-risk')
    rows.push({
      key: 'health',
      href: `/projects/${id}/updates`,
      title: 'Health is At risk',
      tone: 'warning',
    })
  if (project.health === 'off-track')
    rows.push({
      key: 'health',
      href: `/projects/${id}/updates`,
      title: 'Health is Off track',
      tone: 'negative',
    })
  const blocked = metricCount(metrics, 'issues-blocked')
  if (blocked !== null && blocked > 0)
    rows.push({
      key: 'blocked',
      href: projectIssuesHref(project.id, 'blocked', now),
      title: `${blocked} blocked ${blocked === 1 ? 'Issue' : 'Issues'}`,
      tone: 'warning',
    })
  if (progress.runs.failed > 0)
    rows.push({
      key: 'runs',
      href: `/projects/${id}/runs`,
      title: `${progress.runs.failed} failed ${progress.runs.failed === 1 ? 'Run' : 'Runs'}`,
      tone: 'negative',
    })
  if (progress.verification.failed > 0)
    rows.push({
      key: 'verification',
      href: `/projects/${id}/verification`,
      title: `${progress.verification.failed} failed verification ${progress.verification.failed === 1 ? 'check' : 'checks'}`,
      tone: 'negative',
    })
  return rows
}

function AttentionPanel({
  project,
  progress,
  latest,
  metrics,
  now,
}: {
  project: Project
  progress: ProjectProgress
  latest: StatusUpdate | null
  metrics: ProjectMetrics | undefined
  now: number
}) {
  const deltas = sinceLastUpdate(latest, progress)
  return (
    <InsightTile title="Needs attention" state={{ kind: 'ready' }}>
      <InsightList
        rows={attentionRows({ project, progress, metrics, now })}
        emptyMessage="Nothing needs attention."
      />
      <div>
        <h3 className="text-small font-medium">Since last update</h3>
        {deltas === null ? (
          <p className="text-fg-muted text-caption">
            {latest
              ? 'The last update has no progress snapshot to compare against.'
              : 'No update has been posted to compare against.'}
          </p>
        ) : deltas.length === 0 ? (
          <p className="text-fg-muted text-caption">
            No change since the last update.
          </p>
        ) : (
          <ul className="text-small">
            {deltas.map((delta) => (
              <li key={delta.label}>
                {delta.label}: {delta.from} to {delta.to} (
                {delta.to > delta.from ? '+' : ''}
                {delta.to - delta.from})
              </li>
            ))}
          </ul>
        )}
      </div>
    </InsightTile>
  )
}

function ActiveWorkPanel({
  projectId,
  issues,
  now,
}: {
  projectId: string
  issues: readonly ActiveIssue[]
  now: number
}) {
  return (
    <InsightTile title="Active work" state={{ kind: 'ready' }}>
      <InsightList
        rows={issues.map((issue) => ({
          key: issue.id,
          href: `/issues/${encodeURIComponent(issue.identifier)}`,
          title: `${issue.identifier} ${issue.title}`,
          meta: issue.assignee ?? 'Unassigned',
        }))}
        maxItems={5}
        seeAllHref={projectIssuesHref(projectId, 'in-progress', now)}
        emptyMessage="No work is in progress."
      />
    </InsightTile>
  )
}

/** Each section behind its own boundary, so one failure leaves the rest. */
function boundedSections(
  sections: Record<string, [name: string, content: ReactNode]>
): Record<string, ReactNode> {
  return Object.fromEntries(
    Object.entries(sections).map(([key, [name, content]]) => [
      key,
      <RecoverableSection key={key} title={`${name} could not be loaded`}>
        {content}
      </RecoverableSection>,
    ])
  )
}

export function ProjectOverview(props: ProjectOverviewProps) {
  const { project, canEdit, memberLabels, now } = props
  const mutation = useProjectMutation(project)
  const drilldown = useDrilldown(project.id)
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerHealth, setComposerHealth] = useState<Health | null>(null)
  const latest = props.updates[0] ?? null
  const latestAt = latest ? (latest.publishedAt ?? latest.createdAt) : null
  const leadName = project.leadUserId
    ? (memberLabels[project.leadUserId] ?? 'Unknown member')
    : 'No lead'
  const settingsHref = `/projects/${encodeURIComponent(project.id)}/settings`
  const tiles = props.layout?.tiles ?? defaultLayout('project-overview')
  // Health changes open the composer, which the Updates tile holds.
  const hasUpdates = tiles.some((tile) => tile.insightKey === 'project-updates')
  const sections: Record<string, [name: string, content: ReactNode]> = {
    'project-progress': [
      'Progress',
      <ProgressTile
        key="progress"
        progress={props.progress}
        open={drilldown.open}
      />,
    ],
    'project-numbers': [
      'Headline numbers',
      <HeadlineGrid
        key="numbers"
        projectId={project.id}
        metrics={props.metrics}
        now={now}
      />,
    ],
    'project-scope-chart': [
      'Scope over time',
      props.history ? (
        <ScopeChartTile
          key="scope"
          history={props.history}
          project={project}
          now={now}
        />
      ) : (
        <InsightTile
          key="scope"
          title="Scope over time"
          state={{ kind: 'unavailable', reason: 'Not available' }}
        />
      ),
    ],
    'project-attention': [
      'Needs attention',
      <AttentionPanel
        key="attention"
        project={project}
        progress={props.progress}
        latest={latest}
        metrics={props.metrics}
        now={now}
      />,
    ],
    'project-next-issues': [
      'Unblocks the most work',
      props.nextIssues ? (
        <NextIssuesTile key="next" state={props.nextIssues} />
      ) : (
        <></>
      ),
    ],
    'project-active-work': [
      'Active work',
      <ActiveWorkPanel
        key="active"
        projectId={project.id}
        issues={props.activeIssues}
        now={now}
      />,
    ],
    'project-delivery': [
      'Delivery',
      <DeliveryRow
        key="delivery"
        progress={props.progress}
        open={drilldown.open}
      />,
    ],
    'project-updates': [
      'Updates',
      <div key="updates" className="flex min-w-0 flex-col gap-2">
        <UpdatesPanel
          projectId={project.id}
          canEdit={canEdit}
          updates={props.updates}
          drafts={props.drafts}
          memberLabels={memberLabels}
          now={now}
          composerHealth={composerHealth}
          composerOpen={composerOpen}
          onComposerChange={(open) => {
            setComposerOpen(open)
            if (!open) setComposerHealth(null)
          }}
          limit={3}
        />
        <p className="text-caption">
          <Link
            className="text-info underline"
            href={`/projects/${encodeURIComponent(project.id)}/updates`}
          >
            All updates
          </Link>
        </p>
      </div>,
    ],
    'project-resources': [
      'Resources',
      <ResourcesPanel
        key="resources"
        projectId={project.id}
        pins={props.pins}
        canEdit={canEdit}
      />,
    ],
    'project-readiness': [
      'Readiness',
      <ReadinessPanel
        key="readiness"
        project={project}
        progress={props.progress}
        canEdit={canEdit}
      />,
    ],
    'project-activity': [
      'Activity',
      <RecentActivity
        key="activity"
        href={`/projects/${encodeURIComponent(project.id)}/activity`}
        entries={toActivityEntries(
          props.recentActivity.map(fromOverviewEvent),
          { people: memberLabels, agents: props.agentActors }
        )}
      />,
    ],
  }
  const propertyProps = {
    project,
    canEdit,
    memberLabels,
    teams: props.teams,
    members: props.members,
    labels: props.labels,
    memberCount: project.memberCount,
    settingsHref,
    mutation,
  }

  return (
    <RecordDetail.Root className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        <RecordDetail.Header
          media={
            <ProjectMark name={project.name} identity={project.identity} />
          }
          title={
            <ProjectNameEditor
              project={project}
              canEdit={canEdit}
              mutation={mutation}
            />
          }
          name={project.name}
          subtitle={project.key}
          back={{ href: '/projects', label: 'Projects' }}
          status={{
            label: formatProjectStatus(project.status),
            tone: projectStatusTone(project.status),
          }}
          meta={[
            project.key,
            `Lead: ${leadName}`,
            `Target: ${formatPrecisionDate(project.targetDate, project.targetDatePrecision)}`,
          ]}
          actions={props.actions}
        />
        {props.controls ? (
          <div className="flex flex-wrap items-center gap-2">
            {props.controls}
          </div>
        ) : null}
        <SummaryEditor
          key={`${mutation.generation}:${project.revision}`}
          project={project}
          canEdit={canEdit}
          mutation={mutation}
        />
        {props.tabs}
        {props.initiatives}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <HealthBadge
            health={project.health}
            latestPublishedAt={latestAt}
            now={now}
          />
          {canEdit && hasUpdates ? (
            <label className="text-caption flex items-center gap-2">
              Health
              <NativeSelect
                aria-label="Change health"
                value=""
                onChange={(event) => {
                  const next = event.target.value as Health
                  if (!next) return
                  // Opens the composer preselected; nothing is saved here.
                  setComposerHealth(next)
                  setComposerOpen(true)
                }}
                className="w-40 max-sm:min-h-11"
              >
                <option value="">Change health…</option>
                <option value="on-track">On track</option>
                <option value="at-risk">At risk</option>
                <option value="off-track">Off track</option>
              </NativeSelect>
            </label>
          ) : null}
        </div>
        <ConflictAndErrors
          project={project}
          memberLabels={memberLabels}
          mutation={mutation}
        />
        <div className="hidden md:block">
          <ProjectProperties key={mutation.generation} {...propertyProps} />
        </div>
        <div className="md:hidden">
          <Sheet>
            <SheetTrigger className="border-line rounded-control text-small min-h-11 w-full border px-3">
              Project details
            </SheetTrigger>
            <SheetContent
              side="bottom"
              className="max-h-[85svh] overflow-y-auto p-4 motion-reduce:transition-none"
            >
              <SheetTitle>Project details</SheetTitle>
              <ProjectProperties key={mutation.generation} {...propertyProps} />
            </SheetContent>
          </Sheet>
        </div>
      </div>

      <LayoutGrid
        surface="project-overview"
        tiles={tiles}
        editor={props.layout?.editor}
        exitHref={`/projects/${encodeURIComponent(project.id)}`}
        slots={{ ...boundedSections(sections), ...props.insightSlots }}
      />
      {drilldown.dialog}
    </RecordDetail.Root>
  )
}

'use client'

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

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { StatusChip } from '@/design-system/data/status-dot'
import type { ActivityAgentIdentity } from '@/features/projects/activity-agent'
import { projectStatusTone } from '@/design-system/data/status-tones'
import {
  ProjectsSheet,
  ProjectsSheetContent,
  ProjectsSheetTitle,
  ProjectsSheetTrigger,
} from '@/design-system/overlays/projects-sheet'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectMark } from '@/features/projects/project-mark'
import { formatProjectStatus } from '@/features/projects/status-badges'

import { ActivityList } from './activity-list.js'
import { HealthBadge } from './health-badge.js'
import { formatPrecisionDate, sinceLastUpdate } from './overview-model.js'
import { ProgressPanel } from './progress-panel.js'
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

export type ActiveIssue = { id: string; identifier: string; title: string }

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
  /** Open Issues held up by a blocker that is not done. */
  blockedIssues?: number
  /** Follow and the actions menu, supplied by the server page. */
  actions?: ReactNode
}

type Health = 'on-track' | 'at-risk' | 'off-track'

function AttentionPanel({
  project,
  progress,
  latest,
  now,
  blockedIssues,
}: {
  project: Project
  progress: ProjectProgress
  latest: StatusUpdate | null
  now: number
  blockedIssues: number
}) {
  const deltas = sinceLastUpdate(latest, progress)
  const items: string[] = []
  if (project.health === 'at-risk') items.push('Health is At risk.')
  if (project.health === 'off-track') items.push('Health is Off track.')
  if (blockedIssues > 0)
    items.push(
      `${blockedIssues} blocked ${blockedIssues === 1 ? 'issue' : 'issues'}.`
    )
  if (progress.runs.failed > 0)
    items.push(`${progress.runs.failed} failed Runs.`)
  if (progress.verification.failed > 0)
    items.push(`${progress.verification.failed} failed verification checks.`)
  return (
    <section aria-label="Needs attention" className="flex flex-col gap-2">
      <h2 className="text-fg text-small font-semibold">Needs attention</h2>
      {items.length === 0 ? (
        <p className="text-fg-muted text-small">
          Nothing is flagged as blocked or at risk.
        </p>
      ) : (
        <ul className="text-small list-disc pl-5">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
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
    </section>
  )
}

export function ProjectOverview(props: ProjectOverviewProps) {
  const { project, canEdit, memberLabels, now } = props
  const mutation = useProjectMutation(project)
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerHealth, setComposerHealth] = useState<Health | null>(null)
  const latest = props.updates[0] ?? null
  const latestAt = latest ? (latest.publishedAt ?? latest.createdAt) : null
  const leadName = project.leadUserId
    ? (memberLabels[project.leadUserId] ?? 'Unknown member')
    : 'No lead'
  const settingsHref = `/projects/${encodeURIComponent(project.id)}/settings`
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
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        <DetailHero
          responsive
          iconDesktop="hide"
          icon={
            <ProjectMark name={project.name} identity={project.identity} />
          }
          eyebrow={project.key}
          titleSlot={
            <ProjectNameEditor
              project={project}
              canEdit={canEdit}
              mutation={mutation}
            />
          }
          status={
            <StatusChip tone={projectStatusTone(project.status)}>
              {formatProjectStatus(project.status)}
            </StatusChip>
          }
          description={
            <SummaryEditor
              key={`${mutation.generation}:${project.revision}`}
              project={project}
              canEdit={canEdit}
              mutation={mutation}
            />
          }
          facts={[
            `Lead: ${leadName}`,
            `Target: ${formatPrecisionDate(project.targetDate, project.targetDatePrecision)}`,
          ]}
          actions={
            props.actions ? (
              <div className="flex items-center gap-2">{props.actions}</div>
            ) : undefined
          }
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <HealthBadge
            health={project.health}
            latestPublishedAt={latestAt}
            now={now}
          />
          {canEdit ? (
            <label className="text-caption flex items-center gap-2">
              Health
              <ProjectsNativeSelect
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
              </ProjectsNativeSelect>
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
          <ProjectsSheet>
            <ProjectsSheetTrigger className="border-line rounded-control text-small min-h-11 w-full border px-3">
              Project details
            </ProjectsSheetTrigger>
            <ProjectsSheetContent
              side="bottom"
              className="max-h-[85svh] overflow-y-auto p-4 motion-reduce:transition-none"
            >
              <ProjectsSheetTitle>Project details</ProjectsSheetTitle>
              <ProjectProperties key={mutation.generation} {...propertyProps} />
            </ProjectsSheetContent>
          </ProjectsSheet>
        </div>
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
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
          <p className="text-caption -mt-4">
            <Link
              className="text-info underline"
              href={`/projects/${encodeURIComponent(project.id)}/updates`}
            >
              All updates
            </Link>
          </p>
          <ProgressPanel
            projectId={project.id}
            progress={props.progress}
            history={props.history}
          />
          <AttentionPanel
            project={project}
            progress={props.progress}
            latest={latest}
            now={now}
            blockedIssues={props.blockedIssues ?? 0}
          />
          <section aria-label="Active work" className="flex flex-col gap-2">
            <h2 className="text-fg text-small font-semibold">Active work</h2>
            {props.activeIssues.length === 0 ? (
              <p className="text-fg-muted text-small">
                No work is in progress.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {props.activeIssues.map((issue) => (
                  <li key={issue.id}>
                    <Link
                      href={`/issues/${encodeURIComponent(issue.identifier)}`}
                      className="text-small flex min-h-11 items-center gap-2 md:min-h-8"
                    >
                      <span className="text-fg-muted shrink-0">
                        {issue.identifier}
                      </span>
                      <span className="truncate">{issue.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <ResourcesPanel
            projectId={project.id}
            pins={props.pins}
            canEdit={canEdit}
          />
          <ReadinessPanel
            project={project}
            progress={props.progress}
            canEdit={canEdit}
          />
          <ActivityList
            events={props.recentActivity}
            memberLabels={memberLabels}
            agentActors={props.agentActors}
            now={now}
          />
        </div>
      </div>
    </div>
  )
}

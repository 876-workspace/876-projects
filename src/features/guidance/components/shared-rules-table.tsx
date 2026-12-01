'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { StatusDot } from '@/design-system/data/status-dot'

import {
  LARGE_RULE_WARNING_COPY,
  formatAppliesTo,
  formatGuidanceKind,
  formatTokenEstimate,
  summarizeRepositoryStatuses,
} from '../shared-rules-utils'
import type {
  OrganizationSharedRulesData,
  RepositoryRuleStatus,
  SharedRuleItem,
} from '../types'
import { AppliesToPicker } from './applies-to-picker'
import { RuleDiffModal } from './rule-diff-modal'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type SharedRulesTableProps = {
  initialData: OrganizationSharedRulesData
  canEdit: boolean
}

export function SharedRulesTable({
  initialData,
  canEdit,
}: SharedRulesTableProps) {
  const router = useRouter()
  const [applicabilityOverrides, setApplicabilityOverrides] = useState<
    Record<string, { projectIds: string[]; repositoryIds: string[] }>
  >({})
  const [promotedIds, setPromotedIds] = useState<Record<string, boolean>>({})
  const [editingRule, setEditingRule] = useState<SharedRuleItem | null>(null)
  const [diffTarget, setDiffTarget] = useState<{
    rule: SharedRuleItem
    statuses: RepositoryRuleStatus[]
  } | null>(null)
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [promotedNotice, setPromotedNotice] = useState<string | null>(null)

  const sharedRules = initialData.sharedRules.map((rule) => {
    const override = applicabilityOverrides[rule.id]
    return override ? { ...rule, ...override } : rule
  })
  const mirroredRules = initialData.mirroredRules.filter(
    (rule) => !promotedIds[rule.id]
  )

  function handleApplicabilitySaved(
    ruleId: string,
    projectIds: string[],
    repositoryIds: string[]
  ) {
    setApplicabilityOverrides((prev) => ({
      ...prev,
      [ruleId]: { projectIds, repositoryIds },
    }))
  }

  async function handlePromote(rule: SharedRuleItem) {
    if (!canEdit || promotingId) return
    setPromotingId(rule.id)
    setActionError(null)
    setPromotedNotice(null)

    try {
      const response = await fetch(`/api/guidance/${rule.id}/promote`, {
        method: 'POST',
      })
      const payload = (await response.json().catch(() => null)) as {
        error?: string
      } | null

      if (!response.ok) {
        setActionError(
          payload?.error ?? `Could not promote "${rule.title}" to shared rule.`
        )
        return
      }

      setPromotedIds((prev) => ({ ...prev, [rule.id]: true }))
      setPromotedNotice(`Promoted "${rule.title}" to a shared rule draft.`)
      router.refresh()
    } catch {
      setActionError(`Could not promote "${rule.title}" to shared rule.`)
    } finally {
      setPromotingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {initialData.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Shared rules could not be loaded"
        >
          {initialData.error}
        </Callout>
      ) : null}

      {actionError ? (
        <Callout tone="negative" role="alert" label="Shared rule action failed">
          {actionError}
        </Callout>
      ) : null}

      {promotedNotice ? (
        <Callout tone="info" role="status">
          {promotedNotice}
        </Callout>
      ) : null}

      <ProjectsTableCard ariaLabel="Shared rules">
        <ProjectsTable
          caption="Shared rules"
          columns={[
            { key: 'name', header: 'Name' },
            { key: 'kind', header: 'Kind' },
            { key: 'appliesTo', header: 'Applies to' },
            { key: 'revision', header: 'Revision' },
            { key: 'size', header: 'Size' },
            { key: 'sync', header: 'Repositories in sync' },
          ]}
        >
          {sharedRules.length === 0 ? (
            // TODO(guidance): confirm empty state copy in ui-copy.md.
            <ProjectsTableEmpty
              colSpan={6}
              title="No shared rules yet"
              description="Shared rules and skills created for your organization will appear here."
            />
          ) : (
            sharedRules.map((rule) => {
              const appliesLabel = formatAppliesTo(
                rule.projectIds,
                rule.repositoryIds
              )
              const syncSummary = summarizeRepositoryStatuses(
                rule.repositoryStatuses
              )

              return (
                <ProjectsTableRow key={rule.id}>
                  <td>
                    <div className="flex flex-col">
                      <span className="text-small text-fg font-medium">
                        {rule.title}
                      </span>
                      <span className="text-caption text-fg-muted font-mono">
                        {rule.slug}
                      </span>
                    </div>
                  </td>
                  <td className="text-small text-fg-body">
                    {formatGuidanceKind(rule.kind)}
                  </td>
                  <td>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => setEditingRule(rule)}
                        className="text-small text-fg hover:text-primary focus-visible:outline-info decoration-line-strong cursor-pointer underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {appliesLabel}
                      </button>
                    ) : (
                      <span className="text-small text-fg-body">
                        {appliesLabel}
                      </span>
                    )}
                  </td>
                  <td className="text-small text-fg-body font-mono">
                    {rule.revisionNumber !== null
                      ? `r${rule.revisionNumber}`
                      : 'Draft'}
                  </td>
                  <td>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-small text-fg-body">
                        {formatTokenEstimate(rule.stats.tokensEstimate)}
                      </span>
                      {rule.large ? (
                        <span className="text-caption text-warn font-medium">
                          {LARGE_RULE_WARNING_COPY}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td>
                    {syncSummary.actionable.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setDiffTarget({
                            rule,
                            statuses: syncSummary.actionable,
                          })
                        }
                        className="focus-visible:outline-info decoration-line-strong inline-flex cursor-pointer items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        <StatusDot tone={syncSummary.tone}>
                          {syncSummary.label}
                        </StatusDot>
                      </button>
                    ) : (
                      <StatusDot tone={syncSummary.tone}>
                        {syncSummary.label}
                      </StatusDot>
                    )}
                  </td>
                </ProjectsTableRow>
              )
            })
          )}
        </ProjectsTable>
      </ProjectsTableCard>

      {mirroredRules.length > 0 ? (
        // TODO(guidance): confirm mirrored section title and columns in ui-copy.md.
        <ProjectsTableCard title="Mirrored files">
          <ProjectsTable
            caption="Mirrored files"
            columns={[
              { key: 'name', header: 'Name' },
              { key: 'kind', header: 'Kind' },
              { key: 'size', header: 'Size' },
              { key: 'action', header: 'Action' },
            ]}
          >
            {mirroredRules.map((rule) => (
              <ProjectsTableRow key={rule.id}>
                <td>
                  <div className="flex flex-col">
                    <span className="text-small text-fg font-medium">
                      {rule.title}
                    </span>
                    <span className="text-caption text-fg-muted font-mono">
                      {rule.slug}
                    </span>
                  </div>
                </td>
                <td className="text-small text-fg-body">
                  {formatGuidanceKind(rule.kind)}
                </td>
                <td>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-small text-fg-body">
                      {formatTokenEstimate(rule.stats.tokensEstimate)}
                    </span>
                    {rule.large ? (
                      <span className="text-caption text-warn font-medium">
                        {LARGE_RULE_WARNING_COPY}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td>
                  {canEdit ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePromote(rule)}
                      disabled={promotingId === rule.id}
                    >
                      {promotingId === rule.id
                        ? 'Promoting…'
                        : 'Promote to shared rule'}
                    </Button>
                  ) : null}
                </td>
              </ProjectsTableRow>
            ))}
          </ProjectsTable>
        </ProjectsTableCard>
      ) : null}

      {editingRule ? (
        <AppliesToPicker
          key={editingRule.id}
          rule={editingRule}
          projects={initialData.projects}
          repositories={initialData.repositories}
          onOpenChange={(open) => {
            if (!open) setEditingRule(null)
          }}
          onSaved={handleApplicabilitySaved}
        />
      ) : null}

      {diffTarget ? (
        <RuleDiffModal
          key={diffTarget.rule.id}
          rule={diffTarget.rule}
          statuses={diffTarget.statuses}
          canEdit={canEdit}
          onOpenChange={(open) => {
            if (!open) setDiffTarget(null)
          }}
        />
      ) : null}
    </div>
  )
}

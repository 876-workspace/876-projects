'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { Card, CardContent } from '@/design-system/data/card'
import { completeColumns } from '@/design-system/data/complete-table'
import { DataTable } from '@/design-system/data/data-table'
import { Badge } from '@/design-system/primitives/badge'
import { CompleteList } from '@/features/lists/complete-list'
import { phoneRowActions } from '@/features/lists/list-row-menu'
import type { ListRowAction } from '@/features/lists/list-types'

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

const nameCell = (rule: SharedRuleItem) => (
  <div className="flex flex-col">
    <span className="text-small text-fg font-medium">{rule.title}</span>
    <span className="text-caption text-fg-muted font-mono">{rule.slug}</span>
  </div>
)

const sizeCell = (rule: SharedRuleItem) => (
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
)

const COPY = {
  section: 'Shared rules',
  noun: 'rules',
  empty: {
    title: 'No shared rules yet',
    description:
      'Shared rules and skills created for your organization will appear here.',
  },
  noResults: { title: 'No rules match' },
}

const SEARCH = {
  placeholder: 'Search rules…',
  text: (rule: SharedRuleItem) => `${rule.title} ${rule.slug}`,
}

const PHONE_ROW = {
  primary: (rule: SharedRuleItem) => rule.title,
  secondary: (rule: SharedRuleItem) => [
    formatGuidanceKind(rule.kind),
    formatAppliesTo(rule.projectIds, rule.repositoryIds),
    rule.revisionNumber !== null ? `r${rule.revisionNumber}` : 'Draft',
    formatTokenEstimate(rule.stats.tokensEstimate),
  ],
}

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

  const columns = useMemo(
    () =>
      completeColumns<SharedRuleItem>([
        {
          id: 'name',
          label: 'Name',
          value: (rule) => rule.title,
          cell: nameCell,
        },
        {
          id: 'kind',
          label: 'Kind',
          value: (rule) => formatGuidanceKind(rule.kind),
          cell: (rule) => formatGuidanceKind(rule.kind),
        },
        {
          id: 'appliesTo',
          label: 'Applies to',
          cell: (rule) => {
            const label = formatAppliesTo(rule.projectIds, rule.repositoryIds)
            return canEdit ? (
              <button
                type="button"
                onClick={() => setEditingRule(rule)}
                className="text-small text-fg hover:text-primary focus-visible:outline-info decoration-line-strong cursor-pointer underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {label}
              </button>
            ) : (
              <span className="text-small text-fg-body">{label}</span>
            )
          },
        },
        {
          id: 'revision',
          label: 'Revision',
          value: (rule) => rule.revisionNumber,
          cellClassName: 'font-mono',
          cell: (rule) =>
            rule.revisionNumber !== null ? `r${rule.revisionNumber}` : 'Draft',
        },
        {
          id: 'size',
          label: 'Size',
          value: (rule) => rule.stats.tokensEstimate,
          cell: sizeCell,
        },
        {
          id: 'sync',
          label: 'Repositories in sync',
          cell: (rule) => {
            const sync = summarizeRepositoryStatuses(rule.repositoryStatuses)
            const badge = (
              <Badge variant="dot" tone={sync.tone}>
                {sync.label}
              </Badge>
            )
            return sync.actionable.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setDiffTarget({ rule, statuses: sync.actionable })
                }
                className="focus-visible:outline-info decoration-line-strong inline-flex cursor-pointer items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {badge}
              </button>
            ) : (
              badge
            )
          },
        },
      ]),
    [canEdit]
  )

  const promoteActions = (rule: SharedRuleItem): ListRowAction[] =>
    canEdit
      ? [
          {
            label: 'Promote to shared rule',
            disabled: promotingId === rule.id,
            onSelect: () => void handlePromote(rule),
          },
        ]
      : []

  const mirroredColumns = completeColumns<SharedRuleItem>([
    { id: 'name', label: 'Name', value: (rule) => rule.title, cell: nameCell },
    {
      id: 'kind',
      label: 'Kind',
      value: (rule) => formatGuidanceKind(rule.kind),
      cell: (rule) => formatGuidanceKind(rule.kind),
    },
    {
      id: 'size',
      label: 'Size',
      value: (rule) => rule.stats.tokensEstimate,
      cell: sizeCell,
    },
    {
      id: 'action',
      label: 'Action',
      cell: (rule) =>
        canEdit ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePromote(rule)}
            disabled={promotingId === rule.id}
          >
            {promotingId === rule.id ? 'Promoting…' : 'Promote to shared rule'}
          </Button>
        ) : null,
    },
  ])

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

      <CompleteList
        surface="page"
        resource="projects.shared-rules"
        copy={COPY}
        rows={sharedRules}
        columns={columns}
        phoneRow={{
          ...PHONE_ROW,
          actions: (rule) => {
            const sync = summarizeRepositoryStatuses(rule.repositoryStatuses)
            return phoneRowActions([
              ...(canEdit
                ? [
                    {
                      label: 'Change what it applies to',
                      onSelect: () => setEditingRule(rule),
                    },
                  ]
                : []),
              ...(sync.actionable.length > 0
                ? [
                    {
                      label: 'Review repository changes',
                      onSelect: () =>
                        setDiffTarget({ rule, statuses: sync.actionable }),
                    },
                  ]
                : []),
            ])
          },
        }}
        search={SEARCH}
      />

      {mirroredRules.length > 0 ? (
        <section aria-label="Mirrored files" className="flex flex-col gap-2">
          <h2 className="text-fg text-heading">Mirrored files</h2>
          <Card className="px-card">
            <CardContent className="px-0">
              <DataTable
                columns={mirroredColumns}
                data={mirroredRules}
                caption="Mirrored files"
                phoneRow={{
                  key: (rule) => rule.id,
                  primary: (rule) => rule.title,
                  secondary: (rule) => [
                    formatGuidanceKind(rule.kind),
                    formatTokenEstimate(rule.stats.tokensEstimate),
                  ],
                  actions: (rule) => phoneRowActions(promoteActions(rule)),
                }}
              />
            </CardContent>
          </Card>
        </section>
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

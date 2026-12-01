'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { RecordTableRow } from '@/components/patterns/record-table-row'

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

      <Card aria-label="Shared rules" className="py-2">
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">Shared rules</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Applies to</TableHead>
                <TableHead>Revision</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Repositories in sync</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sharedRules.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>No shared rules yet</EmptyTitle>
                        <EmptyDescription>
                          Shared rules and skills created for your organization
                          will appear here.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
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
                    <RecordTableRow key={rule.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-small text-fg font-medium">
                            {rule.title}
                          </span>
                          <span className="text-caption text-fg-muted font-mono">
                            {rule.slug}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-small text-fg-body">
                        {formatGuidanceKind(rule.kind)}
                      </TableCell>
                      <TableCell>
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
                      </TableCell>
                      <TableCell className="text-small text-fg-body font-mono">
                        {rule.revisionNumber !== null
                          ? `r${rule.revisionNumber}`
                          : 'Draft'}
                      </TableCell>
                      <TableCell>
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
                      </TableCell>
                      <TableCell>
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
                            <Badge variant="dot" tone={syncSummary.tone}>
                              {syncSummary.label}
                            </Badge>
                          </button>
                        ) : (
                          <Badge variant="dot" tone={syncSummary.tone}>
                            {syncSummary.label}
                          </Badge>
                        )}
                      </TableCell>
                    </RecordTableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {mirroredRules.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Mirrored files</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableCaption className="sr-only">Mirrored files</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mirroredRules.map((rule) => (
                  <RecordTableRow key={rule.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="text-small text-fg font-medium">
                          {rule.title}
                        </span>
                        <span className="text-caption text-fg-muted font-mono">
                          {rule.slug}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-small text-fg-body">
                      {formatGuidanceKind(rule.kind)}
                    </TableCell>
                    <TableCell>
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
                    </TableCell>
                    <TableCell>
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
                    </TableCell>
                  </RecordTableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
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

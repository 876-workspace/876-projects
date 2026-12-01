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
import { RecordTableRow } from '@/components/patterns/record-table-row'

import {
  LARGE_RULE_WARNING_COPY,
  formatGuidanceKind,
  formatProjectRuleSource,
  formatTokenEstimate,
} from '../shared-rules-utils'
import type { ProjectRuleItem, ProjectRulesData } from '../types'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type ProjectRulesSectionProps = {
  initialData: ProjectRulesData
  canEdit: boolean
}

export function ProjectRulesSection({
  initialData,
  canEdit,
}: ProjectRulesSectionProps) {
  const router = useRouter()
  const [promotedIds, setPromotedIds] = useState<Record<string, boolean>>({})
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [promotedNotice, setPromotedNotice] = useState<string | null>(null)

  const rules = initialData.rules.map((item) =>
    promotedIds[item.id]
      ? { ...item, source: 'organization' as const, canPromote: false }
      : item
  )

  async function handlePromote(rule: ProjectRuleItem) {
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
    <div className="flex flex-col gap-4">
      {initialData.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Rules and skills could not be loaded"
        >
          {initialData.error}
        </Callout>
      ) : null}

      {actionError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Promote to shared rule failed"
        >
          {actionError}
        </Callout>
      ) : null}

      {promotedNotice ? (
        <Callout tone="info" role="status">
          {promotedNotice}
        </Callout>
      ) : null}

      <Card aria-label="Rules and skills" className="py-2">
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">Rules and skills</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Size</TableHead>
                <TableHead aria-label="Actions" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>No rules or skills apply yet</EmptyTitle>
                        <EmptyDescription>
                          Organization shared rules, team rules, and mirrored
                          files for this Project will appear here.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                rules.map((rule) => {
                  const sourceLabel = formatProjectRuleSource(rule.source)
                  return (
                    <RecordTableRow key={rule.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-small text-fg font-medium">
                            {rule.title}
                          </span>
                          <span className="text-caption text-fg-muted font-mono">
                            {rule.slug}
                            {rule.revisionNumber !== null
                              ? ` · r${rule.revisionNumber}`
                              : ''}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-small text-fg-body">
                        {formatGuidanceKind(rule.kind)}
                      </TableCell>
                      <TableCell className="text-small text-fg-body">
                        {rule.sourceDetail
                          ? `${sourceLabel} (${rule.sourceDetail})`
                          : sourceLabel}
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
                      <TableCell className="text-right">
                        {rule.canPromote && canEdit ? (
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
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {initialData.repositoryTotals.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Repository totals</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableCaption className="sr-only">
                Repository rule size totals
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Repository</TableHead>
                  <TableHead>Rules</TableHead>
                  <TableHead>Size</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {initialData.repositoryTotals.map((total) => (
                  <RecordTableRow key={total.repositoryId}>
                    <TableCell className="text-small text-fg font-medium">
                      {total.repositoryName}
                    </TableCell>
                    <TableCell className="text-small text-fg-body">
                      {total.ruleCount}{' '}
                      {total.ruleCount === 1 ? 'rule' : 'rules'}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-small text-fg-body">
                          {formatTokenEstimate(total.tokensEstimate)}
                        </span>
                        {total.large ? (
                          <span className="text-caption text-warn font-medium">
                            {LARGE_RULE_WARNING_COPY}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                  </RecordTableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

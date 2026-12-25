'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { completeColumns } from '@/design-system/data/complete-table'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { CompleteList } from '@/features/lists/complete-list'

import {
  LARGE_RULE_WARNING_COPY,
  formatGuidanceKind,
  formatProjectRuleSource,
  formatTokenEstimate,
} from '../shared-rules-utils'
import type { ProjectRuleItem, ProjectRulesData } from '../types'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

const sourceOf = (rule: ProjectRuleItem) => {
  const label = formatProjectRuleSource(rule.source)
  return rule.sourceDetail ? `${label} (${rule.sourceDetail})` : label
}

const COPY = {
  section: 'Rules and skills',
  noun: 'rules',
  empty: {
    title: 'No rules or skills apply yet',
    description:
      'Organization shared rules, team rules, and mirrored files for this Project will appear here.',
  },
  noResults: { title: 'No rules match' },
}

const SEARCH = {
  placeholder: 'Search rules…',
  text: (rule: ProjectRuleItem) => `${rule.title} ${rule.slug}`,
}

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

  const promoteButton = (rule: ProjectRuleItem) =>
    rule.canPromote && canEdit ? (
      <Button
        variant="outline"
        size="sm"
        onClick={() => handlePromote(rule)}
        disabled={promotingId === rule.id}
      >
        {promotingId === rule.id ? 'Promoting…' : 'Promote to shared rule'}
      </Button>
    ) : null

  const columns = completeColumns<ProjectRuleItem>([
    {
      id: 'name',
      label: 'Name',
      value: (rule) => rule.title,
      cell: (rule) => (
        <div className="flex flex-col">
          <span className="text-small text-fg font-medium">{rule.title}</span>
          <span className="text-caption text-fg-muted font-mono">
            {rule.slug}
            {rule.revisionNumber !== null ? ` · r${rule.revisionNumber}` : ''}
          </span>
        </div>
      ),
    },
    {
      id: 'kind',
      label: 'Kind',
      value: (rule) => formatGuidanceKind(rule.kind),
      cell: (rule) => formatGuidanceKind(rule.kind),
    },
    { id: 'source', label: 'Source', value: sourceOf, cell: sourceOf },
    {
      id: 'size',
      label: 'Size',
      value: (rule) => rule.stats.tokensEstimate,
      cell: (rule) => (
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
      ),
    },
    {
      id: 'actions',
      label: 'Actions',
      align: 'right',
      cell: promoteButton,
    },
  ])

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

      <CompleteList
        resource="projects.project-rules"
        copy={COPY}
        rows={rules}
        columns={columns}
        phoneRow={{
          primary: (rule) => rule.title,
          secondary: (rule) => [
            formatGuidanceKind(rule.kind),
            sourceOf(rule),
            formatTokenEstimate(rule.stats.tokensEstimate),
          ],
          actions: (rule) =>
            rule.canPromote && canEdit
              ? [
                  {
                    label: 'Promote to shared rule',
                    onSelect: () => void handlePromote(rule),
                  },
                ]
              : [],
        }}
        search={SEARCH}
      />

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
                  <TableRow key={total.repositoryId}>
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
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'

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

      <ProjectsTableCard ariaLabel="Rules and skills">
        <ProjectsTable
          caption="Rules and skills"
          columns={[
            { key: 'name', header: 'Name' },
            { key: 'kind', header: 'Kind' },
            { key: 'source', header: 'Source' },
            { key: 'size', header: 'Size' },
            { key: 'actions', header: '', ariaLabel: 'Actions' },
          ]}
        >
          {rules.length === 0 ? (
            // TODO(guidance): confirm empty state copy in ui-copy.md.
            <ProjectsTableEmpty
              colSpan={5}
              title="No rules or skills apply yet"
              description="Organization shared rules, team rules, and mirrored files for this Project will appear here."
            />
          ) : (
            rules.map((rule) => {
              const sourceLabel = formatProjectRuleSource(rule.source)
              return (
                <ProjectsTableRow key={rule.id}>
                  <td>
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
                  </td>
                  <td className="text-small text-fg-body">
                    {formatGuidanceKind(rule.kind)}
                  </td>
                  <td className="text-small text-fg-body">
                    {rule.sourceDetail
                      ? `${sourceLabel} (${rule.sourceDetail})`
                      : sourceLabel}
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
                  <td className="text-right">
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
                  </td>
                </ProjectsTableRow>
              )
            })
          )}
        </ProjectsTable>
      </ProjectsTableCard>

      {initialData.repositoryTotals.length > 0 ? (
        <ProjectsTableCard title="Repository totals">
          <ProjectsTable
            caption="Repository rule size totals"
            columns={[
              { key: 'repository', header: 'Repository' },
              { key: 'rules', header: 'Rules' },
              { key: 'size', header: 'Size' },
            ]}
          >
            {initialData.repositoryTotals.map((total) => (
              <ProjectsTableRow key={total.repositoryId}>
                <td className="text-small text-fg font-medium">
                  {total.repositoryName}
                </td>
                <td className="text-small text-fg-body">
                  {total.ruleCount} {total.ruleCount === 1 ? 'rule' : 'rules'}
                </td>
                <td>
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
                </td>
              </ProjectsTableRow>
            ))}
          </ProjectsTable>
        </ProjectsTableCard>
      ) : null}
    </div>
  )
}

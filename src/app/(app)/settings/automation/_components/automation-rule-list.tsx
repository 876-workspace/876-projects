import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import { TRIGGER_LABELS } from '@/features/automation/labels'
import type { AutomationRule } from '@/features/automation/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { StatusChip } from '@/design-system/data/status-dot'

const EMPTY_TITLE = 'No automation rules yet'

function ruleHref(hrefBase: string, ruleId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(ruleId)}`
}

/** Projects-owned automation rule list: one quiet responsive table. */
export function ProjectsAutomationRuleList({
  rules,
  hrefBase,
}: {
  rules: readonly AutomationRule[]
  hrefBase: string
}) {
  const allEnabled =
    rules.length >= 2 && rules.every((rule) => rule.enabled)
  const columns = [
    { key: 'rule', header: 'Rule' },
    { key: 'trigger', header: 'Trigger' },
    ...(!allEnabled ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'actions', header: 'Actions' },
    { key: 'updated', header: 'Updated' },
  ]
  return (
    <div>
      {allEnabled ? (
        <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
          All enabled
        </p>
      ) : null}
      <ProjectsTable caption="Automation rules" columns={columns}>
        {rules.length === 0 ? (
          <ProjectsTableEmpty colSpan={columns.length} title={EMPTY_TITLE} />
        ) : (
          rules.map((rule) => (
            <ProjectsTableRow key={rule.id} href={ruleHref(hrefBase, rule.id)}>
              <td>
                <Link
                  className="text-fg focus-visible:outline-info text-body rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={ruleHref(hrefBase, rule.id)}
                >
                  {rule.name}
                </Link>
              </td>
              <td className="text-fg-body text-small">
                {TRIGGER_LABELS[rule.trigger]}
              </td>
              {!allEnabled ? (
                <td>
                  {rule.enabled ? (
                    <span className="text-fg-muted text-small">Enabled</span>
                  ) : (
                    <StatusChip hideNormalOnPhone tone="neutral">
                      Disabled
                    </StatusChip>
                  )}
                </td>
              ) : null}
              <td className="text-fg-body text-small tabular-nums">
                {rule.actions.length}{' '}
                {rule.actions.length === 1 ? 'action' : 'actions'}
              </td>
              <td className="text-fg-muted text-caption whitespace-nowrap">
                {formatDay(rule.updatedAt)}
              </td>
            </ProjectsTableRow>
          ))
        )}
      </ProjectsTable>
    </div>
  )
}

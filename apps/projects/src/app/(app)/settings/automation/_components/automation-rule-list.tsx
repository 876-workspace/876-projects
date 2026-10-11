import Link from 'next/link'

import { formatDay } from '@876/projects-ui/finance/format-money'
import { TRIGGER_LABELS } from '@876/projects-ui/automation/labels'
import type { AutomationRule } from '@876/projects-ui/automation/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusDot } from '@/design-system/data/status-dot'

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
  return (
    <ProjectsTable
      caption="Automation rules"
      columns={[
        { key: 'rule', header: 'Rule' },
        { key: 'trigger', header: 'Trigger' },
        { key: 'status', header: 'Status' },
        { key: 'actions', header: 'Actions' },
        { key: 'updated', header: 'Updated' },
      ]}
    >
      {rules.length === 0 ? (
        <ProjectsTableEmpty colSpan={5} title={EMPTY_TITLE} />
      ) : (
        rules.map((rule) => (
          <tr key={rule.id}>
            <td>
              <Link
                className="text-fg focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                href={ruleHref(hrefBase, rule.id)}
              >
                {rule.name}
              </Link>
            </td>
            <td className="text-fg text-[12.5px]">
              {TRIGGER_LABELS[rule.trigger]}
            </td>
            <td>
              <StatusDot tone={rule.enabled ? 'positive' : 'neutral'}>
                {rule.enabled ? 'Enabled' : 'Disabled'}
              </StatusDot>
            </td>
            <td className="text-fg text-[12.5px] tabular-nums">
              {rule.actions.length}{' '}
              {rule.actions.length === 1 ? 'action' : 'actions'}
            </td>
            <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
              {formatDay(rule.updatedAt)}
            </td>
          </tr>
        ))
      )}
    </ProjectsTable>
  )
}

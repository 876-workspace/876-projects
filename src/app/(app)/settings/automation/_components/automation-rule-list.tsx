import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import { TRIGGER_LABELS } from '@/features/automation/labels'
import type { AutomationRule } from '@/features/automation/types'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Badge } from '@/design-system/primitives/badge'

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
  const colCount = allEnabled ? 4 : 5
  return (
    <div>
      {allEnabled ? (
        <p className="text-fg-muted text-caption border-divider px-card border-b py-2">
          All enabled
        </p>
      ) : null}
      <Table>
        <TableCaption className="sr-only">Automation rules</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Rule</TableHead>
            <TableHead>Trigger</TableHead>
            {!allEnabled ? <TableHead>Status</TableHead> : null}
            <TableHead>Actions</TableHead>
            <TableHead>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rules.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={colCount}
                className="text-fg-muted py-12 text-center"
              >
                {EMPTY_TITLE}
              </TableCell>
            </TableRow>
          ) : (
            rules.map((rule) => (
              <TableRow key={rule.id}>
                <TableCell>
                  <Link
                    className="text-fg focus-visible:outline-info text-body rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={ruleHref(hrefBase, rule.id)}
                  >
                    {rule.name}
                  </Link>
                </TableCell>
                <TableCell className="text-fg-body text-small">
                  {TRIGGER_LABELS[rule.trigger]}
                </TableCell>
                {!allEnabled ? (
                  <TableCell>
                    {rule.enabled ? (
                      <span className="text-fg-muted text-small">Enabled</span>
                    ) : (
                      <Badge tone="neutral">Disabled</Badge>
                    )}
                  </TableCell>
                ) : null}
                <TableCell className="text-fg-body text-small tabular-nums">
                  {rule.actions.length}{' '}
                  {rule.actions.length === 1 ? 'action' : 'actions'}
                </TableCell>
                <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                  {formatDay(rule.updatedAt)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

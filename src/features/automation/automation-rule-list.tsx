import { Badge } from '@/components/ui/components/badge'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/components/empty'
import { SparklesIcon } from '@/components/ui/icons'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'
import Link from 'next/link'

import { formatDay } from '../finance/format-money.js'
import {
  avatarTone,
  MobileList,
  MobileListCell,
  MobileListEmpty,
} from '../projects/mobile-list.js'
import { TRIGGER_LABELS } from './labels.js'
import type { AutomationRule } from './types.js'

export type AutomationRuleListProps = {
  rules: readonly AutomationRule[]
  hrefBase: string
}

const LINK_CLASS =
  'text-[0.8125rem] font-medium text-fg hover:underline'

const EMPTY_TITLE = 'No automation rules yet'

function ruleHref(hrefBase: string, ruleId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(ruleId)}`
}

export function AutomationRuleList({ rules, hrefBase }: AutomationRuleListProps) {
  return (
    <>
      <MobileList>
        {rules.length === 0 ? (
          <MobileListEmpty>{EMPTY_TITLE}</MobileListEmpty>
        ) : (
          rules.map((rule) => (
            <MobileListCell
              key={rule.id}
              href={ruleHref(hrefBase, rule.id)}
              label={`View rule ${rule.name}`}
              avatar={rule.name.slice(0, 2).toUpperCase()}
              avatarClassName={avatarTone(rule.id)}
              title={rule.name}
              subtitle={`${TRIGGER_LABELS[rule.trigger]} · ${rule.actions.length} ${rule.actions.length === 1 ? 'action' : 'actions'}`}
              meta={rule.enabled ? 'Enabled' : 'Disabled'}
            />
          ))
        )}
      </MobileList>
      <div className="ds-card hidden w-full overflow-hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Rule</TableHead>
              <TableHead>Trigger</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
              <TableHead>Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="p-0">
                  <Empty className="py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <SparklesIcon className="size-6" />
                      </EmptyMedia>
                      <EmptyTitle>{EMPTY_TITLE}</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              rules.map((rule) => (
                <TableRow key={rule.id} className="transition-colors">
                  <TableCell>
                    <Link
                      className={LINK_CLASS}
                      href={ruleHref(hrefBase, rule.id)}
                    >
                      {rule.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-fg-body text-small">
                    {TRIGGER_LABELS[rule.trigger]}
                  </TableCell>
                  <TableCell>
                    {rule.enabled ? (
                      <span className="text-fg-muted text-small">Enabled</span>
                    ) : (
                      <Badge variant="secondary">Disabled</Badge>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">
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
    </>
  )
}

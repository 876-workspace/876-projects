'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { automationRulesClient } from '@/lib/client'
import { serviceRuleToUi } from '@/lib/automation-mappers'
import type { ServiceAutomationRule } from '@/types/automations'
import { formatDay } from '@/features/finance/format-money'
import { TRIGGER_LABELS } from '@/features/automation/labels'
import type { AutomationRule } from '@/features/automation/types'
import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import { ListRowMenu, phoneRowActions } from '@/features/lists/list-row-menu'
import type { ListRowAction } from '@/features/lists/list-types'
import { useConfirm } from '@/features/lists/use-confirm'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { Callout } from '@/design-system/data/callout'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'

const enabledOf = ({ enabled }: AutomationRule) =>
  enabled ? 'Enabled' : 'Disabled'

const actionsCountOf = ({ actions }: AutomationRule) =>
  `${actions.length} ${actions.length === 1 ? 'action' : 'actions'}`

const Enabled = ({ rule }: { rule: AutomationRule }) =>
  rule.enabled ? (
    <span className="text-fg-muted text-small">Enabled</span>
  ) : (
    <Badge tone="neutral">Disabled</Badge>
  )

const COPY = {
  section: 'Automation rules',
  noun: 'rules',
  empty: {
    title: 'No automation rules yet',
    description:
      'Rules react to work events and run actions such as assigning or notifying.',
  },
  noResults: { title: 'No rules match' },
  error: { title: 'Automation rules could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search rules…',
  text: (row: AutomationRule) => `${row.name} ${TRIGGER_LABELS[row.trigger]}`,
}

const HEADER = {
  title: <PageTitle>Automation rules</PageTitle>,
  actions: [
    newAction('settings.automation', '/settings/automation/new', 'New rule'),
  ],
}

type Props = {
  initial: ServiceAutomationRule[]
  hrefBase: string
  error?: ListLoadError | null
}

export function AutomationRulesManager({
  initial,
  hrefBase,
  error: loadError,
}: Props) {
  const router = useRouter()
  const [rules, setRules] = useState(initial)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)
  const { ask, dialog } = useConfirm()
  const rows = useMemo(() => rules.map(serviceRuleToUi), [rules])

  const { columns, href, phoneRow } = useMemo(() => {
    async function toggleRule(rule: AutomationRule) {
      setPendingId(rule.id)
      setError(null)
      const result = await automationRulesClient.update(rule.id, {
        enabled: !rule.enabled,
      })
      setPendingId(null)
      if (result.error || !result.data) {
        setError({
          code: result.error?.code ?? 'projects/automation-toggle-failed',
          message: result.error?.message ?? 'The rule could not be updated.',
        })
        return
      }
      setRules((current) =>
        current.map((entry) =>
          entry.id === rule.id
            ? { ...entry, enabled: result.data.enabled }
            : entry
        )
      )
      router.refresh()
    }

    async function deleteRule(rule: AutomationRule) {
      setPendingId(rule.id)
      setError(null)
      const result = await automationRulesClient.remove(rule.id)
      setPendingId(null)
      if (result.error || !result.data) {
        setError({
          code: result.error?.code ?? 'projects/automation-delete-failed',
          message: result.error?.message ?? 'The rule could not be deleted.',
        })
        return
      }
      setRules((current) => current.filter((entry) => entry.id !== rule.id))
      router.refresh()
    }

    const href = ({ id }: AutomationRule) =>
      `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(id)}`
    const actionsOf = (rule: AutomationRule): ListRowAction[] => [
      {
        label: rule.enabled ? 'Disable' : 'Enable',
        disabled: pendingId === rule.id,
        onSelect: () => void toggleRule(rule),
      },
      {
        label: 'Delete',
        destructive: true,
        disabled: pendingId === rule.id,
        onSelect: () =>
          ask({
            title: `Delete ${rule.name}?`,
            description: 'The rule stops running. This can’t be undone.',
            submitLabel: 'Delete',
            run: () => void deleteRule(rule),
          }),
      },
    ]

    return {
      href,
      columns: completeColumns<AutomationRule>([
        {
          id: 'name',
          label: 'Rule',
          value: (row) => row.name,
          cell: (row) => <RecordName name={row.name} href={href(row)} />,
        },
        {
          id: 'trigger',
          label: 'Trigger',
          value: (row) => TRIGGER_LABELS[row.trigger],
          cell: (row) => TRIGGER_LABELS[row.trigger],
        },
        {
          id: 'status',
          label: 'Status',
          value: enabledOf,
          cell: (row) => <Enabled rule={row} />,
        },
        {
          id: 'actionCount',
          label: 'Actions',
          value: (row) => row.actions.length,
          cell: actionsCountOf,
        },
        {
          id: 'updated',
          label: 'Updated',
          value: (row) => row.updatedAt,
          cell: (row) => formatDay(row.updatedAt),
        },
        {
          id: 'menu',
          label: 'Menu',
          align: 'right',
          cell: (row) => <ListRowMenu actions={actionsOf(row)} />,
        },
      ]),
      phoneRow: {
        label: (row: AutomationRule) => `Open ${row.name}`,
        primary: (row: AutomationRule) => row.name,
        secondary: (row: AutomationRule) => [
          TRIGGER_LABELS[row.trigger],
          actionsCountOf(row),
        ],
        meta: (row: AutomationRule) => <Enabled rule={row} />,
        actions: (row: AutomationRule) => phoneRowActions(actionsOf(row)),
      },
    }
  }, [ask, hrefBase, pendingId, router])

  return (
    <CompleteList
      surface="page"
      resource="projects.automation-rules"
      copy={COPY}
      rows={rows}
      columns={columns}
      phoneRow={phoneRow}
      href={href}
      search={SEARCH}
      header={HEADER}
      error={loadError}
    >
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Automation rule not updated"
        >
          {error.message}
        </Callout>
      ) : null}
      {dialog}
    </CompleteList>
  )
}

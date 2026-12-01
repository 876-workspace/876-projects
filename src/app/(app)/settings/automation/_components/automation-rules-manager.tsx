'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { automationRulesClient } from '@/lib/client'
import { serviceRuleToUi } from '@/lib/automation-mappers'
import type { ServiceAutomationRule } from '@/types/automations'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

import { ProjectsAutomationRuleList } from './automation-rule-list.js'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type Props = {
  initial: ServiceAutomationRule[]
  hrefBase: string
}

export function AutomationRulesManager({ initial, hrefBase }: Props) {
  const router = useRouter()
  const [rules, setRules] = useState(initial)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function toggleRule(rule: ServiceAutomationRule) {
    if (pendingId) return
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

  async function deleteRule(rule: ServiceAutomationRule) {
    if (pendingId) return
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

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Automation rule not updated"
        >
          {error.message}
        </Callout>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Automation rules</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <ProjectsAutomationRuleList
            rules={rules.map(serviceRuleToUi)}
            hrefBase={hrefBase}
          />
        </CardContent>
        <CardFooter className="text-fg-muted text-caption border-t">
          {`${rules.length} rules in this view`}
        </CardFooter>
      </Card>
      {rules.length > 0 ? (
        <section
          aria-label="Manage automation rules"
          className="flex flex-col gap-2"
        >
          {rules.map((rule) => (
            <div
              key={rule.id}
              data-slot="automation-rule-manage-row"
              className="border-line flex flex-wrap items-center gap-2 rounded-[14px] border px-4 py-2.5"
            >
              <Link
                href={`${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(rule.id)}`}
                className="text-fg focus-visible:outline-info text-small min-w-0 flex-1 truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {rule.name}
              </Link>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pendingId === rule.id}
                onClick={() => void toggleRule(rule)}
              >
                {rule.enabled ? 'Disable' : 'Enable'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pendingId === rule.id}
                onClick={() => void deleteRule(rule)}
              >
                Delete
              </Button>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}

'use client'

import { useRef, useState } from 'react'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

type ButtonRule = { id: string; name: string }

export function RecordAutomationButtons({
  moduleId,
  recordId,
}: {
  moduleId: string
  recordId: string
}) {
  const endpoint = `/api/custom-modules/${encodeURIComponent(moduleId)}/records/${encodeURIComponent(recordId)}/automation-buttons`
  const [rules, setRules] = useState<ButtonRule[] | null>(null)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const requests = useRef(new Map<string, string>())
  const busy = useRef(false)

  async function load() {
    if (busy.current) return
    busy.current = true
    setWorking(true)
    setError('')
    const result = await request<ButtonRule[]>(endpoint, { cache: 'no-store' })
    if (result.data) setRules(result.data)
    else
      setError(
        result.error?.message ?? 'Automation buttons could not be loaded.'
      )
    busy.current = false
    setWorking(false)
  }

  async function run(rule: ButtonRule) {
    if (busy.current) return
    busy.current = true
    setWorking(true)
    setMessage('')
    setError('')
    const requestId = requests.current.get(rule.id) ?? crypto.randomUUID()
    requests.current.set(rule.id, requestId)
    const result = await request<{ queued: true }>(endpoint, {
      method: 'POST',
      body: JSON.stringify({ ruleId: rule.id, requestId }),
    })
    if (result.data?.queued) {
      requests.current.delete(rule.id)
      setMessage(`${rule.name} was queued.`)
    } else {
      setError(
        result.error?.message ??
          'The automation could not be queued. Try again.'
      )
    }
    busy.current = false
    setWorking(false)
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {rules === null ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={working}
          onClick={() => void load()}
        >
          Record automations
        </Button>
      ) : rules.length === 0 ? (
        <p className="text-fg-muted text-small">
          No button automations are set up for this record.
        </p>
      ) : (
        <div aria-label="Record automations" className="flex flex-wrap gap-2">
          {rules.map((rule) => (
            <ActionButton
              key={rule.id}
              type="button"
              size="sm"
              variant="secondary"
              busy={working}
              onClick={() => void run(rule)}
            >
              Run {rule.name}
            </ActionButton>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-fg-muted text-caption">
          {message}
        </p>
      )}
    </div>
  )
}

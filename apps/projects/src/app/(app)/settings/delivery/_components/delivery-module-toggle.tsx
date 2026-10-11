'use client'

import { useState, useTransition } from 'react'

import { client } from '@/lib/client'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsSwitch } from '@/design-system/primitives/projects-switch'

export function DeliveryModuleToggle({
  enabled: initialEnabled,
  canManage,
}: {
  enabled: boolean
  canManage: boolean
}) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function update(nextEnabled: boolean) {
    const previousEnabled = enabled
    setEnabled(nextEnabled)
    setError(null)

    startTransition(async () => {
      const result = await client.delivery.setEnabled(nextEnabled)
      if (!result.error) return

      setEnabled(previousEnabled)
      setError(result.error.message)
    })
  }

  return (
    <div className="flex items-center gap-3">
      <StatusDot tone={enabled ? 'positive' : 'neutral'}>
        {enabled ? 'Enabled' : 'Disabled'}
      </StatusDot>
      <ProjectsSwitch
        checked={enabled}
        disabled={!canManage || isPending}
        aria-label="Delivery enabled"
        onCheckedChange={update}
      />
      {error ? (
        <span role="alert" className="text-bad text-[11.5px]">
          {error}
        </span>
      ) : null}
    </div>
  )
}

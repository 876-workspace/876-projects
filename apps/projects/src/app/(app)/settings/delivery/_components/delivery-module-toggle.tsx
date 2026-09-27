'use client'

import { Badge } from '@876/ui/badge'
import { Switch } from '@876/ui/switch'
import { useState, useTransition } from 'react'

import { client } from '@/lib/client'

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
      <Badge variant={enabled ? 'secondary' : 'outline'}>
        {enabled ? 'Enabled' : 'Disabled'}
      </Badge>
      <Switch
        checked={enabled}
        disabled={!canManage || isPending}
        aria-label="Delivery enabled"
        onCheckedChange={update}
      />
      {error ? (
        <span role="alert" className="text-destructive text-xs">
          {error}
        </span>
      ) : null}
    </div>
  )
}

import * as React from 'react'

import { RefreshCw } from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
import { webErrorMessage } from '@/components/ui/lib/service-outage'

type FailureLike = { code?: string; message?: string | null }

/**
 * The one page-level notice for a failed load: the neutral surface, the retry
 * icon and web copy, never the raw service message. A page shows at most one;
 * the regions under it use compact unavailable states.
 */
export function FailureNotice({
  label,
  error,
  className,
}: {
  label: string
  error: FailureLike | null | undefined
  className?: string
}) {
  return (
    <Callout
      tone="neutral"
      role="status"
      label={label}
      icon={<RefreshCw aria-hidden />}
      className={className}
    >
      {webErrorMessage(error)}
    </Callout>
  )
}

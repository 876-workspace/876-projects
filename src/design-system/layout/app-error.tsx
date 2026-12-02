import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { ExclamationTriangleIcon } from '@/components/ui/icons'

export type AppErrorValue = {
  code: string
  message: string
}

type AppErrorVariant = 'banner' | 'section' | 'form' | 'inline'

type AppErrorProps = {
  error: AppErrorValue
  title?: string
  action?: ReactNode
  variant?: AppErrorVariant
  className?: string
  showCode?: boolean
}

/**
 * A non-blocking application error notice.
 *
 * This component intentionally never becomes a full-page replacement. The page,
 * table shell, form, or record chrome should remain mounted so a failed request
 * does not look like the application itself crashed. Product apps normally keep
 * `showCode` false; internal surfaces such as Console can opt in.
 */
export function AppError({
  error,
  title,
  action,
  variant = 'section',
  className,
  showCode = false,
}: AppErrorProps) {
  const isInline = variant === 'inline'
  const isBanner = variant === 'banner'

  if (isInline)
    return (
      <div
        role="status"
        aria-live="polite"
        data-console-ds=""
        className={cn('text-body space-y-0.5', className)}
      >
        {title ? <p className="text-fg font-medium">{title}</p> : null}
        <p className="text-fg-muted">{error.message}</p>
        {showCode ? <AppErrorCode code={error.code} /> : null}
      </div>
    )

  return (
    <div
      role="status"
      aria-live="polite"
      data-console-ds=""
      className={cn(
        'border-line bg-panel rounded-panel flex gap-3 border p-4',
        isBanner && 'items-start',
        className
      )}
    >
      <div
        className="bg-warn-soft text-warn-fg flex size-8 shrink-0 items-center justify-center rounded-full"
        aria-hidden="true"
      >
        <ExclamationTriangleIcon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        {title ? (
          <p className="text-body text-fg font-medium">{title}</p>
        ) : null}
        <p className={cn('text-body text-fg-muted', title && 'mt-0.5')}>
          {error.message}
        </p>
        {showCode ? <AppErrorCode code={error.code} className="mt-1" /> : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  )
}

export function AppErrorCode({
  code,
  className,
}: {
  code: string
  className?: string
}) {
  return (
    <code
      className={cn(
        'text-fg-muted text-caption block font-mono break-all',
        className
      )}
    >
      {code}
    </code>
  )
}

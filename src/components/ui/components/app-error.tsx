import type { ReactNode } from 'react'

import { webErrorMessage } from '../lib/service-outage'
import { ExclamationTriangleIcon } from '../icons.js'
import { cn } from '../lib/utils.js'

export type AppErrorValue = {
  code: string
  message: string
  /** The service's support reference, shown so a person can quote it. */
  referenceId?: string
}

type AppErrorVariant = 'banner' | 'section' | 'form' | 'inline'

type AppErrorProps = {
  error: AppErrorValue
  /** App-owned copy shown instead of any message the error carries. */
  description?: string
  title?: string
  action?: ReactNode
  variant?: AppErrorVariant
  className?: string
  showCode?: boolean
}

/** Shown when the message is not fit for a person and nothing better exists. */
const UNEXPECTED_ERROR_COPY = 'Something went wrong.'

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
  description,
  title,
  action,
  variant = 'section',
  className,
  showCode = false,
}: AppErrorProps) {
  const isInline = variant === 'inline'
  const isBanner = variant === 'banner'
  const message = description ?? webErrorMessage(error, UNEXPECTED_ERROR_COPY)

  if (isInline)
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn('space-y-0.5 text-sm', className)}
      >
        {title ? <p className="font-medium">{title}</p> : null}
        <p className="text-muted-foreground">{message}</p>
        {error.referenceId ? (
          <AppErrorCode code={`Reference ${error.referenceId}`} />
        ) : null}
        {showCode ? <AppErrorCode code={error.code} /> : null}
        {action ? <div className="pt-1">{action}</div> : null}
      </div>
    )

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'border-border bg-muted/20 flex gap-3 rounded-lg border px-4 py-3',
        isBanner && 'items-start',
        className
      )}
    >
      <div
        className="bg-amber-soft text-amber-fg mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full"
        aria-hidden="true"
      >
        <ExclamationTriangleIcon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        {title ? <p className="text-sm font-medium">{title}</p> : null}
        <p className={cn('text-muted-foreground text-sm', title && 'mt-0.5')}>
          {message}
        </p>
        {error.referenceId ? (
          <AppErrorCode
            code={`Reference ${error.referenceId}`}
            className="mt-1"
          />
        ) : null}
        {showCode ? <AppErrorCode code={error.code} className="mt-1" /> : null}
        {action ? <div className="mt-2">{action}</div> : null}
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
        'text-muted-foreground block font-mono text-xs break-all',
        className
      )}
    >
      {code}
    </code>
  )
}

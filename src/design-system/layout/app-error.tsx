import type { ReactNode } from 'react'

import { ExclamationTriangleIcon } from '@/components/ui/icons'
import { webErrorMessage } from '@/components/ui/lib/service-outage'
import { cn } from '@/lib/utils'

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
 * `showCode` false; internal surfaces such as Console can opt in, and the code
 * then sits in a collapsed details region.
 *
 * The message shown is never trusted blindly: an outage, or any message that
 * reads like infrastructure, renders fixed copy through `webErrorMessage`.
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
        data-console-ds=""
        className={cn('text-body space-y-0.5', className)}
      >
        {title ? <p className="text-fg font-medium">{title}</p> : null}
        <p className="text-fg-muted">{message}</p>
        {error.referenceId ? (
          <AppErrorCode code={`Reference ${error.referenceId}`} />
        ) : null}
        {showCode ? <AppErrorDetails code={error.code} /> : null}
        {action ? <div className="pt-1">{action}</div> : null}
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
          {message}
        </p>
        {error.referenceId ? (
          <AppErrorCode
            code={`Reference ${error.referenceId}`}
            className="mt-1"
          />
        ) : null}
        {showCode ? (
          <AppErrorDetails code={error.code} className="mt-1" />
        ) : null}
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

/** The error's code in a collapsed region, for operator surfaces only. */
function AppErrorDetails({
  code,
  className,
}: {
  code: string
  className?: string
}) {
  return (
    <details className={className}>
      <summary className="text-caption text-fg-muted cursor-pointer">
        Details
      </summary>
      <AppErrorCode code={code} className="mt-1" />
    </details>
  )
}

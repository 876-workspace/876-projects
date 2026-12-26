'use client'

import { AppError } from '@/design-system/layout/app-error'
import { Button } from '@/design-system/primitives/button'

/** The notice a list shows when Core could not return its page, with a retry. */
export function ViewListError({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry: () => void
}) {
  return (
    <AppError
      title={title}
      error={{ code: 'views/list-failed', message }}
      variant="banner"
      action={
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      }
    />
  )
}

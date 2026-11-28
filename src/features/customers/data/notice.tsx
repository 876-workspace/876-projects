import type { ReactNode } from 'react'

export function LoadError({ message }: { message: string }): ReactNode {
  return (
    <div
      role="alert"
      data-testid="load-error"
      className="border-destructive/40 text-destructive rounded border p-4 text-sm"
    >
      {message}
    </div>
  )
}

import type { ReactNode } from 'react'

import { Label } from '@/design-system/forms/label'

/** One labelled control of a form in a dialog, the label above it. */
export function FormField({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string
  htmlFor: string
  required?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={htmlFor}>
        {label}
        {required ? null : (
          <span className="text-fg-muted font-normal"> (optional)</span>
        )}
      </Label>
      {children}
    </div>
  )
}

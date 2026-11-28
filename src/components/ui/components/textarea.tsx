import * as React from 'react'

import { cn } from '../lib/utils.js'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-line-strong bg-raised placeholder:text-fg-faint focus-visible:border-accent-solid focus-visible:ring-(--projects-focus) aria-invalid:border-bad aria-invalid:ring-bad/25 flex field-sizing-content min-h-16 w-full rounded-control border px-3 py-2 text-body shadow-control transition-[color,box-shadow] outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2',
        className
      )}
      {...props}
    />
  )
}

export { Textarea }

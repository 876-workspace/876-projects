import * as React from 'react'

import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      data-console-ds=""
      className={cn(
        'border-line bg-raised text-fg placeholder:text-fg-faint aria-invalid:border-bad aria-invalid:ring-bad/25 md:text-body flex field-sizing-content min-h-20 w-full rounded-(--console-radius-control) border px-3.5 py-3 text-base transition-[color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2',
        className
      )}
      {...props}
    />
  )
}

export { Textarea }

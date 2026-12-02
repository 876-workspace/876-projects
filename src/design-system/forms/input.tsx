import * as React from 'react'
import { Input as InputPrimitive } from '@base-ui/react/input'

import { cn } from '@/lib/utils'

/*
 * Height and radius use the arbitrary-variable form so a caller's `h-8` or
 * `rounded-full` replaces them in cn() instead of fighting them in CSS order.
 * The phone keeps 16px text so iOS does not zoom the page on focus.
 */
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      data-console-ds=""
      className={cn(
        'border-line bg-raised text-fg file:text-small file:text-fg placeholder:text-fg-faint aria-invalid:border-bad aria-invalid:ring-bad/25 md:text-body h-(--console-control) w-full min-w-0 rounded-(--console-radius-control) border px-3.5 py-1 text-base transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:font-medium focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2',
        className
      )}
      {...props}
    />
  )
}

export { Input }

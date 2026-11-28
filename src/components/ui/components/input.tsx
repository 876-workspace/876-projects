import * as React from 'react'
import { Input as InputPrimitive } from '@base-ui/react/input'

import { cn } from '../lib/utils.js'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        'border-line-strong bg-raised file:text-fg placeholder:text-fg-faint focus-visible:border-accent-solid focus-visible:ring-(--projects-focus) aria-invalid:border-bad aria-invalid:ring-bad/25 h-(--projects-control) w-full min-w-0 rounded-control border px-3 py-1 text-body shadow-control transition-[color,box-shadow,border-color] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-small file:font-medium focus-visible:ring-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2',
        className
      )}
      {...props}
    />
  )
}

export { Input }

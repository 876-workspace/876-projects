'use client'

import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'

import { cn } from '@/lib/utils'

function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      data-console-ds=""
      className={cn('grid w-full gap-4', className)}
      {...props}
    />
  )
}

/* 20 round. Selected is a charcoal ring around a charcoal centre. */
function RadioGroupItem({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      data-console-ds=""
      className={cn(
        'group/radio-group-item peer border-line-strong bg-raised aria-invalid:border-bad aria-invalid:ring-bad/25 aria-invalid:aria-checked:border-accent-solid data-checked:border-accent-solid relative flex aspect-square size-5 shrink-0 rounded-full border outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 data-checked:border-2',
        className
      )}
      {...props}
    >
      <RadioPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="flex size-full items-center justify-center"
      >
        <span className="bg-accent-solid size-2.5 rounded-full" />
      </RadioPrimitive.Indicator>
    </RadioPrimitive.Root>
  )
}

export { RadioGroup, RadioGroupItem }

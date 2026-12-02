import * as React from 'react'

import { cn } from '@/lib/utils'
import { ChevronDownIcon } from '@/components/ui/icons'

type NativeSelectProps = Omit<React.ComponentProps<'select'>, 'size'> & {
  size?: 'sm' | 'default'
  /**
   * `field` is a form field. `segment` is the raised active piece inside a
   * filled track, and `quiet` is muted text inside the same track, as in the
   * page period control.
   */
  variant?: 'field' | 'segment' | 'quiet'
  /** An icon drawn inside the start of the control, such as a calendar. */
  leading?: React.ReactNode
}

function NativeSelect({
  className,
  size = 'default',
  variant = 'field',
  leading,
  ...props
}: NativeSelectProps) {
  return (
    <div
      className={cn(
        'group/native-select relative w-fit has-[select:disabled]:opacity-50',
        className
      )}
      data-slot="native-select-wrapper"
      data-console-ds=""
      data-size={size}
      data-variant={variant}
    >
      {leading && (
        <span
          aria-hidden="true"
          data-slot="native-select-leading"
          className="text-fg-muted pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 [&_svg]:size-4"
        >
          {leading}
        </span>
      )}
      <select
        data-slot="native-select"
        data-size={size}
        data-variant={variant}
        data-leading={leading ? '' : undefined}
        className="border-line bg-raised text-body text-fg placeholder:text-fg-faint aria-invalid:border-bad aria-invalid:ring-bad/25 data-[variant=quiet]:text-fg-muted data-[variant=quiet]:hover:text-fg h-(--console-control) w-full min-w-0 appearance-none truncate rounded-(--console-radius-control) border py-1 pr-9 pl-3.5 transition-[color,box-shadow] outline-none select-none focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:pointer-events-none disabled:cursor-not-allowed aria-invalid:ring-2 data-[leading]:pl-8 data-[size=sm]:h-(--console-control-sm) data-[variant=quiet]:[field-sizing:content] data-[variant=quiet]:border-transparent data-[variant=quiet]:bg-transparent data-[variant=quiet]:pr-8 data-[variant=quiet]:pl-2.5 data-[variant=segment]:[field-sizing:content] data-[variant=segment]:rounded-(--console-radius-sm) data-[variant=segment]:border-transparent data-[variant=segment]:font-medium data-[variant=segment]:shadow-(--console-shadow-control)"
        {...props}
      />
      <ChevronDownIcon
        className="text-fg-muted pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 select-none group-data-[variant=quiet]/native-select:right-2.5 group-data-[variant=quiet]/native-select:size-3.5"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  )
}

function NativeSelectOption({
  className,
  ...props
}: React.ComponentProps<'option'>) {
  return (
    <option
      data-slot="native-select-option"
      className={cn('bg-raised text-fg', className)}
      {...props}
    />
  )
}

function NativeSelectOptGroup({
  className,
  ...props
}: React.ComponentProps<'optgroup'>) {
  return (
    <optgroup
      data-slot="native-select-optgroup"
      className={cn('bg-raised text-fg', className)}
      {...props}
    />
  )
}

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption }

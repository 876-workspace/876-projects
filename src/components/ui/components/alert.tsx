import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '../lib/utils.js'
import type { ToneName } from '@/design-system/primitives/tone'

const VARIANT_TONE: Record<
  NonNullable<VariantProps<typeof alertVariants>['variant']>,
  ToneName
> = {
  default: 'info',
  destructive: 'negative',
  info: 'info',
  success: 'positive',
  warning: 'warning',
}

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 overflow-hidden rounded-panel border border-(--tone-line) bg-(--tone-soft) py-3 ps-5 pe-4 text-left text-body text-fg before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-(--tone) has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-(--tone-fg) *:[svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: '',
        destructive: '',
        info: '',
        success: '',
        warning: '',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

function Alert({
  className,
  variant = 'default',
  tone,
  ...props
}: React.ComponentProps<'div'> &
  VariantProps<typeof alertVariants> & { tone?: ToneName }) {
  const resolvedTone = tone ?? VARIANT_TONE[variant ?? 'default']
  return (
    <div
      data-slot="alert"
      data-tone={resolvedTone}
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        'text-(--tone-fg) font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-fg',
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        'text-fg-body [&_a]:hover:text-fg text-small text-balance md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_p:not(:last-child)]:mb-4',
        className
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-action"
      className={cn('absolute top-2.5 right-3', className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }

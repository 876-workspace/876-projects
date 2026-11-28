import type * as React from 'react'
import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { cva } from 'class-variance-authority'

import { cn } from '../lib/utils.js'
import type { ToneName } from '@/design-system/primitives/tone'

/*
 * Status pill (`.ds-status`, D06): tinted fill, tone text, tone inset border
 * and solid dot. `tone` picks the colour (seven tones or semantic aliases)
 * and `variant` picks the form (`pill`, `dot`, `outline`, `link`).
 *
 * Legacy semantic variants (`default`, `secondary`, `destructive`, `info`,
 * `success`, `warning`, `ghost`) map directly onto the corresponding tone and
 * tinted pill so existing callers adopt the apps theme seamlessly.
 */
const badgeVariants = cva(
  'group/badge w-fit shrink-0 overflow-hidden transition-[background-color,color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-(--projects-focus) [&>svg]:pointer-events-none [&>svg]:size-3!',
  {
    variants: {
      variant: {
        pill: 'ds-status [a]:hover:shadow-raised',
        dot: 'ds-status',
        outline: 'ds-status [a]:hover:bg-hover',
        link: 'text-caption text-accent-fg inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline',
      },
    },
    defaultVariants: {
      variant: 'pill',
    },
  }
)

type BadgeFormVariant = 'pill' | 'dot' | 'outline' | 'link'
type LegacyBadgeVariant =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'info'
  | 'success'
  | 'warning'
  | 'ghost'
type BadgeVariant = BadgeFormVariant | LegacyBadgeVariant

const LEGACY_VARIANT_TONE: Partial<Record<BadgeVariant, ToneName>> = {
  default: 'neutral',
  secondary: 'neutral',
  ghost: 'neutral',
  destructive: 'negative',
  info: 'info',
  success: 'positive',
  warning: 'warning',
}

function normalizeVariant(variant: BadgeVariant): BadgeFormVariant {
  if (
    variant === 'pill' ||
    variant === 'dot' ||
    variant === 'outline' ||
    variant === 'link'
  ) {
    return variant
  }
  return 'pill'
}

type BadgeProps = useRender.ComponentProps<'span'> & {
  variant?: BadgeVariant
  /** The pill's colour. Derived from legacy variant or defaults to `neutral` (slate). */
  tone?: ToneName
}

type BadgeLook = { variant?: BadgeFormVariant; tone?: ToneName }

function Badge({
  className,
  variant = 'pill',
  tone,
  render,
  ...props
}: BadgeProps) {
  const form = normalizeVariant(variant)
  const resolvedTone: ToneName =
    tone ?? LEGACY_VARIANT_TONE[variant] ?? 'neutral'

  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>(
      {
        className: cn(badgeVariants({ variant: form }), className),
        'data-variant': form,
        'data-tone': resolvedTone,
      } as React.ComponentProps<'span'>,
      props
    ),
    render,
    state: {
      slot: 'badge',
      variant: form,
    },
  })
}

export { Badge, badgeVariants }
export type { BadgeLook, BadgeProps, BadgeVariant }

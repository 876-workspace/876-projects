import type * as React from 'react'
import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { cva } from 'class-variance-authority'

import { cn } from '@/lib/utils'

import type { ToneName } from './tone'

/*
 * The status pill (`.ds-status`, D06): a tinted fill, tone text, a tone edge
 * and a solid dot. `tone` picks the colour (a tone or a semantic alias) and
 * `variant` the form:
 * - `pill`: the tinted pill. The default.
 * - `dot`: the compact form for dense places, a dot and muted text, no fill.
 * - `outline`: a plain outlined pill with the tone dot, for open-ended values.
 * - `link`: text only, for a badge that is a link.
 */
const badgeVariants = cva(
  'group/badge w-fit shrink-0 overflow-hidden transition-[background-color,color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) [&>svg]:pointer-events-none [&>svg]:size-3!',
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

type BadgeVariant = 'pill' | 'dot' | 'outline' | 'link'

type BadgeProps = useRender.ComponentProps<'span'> & {
  variant?: BadgeVariant
  /** The pill's colour. Neutral (slate) when omitted. */
  tone?: ToneName
}

/** The props a status maps to, for lookup tables of statuses. */
type BadgeLook = { variant?: BadgeVariant; tone?: ToneName }

function Badge({
  className,
  variant = 'pill',
  tone = 'neutral',
  render,
  ...props
}: BadgeProps) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>(
      {
        className: cn(badgeVariants({ variant }), className),
        'data-console-ds': '',
        'data-variant': variant,
        'data-tone': tone,
      } as React.ComponentProps<'span'>,
      props
    ),
    render,
    state: {
      slot: 'badge',
      variant,
    },
  })
}

export { Badge, badgeVariants }
export type { BadgeLook, BadgeProps, BadgeVariant }

import type * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

import type { ToneName } from './tone'

/*
 * `soft` is a round tile with the tone's soft fill and a tone glyph. `solid`
 * is the destination icon (D05): the tone fill, a white glyph and the icon
 * radius, used only in navigation lists, never in tables. Sizes: sm 28, md 29
 * (the iOS list icon), lg 44, xl 58 (hero cards).
 */
const iconTileVariants = cva(
  'inline-flex shrink-0 items-center justify-center [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        soft: 'rounded-(--console-radius-pill) bg-(--tone-soft) text-(--tone-fg)',
        solid: 'bg-(--tone) text-on-tone',
      },
      size: {
        sm: "size-7 [&_svg:not([class*='size-'])]:size-4",
        md: "size-(--console-list-icon) [&_svg:not([class*='size-'])]:size-[17px]",
        lg: "size-11 [&_svg:not([class*='size-'])]:size-[22px]",
        xl: "size-[58px] [&_svg:not([class*='size-'])]:size-[30px]",
      },
    },
    compoundVariants: [
      {
        variant: 'solid',
        size: ['sm', 'md'],
        className: 'rounded-(--console-radius-icon)',
      },
      {
        variant: 'solid',
        size: 'lg',
        className: 'rounded-[calc(var(--console-radius-icon)*1.5)]',
      },
      {
        variant: 'solid',
        size: 'xl',
        className: 'rounded-[calc(var(--console-radius-icon)*2)]',
      },
    ],
    defaultVariants: {
      variant: 'soft',
      size: 'md',
    },
  }
)

/** A tone tile holding one icon: soft (round, tinted) or solid (destination). */
function IconTile({
  tone = 'neutral',
  variant = 'soft',
  size = 'md',
  className,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof iconTileVariants> & { tone?: ToneName }) {
  return (
    <span
      data-slot="icon-tile"
      data-console-ds=""
      data-tone={tone}
      data-variant={variant}
      className={cn(iconTileVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { IconTile, iconTileVariants }

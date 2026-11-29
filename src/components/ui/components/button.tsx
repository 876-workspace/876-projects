import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '../lib/utils.js'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-(--projects-radius-control) border border-transparent bg-clip-padding text-body font-medium whitespace-nowrap transition-[background-color,color,box-shadow,border-color,transform] outline-none select-none focus-visible:ring-2 focus-visible:ring-(--projects-focus) active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-bad aria-invalid:ring-2 aria-invalid:ring-bad/25 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Charcoal primary action (D02); colour never marks a button except destructive.
        default:
          'bg-action text-action-fg shadow-(--projects-shadow-primary) hover:bg-action-hover',
        secondary:
          'bg-filled text-fg hover:bg-filled-hover aria-expanded:bg-filled-hover',
        outline:
          'border-line bg-raised text-fg shadow-(--projects-shadow-control) hover:bg-hover aria-expanded:bg-hover',
        ghost: 'text-fg hover:bg-hover aria-expanded:bg-hover',
        // Soft pink at rest, solid pink with white text on hover (D06/P1).
        destructive:
          'border-pink-line bg-pink-soft text-pink-fg hover:border-pink hover:bg-pink hover:text-on-tone aria-expanded:bg-pink aria-expanded:text-on-tone',
        link: 'text-accent-fg underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-(--projects-control) gap-2 px-3.5 in-data-[slot=button-group]:rounded-(--projects-radius-control) has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3',
        xs: "h-(--projects-control-xs) gap-1.5 rounded-(--projects-radius-sm) px-2.5 text-caption in-data-[slot=button-group]:rounded-(--projects-radius-sm) has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        sm: 'h-(--projects-control-sm) gap-1.5 px-3 text-small in-data-[slot=button-group]:rounded-(--projects-radius-control) has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5',
        lg: 'h-(--projects-control-lg) gap-2 px-4 in-data-[slot=button-group]:rounded-(--projects-radius-control) has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5',
        icon: 'size-(--projects-control) rounded-(--projects-radius-pill) in-data-[slot=button-group]:rounded-(--projects-radius-pill)',
        'icon-xs':
          "size-(--projects-control-xs) rounded-(--projects-radius-pill) in-data-[slot=button-group]:rounded-(--projects-radius-pill) [&_svg:not([class*='size-'])]:size-3.5",
        'icon-sm':
          'size-(--projects-control-sm) rounded-(--projects-radius-pill) in-data-[slot=button-group]:rounded-(--projects-radius-pill)',
        'icon-lg':
          'size-(--projects-control-lg) rounded-(--projects-radius-pill) in-data-[slot=button-group]:rounded-(--projects-radius-pill)',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }

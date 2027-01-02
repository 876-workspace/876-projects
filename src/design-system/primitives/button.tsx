import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { Spinner } from '@/components/ui/components/spinner'
import { cn } from '@/lib/utils'

/*
 * Height, radius and shadow use the arbitrary-variable form (`h-(--console-*)`)
 * instead of the named utilities: cn() only merges class groups it recognises,
 * so `h-control` would sit beside a caller's `h-8` and leave the winner to CSS
 * order, while `h-(--console-control)` is replaced like any other height.
 */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-(--console-radius-control) border border-transparent bg-clip-padding text-body font-medium whitespace-nowrap transition-[background-color,color,box-shadow,transform] outline-none select-none cursor-pointer disabled:cursor-default aria-disabled:cursor-default aria-busy:cursor-default focus-visible:ring-2 focus-visible:ring-(--console-focus) active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-bad aria-invalid:ring-2 aria-invalid:ring-bad/25 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // The primary action is charcoal; colour never marks a button except
        // the destructive one.
        default:
          'bg-action text-action-fg shadow-(--console-shadow-primary) hover:bg-action-hover',
        secondary:
          'bg-filled text-fg hover:bg-filled-hover aria-expanded:bg-filled-hover',
        outline:
          'border-line bg-raised text-fg shadow-(--console-shadow-control) hover:bg-hover aria-expanded:bg-hover',
        ghost: 'text-fg hover:bg-hover aria-expanded:bg-hover',
        // Soft pink at rest, solid pink once the pointer commits to it.
        destructive:
          'border-pink-line bg-pink-soft text-pink-fg hover:border-pink hover:bg-pink hover:text-on-tone aria-expanded:bg-pink aria-expanded:text-on-tone',
        link: 'text-accent-fg underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-(--console-control) gap-2 px-3.5 in-data-[slot=button-group]:rounded-(--console-radius-control) has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3',
        xs: "h-(--console-control-xs) gap-1.5 rounded-(--console-radius-sm) px-2.5 text-caption in-data-[slot=button-group]:rounded-(--console-radius-sm) has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        sm: 'h-(--console-control-sm) gap-1.5 px-3 text-small in-data-[slot=button-group]:rounded-(--console-radius-control) has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5',
        lg: 'h-(--console-control-lg) gap-2 px-4 in-data-[slot=button-group]:rounded-(--console-radius-control) has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5',
        // Icon buttons are round, as in the reference: 40 by default, 32 compact.
        icon: 'size-(--console-control) rounded-(--console-radius-pill) in-data-[slot=button-group]:rounded-(--console-radius-pill)',
        'icon-xs':
          "size-(--console-control-xs) rounded-(--console-radius-pill) in-data-[slot=button-group]:rounded-(--console-radius-pill) [&_svg:not([class*='size-'])]:size-3.5",
        'icon-sm':
          'size-(--console-control-sm) rounded-(--console-radius-pill) in-data-[slot=button-group]:rounded-(--console-radius-pill)',
        'icon-lg':
          'size-(--console-control-lg) rounded-(--console-radius-pill) in-data-[slot=button-group]:rounded-(--console-radius-pill)',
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
  loading,
  disabled,
  focusableWhenDisabled,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /**
     * Shows the loading ring over the label and ignores clicks. The button
     * keeps its width, colour, name and focus. Pass `false` while idle, not
     * `undefined`, so the label and ring can fade.
     */
    loading?: boolean
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-console-ds=""
      data-variant={variant}
      className={cn(
        loading !== undefined && 'relative aria-busy:cursor-default',
        buttonVariants({ variant, size, className })
      )}
      {...props}
      // A loading button is disabled to Base UI but stays focusable, so it
      // gets no `disabled` attribute: it neither fades nor drops focus.
      disabled={loading || disabled}
      focusableWhenDisabled={loading || focusableWhenDisabled}
      aria-busy={loading || props['aria-busy']}
    >
      {loading === undefined ? (
        children
      ) : (
        <>
          <span
            data-slot="button-label"
            className={cn(
              'inline-flex items-center justify-center gap-[inherit] transition-[opacity,scale] duration-160 motion-reduce:transition-none',
              loading && 'scale-96 opacity-0'
            )}
          >
            {children}
          </span>
          <Spinner
            decorative
            className={cn(
              'absolute inset-0 m-auto transition-[opacity,scale] duration-160 motion-reduce:transition-none',
              loading ? 'opacity-100' : 'scale-70 opacity-0'
            )}
          />
        </>
      )}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }

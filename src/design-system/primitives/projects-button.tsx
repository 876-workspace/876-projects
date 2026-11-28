import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

export type ProjectsButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'destructive'
  | 'link'
export type ProjectsButtonSize = 'sm' | 'md' | 'icon' | 'icon-sm'

/**
 * primary — charcoal with a soft lift (Create task, Review pricing).
 * secondary — filled neutral, no border (Share, Cancel, Export).
 * outline — raised white with a hairline (Reset, the round "…" and close buttons).
 * ghost — text only until hovered.
 * destructive — soft pink at rest, solid pink with white label on hover.
 * link — accent blue text link.
 */
const VARIANT_CLASSES: Record<ProjectsButtonVariant, string> = {
  primary: 'bg-action text-action-fg shadow-action hover:bg-action-hover',
  secondary: 'bg-filled text-fg hover:bg-filled-hover',
  outline:
    'border border-line bg-raised text-fg shadow-control hover:bg-hover hover:border-line-strong',
  ghost: 'text-fg hover:bg-hover',
  destructive:
    'border border-pink-line bg-pink-soft text-pink-fg hover:border-pink hover:bg-pink hover:text-on-tone',
  link: 'text-accent-fg underline-offset-4 hover:underline',
}

const SIZE_CLASSES: Record<ProjectsButtonSize, string> = {
  sm: 'h-control-sm px-3 text-caption',
  md: 'h-control px-3.5 text-small',
  icon: 'size-control rounded-full',
  'icon-sm': 'size-control-sm rounded-full',
}

export function projectsButtonClass(
  variant: ProjectsButtonVariant = 'primary',
  size: ProjectsButtonSize = 'md'
): string {
  return cn(
    'rounded-control inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-[background-color,color,box-shadow,border-color] duration-120 outline-none select-none focus-visible:ring-2 focus-visible:ring-(--projects-focus) disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size]
  )
}

type ProjectsButtonProps = {
  variant?: ProjectsButtonVariant
  size?: ProjectsButtonSize
  href?: string
  /** Optional so it can be a Base UI `render` element that receives its children. */
  children?: ReactNode
  className?: string
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>

/**
 * Projects-native button. Renders a link when `href` is set, a button
 * otherwise. Primary is charcoal (D02) — never blue or green.
 */
export function ProjectsButton({
  variant = 'primary',
  size = 'md',
  href,
  children,
  className,
  type = 'button',
  ...props
}: ProjectsButtonProps) {
  const classes = projectsButtonClass(variant, size)
  if (href) {
    const { disabled, ...linkProps } = props
    const anchorProps = linkProps as Omit<
      React.ComponentProps<typeof Link>,
      'href' | 'className' | 'children'
    >
    return (
      <Link
        href={href}
        className={cn(classes, className)}
        aria-disabled={disabled || undefined}
        {...anchorProps}
      >
        {children}
      </Link>
    )
  }
  return (
    <button type={type} className={cn(classes, className)} {...props}>
      {children}
    </button>
  )
}

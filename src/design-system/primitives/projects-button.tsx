import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

export type ProjectsButtonVariant =
  'primary' | 'secondary' | 'outline' | 'ghost'
export type ProjectsButtonSize = 'sm' | 'md' | 'icon' | 'icon-sm'

/**
 * primary — charcoal with a soft lift (Create task, Review pricing).
 * secondary — filled neutral, no border (Share, Cancel, Export).
 * outline — white with a hairline (Reset, the round "…" and close buttons).
 * ghost — text only until hovered.
 */
const VARIANT_CLASSES: Record<ProjectsButtonVariant, string> = {
  primary: 'bg-primary text-primary-fg shadow-primary hover:bg-primary/90',
  secondary: 'bg-secondary text-fg hover:bg-secondary-hover',
  outline: 'bg-surface text-fg border border-line hover:border-line-strong',
  ghost: 'text-fg-muted hover:bg-hover hover:text-fg',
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
    'focus-visible:outline-info rounded-control inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors duration-120 select-none focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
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
 * otherwise. Primary is charcoal — never 876 blue.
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
    // Button-typed handlers are attachable to the anchor at runtime; React's
    // per-element handler generics cannot express the shared prop type.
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

import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@876/core/utils'

type ProjectsButtonVariant = 'primary' | 'secondary' | 'ghost'
type ProjectsButtonSize = 'sm' | 'md' | 'icon'

const VARIANT_CLASSES: Record<ProjectsButtonVariant, string> = {
  primary: 'bg-primary text-primary-fg hover:bg-primary/90 shadow-sm',
  secondary: 'bg-surface-2 text-fg border border-line hover:bg-sunken',
  ghost: 'text-fg-muted hover:bg-fg/[0.06] hover:text-fg',
}

const SIZE_CLASSES: Record<ProjectsButtonSize, string> = {
  sm: 'h-8 px-2.5 text-caption',
  md: 'h-8 px-3 text-small',
  icon: 'size-8',
}

export function projectsButtonClass(
  variant: ProjectsButtonVariant = 'primary',
  size: ProjectsButtonSize = 'md'
): string {
  return cn(
    'focus-visible:outline-info inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-control font-medium whitespace-nowrap transition-colors duration-120 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size]
  )
}

type ProjectsButtonProps = {
  variant?: ProjectsButtonVariant
  size?: ProjectsButtonSize
  href?: string
  children: ReactNode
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

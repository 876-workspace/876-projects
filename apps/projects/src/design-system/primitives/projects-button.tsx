import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@876/core/utils'

type ProjectsButtonVariant = 'primary' | 'secondary' | 'ghost'
type ProjectsButtonSize = 'sm' | 'md' | 'icon'

const VARIANT_CLASSES: Record<ProjectsButtonVariant, string> = {
  primary:
    'bg-primary text-primary-fg hover:bg-primary/90 shadow-[0_1px_2px_rgb(0_0_0/0.12)]',
  secondary: 'bg-surface text-fg border border-line hover:bg-surface-2',
  ghost: 'text-fg-muted hover:bg-fg/[0.06] hover:text-fg',
}

const SIZE_CLASSES: Record<ProjectsButtonSize, string> = {
  sm: 'h-7 px-2.5 text-[11.5px]',
  md: 'h-8 px-3 text-xs',
  icon: 'size-8',
}

export function projectsButtonClass(
  variant: ProjectsButtonVariant = 'primary',
  size: ProjectsButtonSize = 'md'
): string {
  return cn(
    'focus-visible:outline-info inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[9px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0',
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
    return (
      <Link
        href={href}
        className={cn(classes, className)}
        aria-disabled={disabled || undefined}
        {...linkProps}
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

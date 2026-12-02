'use client'

import type { CSSProperties } from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

import { useTheme } from '@/components/ui/components/theme'
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from '@/components/ui/icons'

/**
 * Toasts are white tiles on a hairline, lifted by the pop shadow. Tone shows on
 * the icon only, never the fill.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      data-console-ds=""
      icons={{
        success: <CircleCheckIcon className="text-good size-4" />,
        info: <InfoIcon className="text-data size-4" />,
        warning: <TriangleAlertIcon className="text-warn size-4" />,
        error: <OctagonXIcon className="text-bad size-4" />,
        loading: (
          <span className="inline-flex size-4 animate-spin">
            <Loader2Icon aria-hidden="true" className="size-4" />
          </span>
        ),
      }}
      style={
        {
          '--normal-bg': 'var(--console-raised)',
          '--normal-text': 'var(--console-fg)',
          '--normal-border': 'var(--console-border)',
          '--border-radius': 'var(--console-radius-panel)',
          '--width': '356px',
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'shadow-pop text-body',
          description: 'text-fg-muted text-small',
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
export { toast } from 'sonner'

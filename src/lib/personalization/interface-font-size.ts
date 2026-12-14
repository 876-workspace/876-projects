import 'server-only'

import { cache } from 'react'
import {
  INTERFACE_FONT_SIZE_KEY,
  interfaceFontSizeSchema,
  type InterfaceFontSize,
} from '@876/projects/preferences'
import { projects } from '@/lib/clients/projects'

export const INTERFACE_FONT_SIZE_LABELS: Readonly<
  Record<InterfaceFontSize, string>
> = {
  standard: 'Standard',
  large: 'Large',
  'extra-large': 'Extra large',
}

export const readInterfaceFontSize = cache(
  async (orgId: string, userId: string) => {
    const stored = await projects.preferences.retrieve(
      orgId,
      INTERFACE_FONT_SIZE_KEY,
      { userId }
    )
    if (!stored.data) return { data: null, error: stored.error }
    const parsed = interfaceFontSizeSchema.safeParse(stored.data.value)
    return {
      data: {
        value: parsed.success ? parsed.data : ('standard' as const),
        revision: stored.data.revision ?? 0,
      },
      error: null,
    }
  }
)

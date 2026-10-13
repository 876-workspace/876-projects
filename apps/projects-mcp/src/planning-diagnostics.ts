import type { z } from 'zod'
import type { trackingWarningSchema } from '@876/projects/contracts'

export function humanTitleWarnings(
  title: string,
  key?: string
): z.infer<typeof trackingWarningSchema>[] {
  const sequence = /^(?:M\d+\s*[:—-]|[A-Z]\s*[—:-]|Wave\s+\d+\b|Part\s+\d+\b)/i
  if (sequence.test(title))
    return [
      {
        code: 'projects/human-title-sequence',
        message:
          'This title starts with an execution-order prefix. Consider a recognizable milestone title; store ordering in position, dependencies or Steps. The submitted title was preserved.',
      },
    ]

  if (/^superseded\b/i.test(title))
    return [
      {
        code: 'projects/human-title-history',
        message:
          'Superseded planning belongs in plan revision history or a canceled Milestone. Preserve the human milestone title. The submitted title was preserved.',
      },
    ]

  if (title === key || /^(?:\.?\.?\/|[A-Za-z]:\\)\S+$/.test(title))
    return [
      {
        code: 'projects/human-title-identifier',
        message:
          'Consider a human milestone title instead of a key or path. Technical identity remains in metadata. The submitted title was preserved.',
      },
    ]

  return []
}

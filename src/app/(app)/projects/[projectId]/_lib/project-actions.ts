import { createElement } from 'react'

import {
  Duplicate,
  PaintBrush,
  RectangleStackIcon,
} from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PROJECT_APPEARANCE_COMMAND } from '@/features/projects/components/project-appearance'

/** Built once at module scope: action icons travel through the phone registry. */
const APPEARANCE_ICON = createElement(PaintBrush, { 'aria-hidden': true })
const TEMPLATE_ICON = createElement(RectangleStackIcon, { 'aria-hidden': true })
const CLONE_ICON = createElement(Duplicate, { 'aria-hidden': true })

/**
 * The project record's header actions (D05), for viewers who may edit:
 * Appearance, Save as template and Clone, in the overflow. Name and summary
 * stay editable in place, so the record has no Edit page.
 */
export function projectRecordActions(project: {
  id: string
  canEdit: boolean
}): PageAction[] {
  if (!project.canEdit) return []
  const base = `/projects/${encodeURIComponent(project.id)}`
  return [
    {
      id: 'project.appearance',
      kind: 'command',
      command: PROJECT_APPEARANCE_COMMAND,
      label: 'Appearance…',
      icon: APPEARANCE_ICON,
      placement: 'overflow',
    },
    {
      id: 'project.save-as-template',
      kind: 'link',
      href: `${base}/save-as-template`,
      label: 'Save as template',
      icon: TEMPLATE_ICON,
      placement: 'overflow',
    },
    {
      id: 'project.clone',
      kind: 'link',
      href: `${base}/clone`,
      label: 'Clone',
      icon: CLONE_ICON,
      placement: 'overflow',
    },
  ]
}

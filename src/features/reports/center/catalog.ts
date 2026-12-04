import type { ReportDefinition } from '@876/projects/reports'

export const CENTER_CATEGORIES = [
  { key: 'work', label: 'Work' },
  { key: 'projects-goals', label: 'Projects and Goals' },
  { key: 'time-budget', label: 'Time and budget' },
  { key: 'ai-delivery', label: 'AI delivery' },
  { key: 'engineering', label: 'Engineering' },
] as const

export type CenterCategoryKey = (typeof CENTER_CATEGORIES)[number]['key']

export type CenterReport = {
  key: string
  name: string
  description: string
  category: CenterCategoryKey
  href: string
}

const DEFINITION_CATEGORY: Record<string, CenterCategoryKey> = {
  issues: 'work',
  projects: 'projects-goals',
  time: 'time-budget',
  finance: 'time-budget',
  executions: 'ai-delivery',
  delivery: 'engineering',
}

export function centerReportOf(definition: ReportDefinition): CenterReport {
  return {
    key: definition.key,
    name: definition.name,
    description: definition.description,
    category: DEFINITION_CATEGORY[definition.category] ?? 'work',
    href: `/reports/${definition.key}`,
  }
}

/** Reports with their own page, because no report definition can render them. */
export const CUSTOM_REPORTS: ReadonlyArray<
  CenterReport & { modules: string[]; permission: string }
> = [
  {
    key: 'ai-delivery',
    name: 'AI delivery overview',
    description: 'Daily AI usage, cost and results for the period.',
    category: 'ai-delivery',
    href: '/reports/ai-delivery',
    modules: ['delivery'],
    permission: 'delivery.view',
  },
  {
    key: 'deployed',
    name: "What's deployed",
    description: 'Current production and staging deployments across units.',
    category: 'engineering',
    href: '/reports/deployed',
    modules: ['reports', 'projects'],
    permission: 'projects.view',
  },
]

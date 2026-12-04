import type { Issue } from '@876/projects/contracts'

import { InsightProgress } from '@/design-system/insights'

/** Sub-issues by workflow category; canceled work is its own segment. */
export function SubIssueProgress({
  subIssues,
  label,
}: {
  subIssues: readonly Issue[]
  label: string
}) {
  const count = (category: string) =>
    subIssues.filter((issue) => issue.state?.category === category).length
  const completed = count('completed')
  const started = count('started')
  const canceled = count('canceled')
  return (
    <InsightProgress
      label={label}
      completed={completed}
      total={subIssues.length}
      segments={[
        {
          key: 'completed',
          label: 'Done',
          value: completed,
          tone: 'positive',
        },
        {
          key: 'started',
          label: 'In progress',
          value: started,
          tone: 'info',
        },
        {
          key: 'not-started',
          label: 'Not started',
          value: subIssues.length - completed - started - canceled,
          tone: 'neutral',
        },
        {
          key: 'canceled',
          label: 'Canceled',
          value: canceled,
          tone: 'neutral',
        },
      ]}
    />
  )
}

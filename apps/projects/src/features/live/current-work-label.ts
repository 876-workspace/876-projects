import type { ActiveDeliveryScope } from '@876/projects/contracts'
import {
  isSemanticTaskClass,
  selectLiveHeadline,
} from '@876/projects/contracts'
import { formatDeliveryEventLabel } from '@/features/delivery/lib/event-display'

// Primary collapsed-card copy: what the agent is working on. Headline
// selection follows the work-structure precedence: the in-progress
// semantic task's activeForm, then the active step title, then the issue
// title. System tasks never become the headline. Lifecycle and event
// fallbacks remain for scopes without resolvable work.
export function currentWorkLabel(scope: ActiveDeliveryScope) {
  const current = (scope.progress.current ?? []).filter((task) =>
    isSemanticTaskClass(task.taskClass ?? null)
  )
  const issueTitle = scope.currentWork[0]?.issue.title ?? ''
  if (current.length > 0 || issueTitle) {
    const headline = selectLiveHeadline({
      tasks: current.map((task) => ({
        title: task.title,
        activeForm: task.activeForm ?? null,
        status: task.status,
        taskClass: task.taskClass ?? null,
        headlineEligible: task.headlineEligible,
      })),
      activeStepTitle:
        scope.currentWork[0]?.currentStep?.status === 'running'
          ? scope.currentWork[0].currentStep.title
          : null,
      issueTitle,
    })
    if (headline) return headline
  }
  const state = scope.lifecycle?.state
  if (state === 'ready-to-finalize') return 'Ready to finalize'
  if (state === 'needs-attention') return 'Needs attention'
  if (state === 'interrupted-recently') return 'Interrupted'
  if (state === 'verifying') return 'Verifying'
  if (state === 'waiting') return 'Waiting'
  if (state === 'handoff') return 'Handing off'
  if (state === 'blocked') return 'Blocked'
  if (state === 'paused') return 'Paused'
  if (state === 'completed-recently') return 'Completed'
  if (state === 'failed-recently') return 'Failed'
  const step = scope.currentWork[0]?.currentStep?.title
  if (step) return step
  const event = scope.recentEvents?.[0]
  if (event) return formatDeliveryEventLabel(event.type)
  return 'Working'
}

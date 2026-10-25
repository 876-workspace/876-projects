import { projects } from '@/lib/clients/projects'
import { remindersForTarget } from '@/features/projects/reminder-timing'
import { IssueRemindMe } from './issue-remind-me.js'

export async function IssueRemindMeData({ orgId, userId, issueId }: { orgId: string; userId: string; issueId: string }) {
  const result = await projects.reminders.list(orgId, userId)
  if (result.error) return null
  return <IssueRemindMe issueId={issueId} reminders={remindersForTarget(result.data?.data ?? [], { issueId })} />
}

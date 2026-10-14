/** Small, recurring instructions survive host context loss without inventing presence. */
export function trackingReminders(name: string, attributed: boolean): string[] {
  const reminders = [
    attributed
      ? 'During assigned work, keep this Execution’s native presence adapter active; verify its exact observed lease at work boundaries. Server activity is not a Live lease.'
      : 'If this tool is part of assigned work, restore or register its Projects assignment, native session and Execution; start the supported presence adapter and verify its observed Live lease. Reading an Issue alone does not start tracking.',
  ]
  if (
    /issue|development_work|development_session|execution_context|brief_context/.test(
      name
    )
  )
    reminders.push(
      'Maintain actionable Tasks; sync and read back changes when work starts, changes stage or completes. Restore existing assignment IDs after context loss.'
    )
  if (
    /github|development_link|development_reconcile|runs_complete|execution_report/.test(
      name
    )
  )
    reminders.push(
      'Track GitHub work too: link the branch, commits and PR to the Issue/Run, record check/review/merge evidence, and reconcile Tasks and the Execution Report. PR creation or update does not automatically complete the Run. If PR ready is the agreed outcome, record that outcome and remaining gates before truthful completion; otherwise keep working or record the precise wait. Stop native presence only after active work ends.'
    )
  if (/runs_update|run_steps|verification|run_tasks/.test(name))
    reminders.push(
      'Reconcile Tasks and the actual Run phase before progress replies and handoff; verification evidence and release gates remain separate.'
    )
  return reminders
}

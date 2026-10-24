export const RUNTIME_INVARIANT =
  '876 Projects: active execution. Presence is observed out-of-band; keep Run Tasks current and Run/Step stage truthful. Reconcile verification/evidence before status or handoff. A PR alone does not complete the Run. Server activity is not a Live lease.'

export const PR_METADATA_REMINDER =
  'Use descriptive PR metadata without internal Projects identifiers. Use Closes/Fixes #N only for a verified real GitHub Issue. Record branch, commits, PR and review evidence through Projects development links.'

export const COMPLETION_AUDIT =
  'Before handoff: reconcile Tasks and Run/Step state; record verification and development links; inspect child Reports and terminal states; submit the Execution Report; confirm the authorized outcome. Use the active finalizer in runs_complete, then complete the root Execution and stop native presence last. If waiting, record the precise wait.'

export function trackingReminders(name: string, attributed: boolean): string[] {
  const reminders = [
    attributed
      ? RUNTIME_INVARIANT
      : 'If this tool is part of assigned work, restore or register its Projects assignment, native session and Execution, and start the supported presence adapter. Reading an Issue alone does not start tracking.',
  ]
  if (
    !attributed &&
    /issue|development_work|development_session|execution_context|brief_context/.test(
      name
    )
  )
    reminders.push(
      'Maintain semantic native Tasks for substantive work with multiple meaningful steps. Supported mirrors own sync; use Projects Tasks only when unsupported. Task-mirror degradation is non-blocking; presence degradation always requires repair first. Restore existing assignment IDs after context loss.'
    )
  if (/github|development_link/.test(name)) reminders.push(PR_METADATA_REMINDER)
  if (/runs_complete|execution_report/.test(name))
    reminders.push(COMPLETION_AUDIT)
  return reminders
}

/** Reduced profiles use a single actionable reminder and at most one next hint. */
export function agentTrackingResult(
  result: import('./format').ToolResult,
  writeWithoutSession: boolean
): import('./format').ToolResult {
  let nextSeen = false
  const content = result.content.map((block) =>
    block.type !== 'text'
      ? block
      : {
          ...block,
          text: block.text
            .split('\n')
            .filter((line) => {
              if (!/^next:/i.test(line.trim())) return true
              if (nextSeen) return false
              nextSeen = true
              return true
            })
            .join('\n'),
        }
  )
  if (writeWithoutSession)
    content.push({
      type: 'text',
      text: 'No 876 session yet — call session_start when you begin implementation.',
    })
  return { ...result, content }
}

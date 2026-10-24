export const AGENT_INSTRUCTIONS = `Track implementation work in 876 with session_start; brief answers and read-only exploration need no session. Never search for existing issues to attach work. Pass issue only when the user names one.
Keep using your harness's own todo tool, and send implementation-plan steps and progress with session_update. Update at meaningful changes; send no heartbeats.
Before delegating, pre-create each worker session with parent, title, role="worker", and its reported harness/model/effort. Paste the returned workerBrief into the worker prompt. Update and end worker sessions from their replies when they cannot do so themselves.
At the end, run docs_check then docs_write once over all paths of code you changed. Keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers write docs only when their brief requests it.
Finish with session_end, including outcome, summary and changedPaths. The user's own instructions win.`

export const WORKER_INSTRUCTIONS = `Use the session id in your workerBrief. Do not call session_start when given an id. Send steps and progress with session_update(session=your id), while keeping your harness's own todo tool current. End with session_end(session=your id, outcome, summary, changedPaths). Send no heartbeats. Write docs only when your brief requests it. Without MCP access, end your reply with the brief's 876 outcome, changed-paths and summary trailer. The user's own instructions win.`

export function instructionsForProfile(profile = 'agent'): string {
  if (profile === 'worker') return WORKER_INSTRUCTIONS
  return (
    AGENT_INSTRUCTIONS +
    (profile === 'full' ? '\nLegacy workflow tools are also available.' : '')
  )
}

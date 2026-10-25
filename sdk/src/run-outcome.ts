type RunLike = { status: string; result?: string | null }
export function isTerminalRun(run: RunLike): boolean {
  return ['completed', 'failed', 'canceled'].includes(run.status)
}
export function isSuccessfulRun(run: RunLike): boolean {
  return isTerminalRun(run) && run.result === 'completed'
}
export function isInterruptedRun(run: RunLike): boolean {
  return isTerminalRun(run) && run.result === 'interrupted'
}
export function isFailedRun(run: RunLike): boolean {
  return (
    isTerminalRun(run) &&
    (run.result === 'failed' || (run.result == null && run.status === 'failed'))
  )
}

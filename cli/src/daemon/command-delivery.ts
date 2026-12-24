type DeliveredCommand = {
  id: string
  status: string
  createdAt: number
  expiresAt: number
  acknowledgedAt: number | null
}

/**
 * A remote launch command that no daemon took before it expired. Returns the
 * one-line reason recorded on the Execution, naming the machine and how long
 * the command waited, or null when the command was taken or is still in time.
 */
export function commandNotAcceptedDetail(
  machineLabel: string,
  command: DeliveredCommand,
  nowSeconds: number
): string | null {
  if (command.acknowledgedAt != null) return null
  const expired =
    command.status === 'expired' ||
    (command.status === 'pending' && nowSeconds >= command.expiresAt)
  if (!expired) return null
  const waited = Math.max(0, command.expiresAt - command.createdAt)
  return `${machineLabel} did not accept launch command ${command.id} within ${formatWait(waited)}; its daemon may be stopped or unable to reach Projects`
}

function formatWait(seconds: number): string {
  if (seconds < 120) return `${seconds}s`
  const minutes = Math.round(seconds / 60)
  return `${minutes} min`
}

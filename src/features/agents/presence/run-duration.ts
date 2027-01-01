/** Run length at a glance: "45m", "3h 25m", "2d 4h"; with seconds, "12s" and "4m 05s". */
export function formatRunDuration(seconds: number, precise = false): string {
  const total = Math.floor(Math.max(0, seconds))
  const minutes = Math.floor(total / 60)
  if (precise && minutes < 1) return `${total}s`
  if (minutes < 60)
    return precise
      ? `${minutes}m ${String(total % 60).padStart(2, '0')}s`
      : `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

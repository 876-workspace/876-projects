type Variant = 'started' | 'active' | 'completed' | 'failed' | 'observed'
const prefix: Record<Variant, string> = {
  started: 'Started',
  active: 'Active',
  completed: 'Completed',
  failed: 'Failed',
  observed: 'Last observed',
}
const units = {
  second: ['second', 'seconds'],
  minute: ['minute', 'minutes'],
  hour: ['hour', 'hours'],
  day: ['day', 'days'],
  week: ['week', 'weeks'],
} as const
function quantity(value: number, unit: keyof typeof units) {
  return `${value} ${units[unit][value === 1 ? 0 : 1]}`
}

/** Both timestamps are Unix seconds; callers use the server's clock. */
export function formatRelativeTime(
  then: number,
  now: number,
  variant?: Variant
) {
  const seconds = Math.max(0, Math.floor(now - then))
  let label: string
  if (seconds < 15) label = 'just now'
  else if (seconds < 60) label = `${quantity(seconds, 'second')} ago`
  else if (seconds < 3600)
    label = `${quantity(Math.floor(seconds / 60), 'minute')} ago`
  else if (seconds < 86400)
    label = `${quantity(Math.floor(seconds / 3600), 'hour')} ago`
  else if (seconds < 172800) {
    const hours = Math.floor(seconds / 3600) % 24
    label = `1 day${hours ? `, ${quantity(hours, 'hour')}` : ''} ago`
  } else if (seconds < 604800)
    label = `${quantity(Math.floor(seconds / 86400), 'day')} ago`
  else if (seconds < 3628800)
    label = `${quantity(Math.floor(seconds / 604800), 'week')} ago`
  else
    label = new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(then * 1000))
  return variant ? `${prefix[variant]} ${label}` : label
}

/** Both timestamps are Unix seconds; callers use the server's clock. */
export function formatCompactRelativeTime(
  then: number,
  now: number,
  variant?: Variant
) {
  const seconds = Math.max(0, Math.floor(now - then))
  let label: string
  if (seconds < 15) label = 'just now'
  else if (seconds < 60) label = `${Math.floor(seconds)} sec ago`
  else if (seconds < 3600) label = `${Math.floor(seconds / 60)} min ago`
  else if (seconds < 86400) label = `${Math.floor(seconds / 3600)} hr ago`
  else if (seconds < 172800) {
    const hours = Math.floor((seconds % 86400) / 3600)
    label = hours === 0 ? '1 day ago' : `1 day, ${hours} hr ago`
  } else if (seconds < 604800) {
    const days = Math.floor(seconds / 86400)
    label = `${days} day${days === 1 ? '' : 's'} ago`
  } else if (seconds < 3628800) {
    const weeks = Math.floor(seconds / 604800)
    label = `${weeks} week${weeks === 1 ? '' : 's'} ago`
  } else
    label = new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(then * 1000))
  return variant ? `${prefix[variant]} ${label}` : label
}

export function formatDuration(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60)
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

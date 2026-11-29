/** Calendar arithmetic for Team cycles; timestamps are Unix seconds. */
function localParts(timestamp: number, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestamp * 1000))
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value)
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second'),
  }
}

function localMidnight(date: Date, timezone: string): number {
  const target = date.getTime() / 1000
  let result = target
  // Resolve the timezone offset at the target instant, including DST changes.
  for (let i = 0; i < 4; i++) {
    const p = localParts(result, timezone)
    const represented =
      Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000
    const next = result + target - represented
    if (next === result) return result
    result = next
  }
  return result
}

export function cycleWindow(
  reference: number,
  timezone: string,
  startWeekday: number,
  durationWeeks: number,
  cooldownWeeks: number
) {
  const p = localParts(reference, timezone)
  const date = new Date(Date.UTC(p.year, p.month - 1, p.day))
  date.setUTCDate(
    date.getUTCDate() + ((startWeekday - date.getUTCDay() + 7) % 7)
  )
  const startsAt = localMidnight(date, timezone)
  date.setUTCDate(date.getUTCDate() + durationWeeks * 7)
  const endsAt = localMidnight(date, timezone)
  date.setUTCDate(date.getUTCDate() + cooldownWeeks * 7)
  return { startsAt, endsAt, nextStartsAt: localMidnight(date, timezone) }
}

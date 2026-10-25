export type ReminderQuickOption = 'later-today' | 'tomorrow' | 'next-week'

export function reminderQuickTime(option: ReminderQuickOption, now: Date): number {
  const at = new Date(now)
  at.setSeconds(0, 0)
  if (option === 'later-today') {
    at.setTime(now.getTime() + 3 * 60 * 60 * 1000)
    at.setMinutes(Math.ceil(at.getMinutes() / 15) * 15, 0, 0)
  } else if (option === 'tomorrow') {
    at.setDate(at.getDate() + 1)
    at.setHours(9, 0, 0, 0)
  } else {
    at.setDate(at.getDate() + ((8 - at.getDay()) % 7 || 7))
    at.setHours(9, 0, 0, 0)
  }
  return Math.floor(at.getTime() / 1000)
}

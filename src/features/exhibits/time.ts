/**
 * Timeline `at` and decision `decidedAt` are integers with no declared unit.
 * Every existing consumer (static HTML, Markdown export) reads them as Unix
 * seconds, so that is the only interpretation shown as a date, and only when
 * it lands between 2000 and 2100. Anything else (a day index, a sprint
 * number, milliseconds) is shown as the plain number rather than a wrong date.
 */
const MIN_SECONDS = 946684800
const MAX_SECONDS = 4102444800

export function formatPointInTime(at: number): {
  text: string
  iso: string | null
} {
  if (at >= MIN_SECONDS && at <= MAX_SECONDS) {
    const date = new Date(at * 1000)
    return { text: date.toISOString().slice(0, 10), iso: date.toISOString() }
  }
  return { text: `At ${at}`, iso: null }
}

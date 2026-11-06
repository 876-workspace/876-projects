/**
 * Run label by Issue and title. Run numbers count per Issue, so "Run #1"
 * alone is ambiguous; the attempt is only worth mentioning after the first.
 */
export function runLabel({
  issueIdentifier,
  title,
  number,
}: {
  issueIdentifier?: string | null
  title?: string | null
  number: number
}): string {
  const name = [issueIdentifier, title]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' · ')
  const attempt = number > 1 ? `attempt ${number}` : null
  return [name || `Run ${number}`, attempt && name ? attempt : null]
    .filter(Boolean)
    .join(' · ')
}

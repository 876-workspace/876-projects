import { z } from 'zod'

export const smartCommitCommandSchema = z.discriminatedUnion('action', [
  z.object({
    issueIdentifier: z.string().trim().min(1),
    action: z.literal('comment'),
    text: z.string().trim().min(1),
  }),
  z.object({
    issueIdentifier: z.string().trim().min(1),
    action: z.literal('time'),
    minutes: z.number().int().positive(),
  }),
  z.object({
    issueIdentifier: z.string().trim().min(1),
    action: z.literal('done'),
  }),
])

export type SmartCommitCommand = z.infer<typeof smartCommitCommandSchema>

export const smartCommitCommandsSchema = z.array(smartCommitCommandSchema)

/**
 * Parses duration strings like "2h", "30m", "1h 30m", "1.5h", "2d" into minutes.
 * Standard workday: 1d = 8h = 480m.
 */
export function parseDurationToMinutes(raw: string): number | null {
  const text = raw.trim().toLowerCase()
  if (!text) return null

  // Check single decimal hour format e.g. "1.5h"
  const decimalHourMatch = text.match(/^(\d+(?:\.\d+)?)\s*h(?:ours?)?$/)
  if (decimalHourMatch) {
    const hours = parseFloat(decimalHourMatch[1]!)
    if (isNaN(hours) || hours <= 0) return null
    return Math.round(hours * 60)
  }

  // Check composite parts e.g. "1d 2h 30m", "2h30m", "45m"
  const partRegex = /(\d+(?:\.\d+)?)\s*(d|days?|h|hours?|m|mins?|minutes?)/g
  let match: RegExpExecArray | null
  let totalMinutes = 0
  let matchedCount = 0

  while ((match = partRegex.exec(text)) !== null) {
    matchedCount++
    const value = parseFloat(match[1]!)
    const unit = match[2]!.charAt(0)
    if (isNaN(value) || value <= 0) continue

    if (unit === 'd') totalMinutes += Math.round(value * 8 * 60)
    else if (unit === 'h') totalMinutes += Math.round(value * 60)
    else if (unit === 'm') totalMinutes += Math.round(value)
  }

  return matchedCount > 0 && totalMinutes > 0 ? totalMinutes : null
}

const ISSUE_KEY_PATTERN = /[A-Za-z0-9_-]+-\d+/g
const COMMAND_START = /^\s*#(?:comment|time|done)\b/i

/**
 * Strips fenced code blocks, inline code, and blockquotes so examples
 * or past commit quotes don't trigger smart commits.
 */
function stripCodeAndQuotes(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/^>.*$/gm, ' ')
}

/**
 * Grammar for smart commits:
 * An issue key followed by one or more commands:
 * #comment <text>
 * #time <duration>
 * #done
 *
 * Example:
 * "PROJ-1 #comment Fixed the buffer overflow #time 2h 30m #done"
 */
export function parseSmartCommitCommands(
  commitMessage: string
): SmartCommitCommand[] {
  if (!commitMessage) return []
  const sanitized = stripCodeAndQuotes(commitMessage)
  const commands: SmartCommitCommand[] = []

  // Split or scan by lines or sentences
  // An issue identifier begins a command group
  // Regex to match: (ISSUE-KEY) followed by tokens
  const issueBlocks = sanitized.split(/\r?\n/)

  for (const line of issueBlocks) {
    const trimmed = line.trim()
    if (!trimmed) continue

    // A key opens a command group only when a command follows it directly.
    // Any other key in the line is plain text, so "#comment see PROJ-2" keeps
    // its whole comment.
    const issueMatches = Array.from(trimmed.matchAll(ISSUE_KEY_PATTERN)).filter(
      (match) =>
        COMMAND_START.test(trimmed.slice(match.index! + match[0].length))
    )
    if (issueMatches.length === 0) continue

    for (let i = 0; i < issueMatches.length; i++) {
      const match = issueMatches[i]!
      const issueIdentifier = match[0].toUpperCase()
      const startIndex = match.index! + match[0].length
      const endIndex =
        i + 1 < issueMatches.length ? issueMatches[i + 1]!.index! : trimmed.length
      const blockText = trimmed.slice(startIndex, endIndex).trim()

      if (!blockText) continue

      // Look for #commands inside blockText
      // #comment, #time, #done (case-insensitive)
      const commandRegex = /#(comment|time|done)\b/gi
      const cmdMatches = Array.from(blockText.matchAll(commandRegex))

      for (let j = 0; j < cmdMatches.length; j++) {
        const cmdMatch = cmdMatches[j]!
        const cmdName = cmdMatch[1]!.toLowerCase()
        const cmdArgStart = cmdMatch.index! + cmdMatch[0].length
        const cmdArgEnd =
          j + 1 < cmdMatches.length ? cmdMatches[j + 1]!.index! : blockText.length
        const argText = blockText.slice(cmdArgStart, cmdArgEnd).trim()

        if (cmdName === 'comment') {
          if (argText) {
            commands.push({
              issueIdentifier,
              action: 'comment',
              text: argText,
            })
          }
        } else if (cmdName === 'time') {
          const minutes = parseDurationToMinutes(argText)
          if (minutes !== null) {
            commands.push({
              issueIdentifier,
              action: 'time',
              minutes,
            })
          }
        } else if (cmdName === 'done') {
          commands.push({
            issueIdentifier,
            action: 'done',
          })
        }
      }
    }
  }

  return commands
}

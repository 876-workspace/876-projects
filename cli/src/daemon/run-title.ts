import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, resolve } from 'node:path'

const MAX_TITLE = 300
const MAX_BYTES = 64 * 1024

/** The first `# ` heading in markdown text, outside fenced code. */
export function firstHeading(text: string): string | undefined {
  let fenced = false
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    if (fenced) continue
    const match = /^# +(.+?)\s*#*\s*$/.exec(line)
    if (match?.[1]) return match[1].slice(0, MAX_TITLE)
  }
  return undefined
}

function candidatePaths(prompt: string, cwd: string): string[] {
  const paths: string[] = []
  for (const raw of prompt.split(/\s+/)) {
    const token = raw.replace(/^[`'"(<[]+|[`'"),;:>\]]+$/g, '')
    if (!token || /^[a-z][a-z0-9+.-]*:\/\//i.test(token)) continue
    const path = token.startsWith('~/')
      ? resolve(homedir(), token.slice(2))
      : isAbsolute(token)
        ? token
        : resolve(cwd, token)
    if (!paths.includes(path)) paths.push(path)
  }
  return paths
}

/**
 * The first `# ` heading of the first file the prompt names, or undefined.
 * Only regular files are read, and only their first 64 KiB.
 */
export async function titleFromPromptFile(
  prompt: string,
  cwd: string
): Promise<string | undefined> {
  for (const path of candidatePaths(prompt, cwd)) {
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) continue
    const text = await readFile(path, 'utf8').catch(() => null)
    if (text === null) continue
    const heading = firstHeading(text.slice(0, MAX_BYTES))
    if (heading) return heading
  }
  return undefined
}

/**
 * The title a launched execution carries. A Brief supplies its own title, so
 * none is sent; otherwise `--title`, then the heading of the file the prompt
 * names. Without any, the server derives one from the task. The `--name` slug
 * is never a title: it only names the tmux session.
 */
export async function resolveRunTitle(args: {
  brief?: string
  title?: string
  prompt: string
  cwd: string
}): Promise<string | undefined> {
  if (args.brief) return undefined
  return (
    args.title?.trim().slice(0, MAX_TITLE) ||
    (await titleFromPromptFile(args.prompt, args.cwd))
  )
}

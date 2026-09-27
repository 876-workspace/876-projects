import { fallbackInitials } from '@876/projects/delivery-catalog'
import { cn } from '@876/ui/lib/utils'
import Image from 'next/image'

/** Icon files actually bundled under `public/`; any other key renders initials. */
const BUNDLED_ICONS = new Set([
  'providers/anthropic',
  'providers/deepseek',
  'providers/google',
  'providers/meta',
  'providers/microsoft',
  'providers/mistral',
  'providers/moonshot',
  'providers/openai',
  'providers/openrouter',
  'providers/qwen',
  'providers/xai',
  'harnesses/chatgpt-web',
  'harnesses/claude-code',
  'harnesses/codex-cli',
  'harnesses/github-copilot',
  'harnesses/kilo-code',
  'harnesses/muse-code',
  'harnesses/opencode',
  'harnesses/vscode',
  'models/gemini',
])

// Single-colour marks are drawn black inside <img>, where currentColor cannot
// reach them, so they are inverted on the dark theme.
const MONOCHROME_ICONS = new Set([
  'providers/openai',
  'providers/openrouter',
  'providers/qwen',
  'providers/xai',
  'harnesses/chatgpt-web',
  'harnesses/codex-cli',
  'harnesses/kilo-code',
])

export function AiMark({
  iconKey,
  name,
  className,
}: {
  iconKey: string | undefined
  name: string
  className?: string
}) {
  if (iconKey && BUNDLED_ICONS.has(iconKey))
    return (
      <Image
        src={`/${iconKey}.svg`}
        alt=""
        aria-hidden
        width={16}
        height={16}
        unoptimized
        className={cn(
          'size-4 shrink-0 object-contain',
          MONOCHROME_ICONS.has(iconKey) && 'dark:invert',
          className
        )}
      />
    )

  return (
    <span
      aria-hidden
      className={cn(
        'bg-muted text-muted-foreground inline-flex size-4 shrink-0 items-center justify-center rounded text-[0.5rem] font-semibold',
        className
      )}
    >
      {fallbackInitials(name)}
    </span>
  )
}

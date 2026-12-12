import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Terminal } from '@/components/ui/icons'
import { resolveBrandIcon } from '@876/projects/shared/ai-branding/resolver'

/** A harness mark with its name available to assistive technology and on hover. */
export function HarnessMark({
  name,
  iconKey,
}: {
  name: string
  iconKey: string | null | undefined
}) {
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className="inline-flex shrink-0"
    >
      {iconKey && resolveBrandIcon(iconKey) ? (
        <AiBrandIcon iconKey={iconKey} name={name} size={14} />
      ) : (
        <Terminal aria-hidden className="size-3.5" />
      )}
    </span>
  )
}

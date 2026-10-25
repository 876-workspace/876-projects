import type { AnchorHTMLAttributes } from 'react'

// Component-browser tests mount without the Next router host.
export default function BrowserLink(
  props: AnchorHTMLAttributes<HTMLAnchorElement>
) {
  return <a {...props} />
}

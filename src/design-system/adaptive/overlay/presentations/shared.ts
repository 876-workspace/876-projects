import type * as React from 'react'

/** Focus goes back to the anchor when there is one, else Base UI's default (the opener). */
export function finalFocusTo(target: React.RefObject<HTMLElement | null>) {
  return () => target.current ?? true
}

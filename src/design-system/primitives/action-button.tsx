'use client'

import * as React from 'react'

import { Button } from './button'

/**
 * A button that shares a busy flag with other controls. While the work runs
 * it is disabled like its neighbours, and the one that was activated shows
 * the loading ring. A button that is the only one for its work takes
 * `loading` on `Button` instead.
 */
export function ActionButton({
  busy,
  disabled,
  onClick,
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'loading'> & { busy: boolean }) {
  const [activated, setActivated] = React.useState(false)

  // Forget a click that started nothing, so another button's work does not
  // put the ring here. The wait lets a form submit set the flag first.
  React.useEffect(() => {
    if (!activated || busy) return
    const timer = setTimeout(() => setActivated(false), 0)
    return () => clearTimeout(timer)
  }, [activated, busy])

  return (
    <Button
      {...props}
      loading={busy && activated}
      disabled={busy || disabled}
      onClick={(event) => {
        setActivated(true)
        onClick?.(event)
      }}
    />
  )
}

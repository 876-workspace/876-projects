import type { ReactNode } from 'react'

const BOX = 'mx-auto max-w-lg rounded border p-6 text-sm'

/** No session, or the sign-in link was invalid, expired or already used. */
export function PortalSignedOut({
  reason,
}: {
  reason: 'missing' | 'expired-link' | 'ended'
}): ReactNode {
  const copy = {
    missing: [
      'Sign in to continue',
      'Open the sign-in link from your email to view your project.',
    ],
    'expired-link': [
      'This sign-in link has expired',
      'Sign-in links work once and expire after 15 minutes. Ask your contact to send you a new one.',
    ],
    ended: [
      'Your session has ended',
      'For your security you were signed out. Open a fresh sign-in link from your email.',
    ],
  }[reason]
  return (
    <div
      className={BOX}
      role="status"
      data-testid={`portal-signed-out-${reason}`}
    >
      <h2 className="text-base font-semibold">{copy[0]}</h2>
      <p className="text-muted-foreground mt-2">{copy[1]}</p>
    </div>
  )
}

/** The contact is signed in but does not hold the capability for this page. */
export function PortalForbidden({ what }: { what: string }): ReactNode {
  return (
    <div className={BOX} role="alert" data-testid="portal-forbidden">
      <h2 className="text-base font-semibold">
        You don’t have access to {what}
      </h2>
      <p className="text-muted-foreground mt-2">
        Your account can’t open this page. If you need it, ask your contact to
        update your access.
      </p>
    </div>
  )
}

/** No live access to the engagement, or it does not exist (the API does not distinguish). */
export function PortalNotFound(): ReactNode {
  return (
    <div className={BOX} role="alert" data-testid="portal-not-found">
      <h2 className="text-base font-semibold">We couldn’t find that</h2>
      <p className="text-muted-foreground mt-2">
        It may have been removed, or your access may have ended.
      </p>
    </div>
  )
}

export function PortalEmpty({
  message,
  testId,
}: {
  message: string
  testId: string
}): ReactNode {
  return (
    <p
      className="text-muted-foreground rounded border p-4 text-sm"
      data-testid={testId}
    >
      {message}
    </p>
  )
}

export function PortalError({ message }: { message: string }): ReactNode {
  return (
    <div
      role="alert"
      data-testid="portal-error"
      className="border-destructive/40 text-destructive rounded border p-4 text-sm"
    >
      {message}
    </div>
  )
}

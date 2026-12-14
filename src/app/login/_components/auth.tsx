'use client'

import { useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'

import type { AuthMethod } from '@876/projects/auth'

import { AppLogo, AuthPageShell } from '@/components/ui/auth/index'

const subscribe = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

/** Local-identity sign-in: email/password and organization identifier. */
export function Auth({
  returnTo,
  authError,
  methods = [{ kind: 'password' }],
}: {
  returnTo: string
  authError?: string | null
  methods?: AuthMethod[]
}) {
  const oidc = methods.find((method) => method.kind === 'oidc')
  const password = methods.some((method) => method.kind === 'password')
  const router = useRouter()
  const [error, setError] = useState<string | null>(authError ?? null)
  const [submitting, setSubmitting] = useState(false)
  const hydrated = useSyncExternalStore(
    subscribe,
    clientSnapshot,
    serverSnapshot
  )

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setSubmitting(true)
    setError(null)
    try {
      const response = await fetch('/api/local/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: fields.get('email'),
          password: fields.get('password'),
          organizationId: fields.get('organizationId'),
        }),
      })
      const payload = (await response.json().catch(() => null)) as {
        error?: { code: string }
      } | null
      if (!response.ok) {
        setError(
          payload?.error?.code === 'projects/unauthorized'
            ? 'Sign-in failed. Check your email, password and organization.'
            : 'Sign-in failed. Please try again.'
        )
        return
      }
      router.replace(returnTo === '/' ? '/auth/complete' : returnTo)
      router.refresh()
    } catch {
      setError('Sign-in is unavailable. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthPageShell hideBrandMark>
      <div className="mx-auto w-full max-w-sm space-y-5">
        <div className="flex justify-center">
          <AppLogo name="Projects" />
        </div>
        <h1 className="text-center text-lg font-semibold">
          Sign in to Projects
        </h1>
        {authError && !password ? (
          <p role="alert" className="text-bad-fg text-sm">
            {authError}
          </p>
        ) : null}
        {oidc ? (
          <a
            href={`/api/auth/oidc/start?returnTo=${encodeURIComponent(returnTo)}`}
            className="bg-foreground text-background block w-full rounded-md px-3 py-2 text-center font-medium"
          >
            Continue with {oidc.label}
          </a>
        ) : null}
        {oidc && password ? (
          <p className="text-fg-muted text-center text-xs">or use a password</p>
        ) : null}
        {password || !oidc ? (
          <form onSubmit={submit} method="post" className="space-y-3">
            <fieldset disabled={!hydrated || submitting} className="space-y-3">
              <label className="block space-y-1 text-sm">
                <span className="text-fg-muted">Email</span>
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  className="border-line w-full rounded-md border px-3 py-2"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="text-fg-muted">Password</span>
                <input
                  type="password"
                  name="password"
                  required
                  minLength={12}
                  autoComplete="current-password"
                  className="border-line w-full rounded-md border px-3 py-2"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="text-fg-muted">Organization</span>
                <input
                  type="text"
                  name="organizationId"
                  required
                  placeholder="Organization identifier"
                  className="border-line w-full rounded-md border px-3 py-2"
                />
              </label>
              {error ? (
                <p role="alert" className="text-bad-fg text-sm">
                  {error}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={submitting}
                className="bg-foreground text-background w-full rounded-md px-3 py-2 font-medium disabled:opacity-60"
              >
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </fieldset>
          </form>
        ) : null}
      </div>
    </AuthPageShell>
  )
}

'use client'

import { createProjectsClient } from '@876/projects'
import type { AuthChallenge } from '@876/projects/auth'
import {
  AUTH_RETURN_TO_COOKIE,
  resolveRelativeReturnTo,
} from '@876/projects/shared/core/auth/return-to'
import {
  AppLogo,
  AuthFlow,
  AuthFooterLink,
  AuthPageShell,
  AuthProvider,
  type SocialProvider,
} from '@/components/ui/auth/index'
import Link from 'next/link'
import { useEffect } from 'react'

const SOCIAL_PROVIDERS: SocialProvider[] = ['google', 'microsoft', 'apple']
const authClient = createProjectsClient({ baseUrl: '/api' })

export function EmbeddedAuth({
  returnTo,
  authError,
  challenge,
}: {
  returnTo: string
  authError?: string | null
  challenge?: AuthChallenge | null
}) {
  useEffect(() => {
    const value = encodeURIComponent(resolveRelativeReturnTo(returnTo, '/'))
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${AUTH_RETURN_TO_COOKIE}=${value}; Path=/; Max-Age=600; SameSite=Lax${secure}`
  }, [returnTo])

  return (
    <AuthPageShell hideBrandMark>
      <AuthProvider
        config={{
          mode: 'enterprise',
          client: authClient.auth,
          appName: '876 Projects',
          appLogo: <AppLogo name="876 Projects" />,
          socialProviders: SOCIAL_PROVIDERS,
          initialChallenge: challenge,
          initialNotice: authError
            ? { type: 'error', message: authError }
            : undefined,
          onSuccess: () => {
            window.location.assign(
              `/auth/complete?returnTo=${encodeURIComponent(returnTo)}`
            )
          },
          onEmailVerificationRequired: () => false,
        }}
      >
        <AuthFlow />
      </AuthProvider>
      <AuthFooterLink>
        New to 876 Projects?{' '}
        <Link
          href="/register"
          prefetch={false}
          className="auth-link auth-link-primary"
        >
          Create a workspace
        </Link>
      </AuthFooterLink>
    </AuthPageShell>
  )
}

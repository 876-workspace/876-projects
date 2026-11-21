'use client'

import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import type { AuthChallenge } from '@876/projects/auth'

import {
  AuthActionRow,
  AuthHeader,
  Notice,
  OtpField,
  StepForm,
  SubmitButton,
} from './components'
import { useAuthUI } from './context'
import type { AuthFlowController } from './use-auth-flow'

const TITLES: Record<AuthChallenge['type'], string> = {
  email_verification: 'Verify your email',
  mfa_challenge: 'Enter your authenticator code',
  mfa_enrollment: 'Set up your authenticator',
  organization_selection: 'Choose an organization',
}

export function ChallengeStep({
  challenge,
  flow,
}: {
  challenge: AuthChallenge
  flow: AuthFlowController
}) {
  const { config, capabilities } = useAuthUI()
  const [code, setCode] = useState('')
  const busy = flow.state.status === 'submitting'
  const emailVerification = challenge.type === 'email_verification'

  function submitCode() {
    if (busy || code.length !== 6) return
    void flow.actions.submitChallenge({
      type: emailVerification ? 'email_verification' : 'mfa',
      code,
    })
  }

  return (
    <div className="max-sm:flex max-sm:flex-1 max-sm:flex-col">
      <AuthHeader appLogo={config.appLogo} title={TITLES[challenge.type]} />
      <div className="mt-5 space-y-4">
        {challenge.type === 'organization_selection' ? (
          <ul className="space-y-2">
            {challenge.organizations.map((organization) => (
              <li key={organization.id}>
                <button
                  type="button"
                  className="auth-btn auth-btn-neutral w-full"
                  disabled={busy}
                  onClick={() =>
                    void flow.actions.submitChallenge({
                      type: 'organization_selection',
                      organizationId: organization.id,
                    })
                  }
                >
                  {organization.name}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <StepForm onSubmit={submitCode}>
            {challenge.type === 'mfa_enrollment' && (
              <AuthenticatorSetup
                account={config.appName ?? '876'}
                qrCode={challenge.qrCode}
                secret={challenge.secret}
              />
            )}
            {emailVerification && (
              <p className="text-sm text-[var(--auth-muted)]">
                {challenge.email
                  ? `Enter the code sent to ${challenge.email}.`
                  : 'Enter the code sent to your email address.'}
              </p>
            )}
            <OtpField
              id="auth-challenge-code"
              name="code"
              value={code}
              autoFocus
              disabled={busy}
              onBlur={() => {}}
              onChange={setCode}
            />
            <AuthActionRow
              primary={
                <SubmitButton busy={busy} disabled={code.length !== 6}>
                  Verify
                </SubmitButton>
              }
            />
          </StepForm>
        )}
        <Notice notice={flow.state.notice} />
        <button
          type="button"
          className="auth-link"
          disabled={busy}
          onClick={() =>
            capabilities.collectsOrg
              ? flow.actions.goTo('org')
              : flow.actions.backToEmail()
          }
        >
          Start over
        </button>
      </div>
    </div>
  )
}

function AuthenticatorSetup({
  account,
  qrCode,
  secret,
}: {
  account: string
  qrCode: string
  secret: string
}) {
  const issuer = '876'
  const label = `${issuer}:${encodeURIComponent(account)}`
  const query = new URLSearchParams({
    secret: secret.replace(/\s+/g, ''),
    issuer,
  })
  const otpAuthUri = `otpauth://totp/${label}?${query}`

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--auth-muted)]">
        Scan this QR code with your authenticator app, then enter the code it
        generates.
      </p>
      <div className="mx-auto w-fit rounded-xl bg-white p-2">
        {qrCode ? (
          // Core supplies a data URI.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qrCode}
            alt="Authenticator QR code"
            width={160}
            height={160}
          />
        ) : (
          <QRCodeSVG
            value={otpAuthUri}
            size={160}
            role="img"
            title="Authenticator QR code"
          />
        )}
      </div>
      <details className="text-sm">
        <summary className="auth-link cursor-pointer">
          Enter the setup key manually
        </summary>
        <code className="mt-2 block font-mono break-all">{secret}</code>
      </details>
    </div>
  )
}

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AuthChallenge } from '@876/projects/auth'

import LoginPage from './page'

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  continueChallenge: vi.fn(),
  getAuthSession: vi.fn(),
}))
vi.mock('next/headers', () => ({ cookies: mocks.cookies }))
vi.mock('@/lib/auth/session', () => ({ getAuthSession: mocks.getAuthSession }))
vi.mock('@876/projects', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@876/projects')>()),
  createProjectsClient: () => ({
    auth: { continueChallenge: mocks.continueChallenge },
  }),
}))

beforeEach(() => vi.stubEnv('IDENTITY_PROVIDER', '876'))
afterEach(() => vi.unstubAllEnvs())

async function resume(challenge: AuthChallenge) {
  const cookies = new Map([
    ['876-auth-pending', { value: 'sealed.pending' }],
    [
      '876-auth-step',
      { value: Buffer.from(JSON.stringify(challenge)).toString('base64url') },
    ],
  ])
  mocks.cookies.mockResolvedValue(cookies)
  render(
    await LoginPage({
      searchParams: Promise.resolve({
        step: challenge.type,
        returnTo: '/requests',
      }),
    })
  )
}

it('resumes MFA from cookies, submits the code and renders the next challenge', async () => {
  const nextChallenge = {
    type: 'organization_selection',
    organizations: [{ id: 'org_1', name: 'Example Workspace' }],
  }
  mocks.continueChallenge.mockResolvedValueOnce({
    data: { object: 'auth_challenge', challenge: nextChallenge },
    error: null,
  })

  await resume({
    type: 'mfa_challenge',
    factor: { label: 'Authenticator app' },
  })

  expect(
    screen.getByRole('heading', { name: 'Enter your authenticator code' })
  ).toBeInTheDocument()
  expect(mocks.getAuthSession).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('6-digit code'), {
    target: { value: '123456' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
  expect(mocks.continueChallenge).toHaveBeenCalledWith({
    type: 'mfa',
    code: '123456',
  })
  expect(
    await screen.findByRole('button', { name: 'Example Workspace' })
  ).toBeInTheDocument()
})

it('resumes MFA enrollment with a locally rendered QR code when the cookie has no image', async () => {
  await resume({
    type: 'mfa_enrollment',
    qrCode: '',
    secret: 'JBSWY3DPEHPK3PXP',
  })
  expect(
    screen.getByRole('heading', { name: 'Set up your authenticator' })
  ).toBeInTheDocument()
  expect(
    screen
      .getByRole('img', { name: 'Authenticator QR code' })
      .tagName.toLowerCase()
  ).toBe('svg')
  expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument()
})

it('resumes email verification and shows retry feedback', async () => {
  mocks.continueChallenge.mockResolvedValueOnce({
    data: null,
    error: { code: 'auth/invalid-code', message: 'Try a new code.' },
  })
  await resume({ type: 'email_verification', email: 'p•••@example.com' })
  expect(
    screen.getByText('Enter the code sent to p•••@example.com.')
  ).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('6-digit code'), {
    target: { value: '123456' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
  expect(mocks.continueChallenge).toHaveBeenCalledWith({
    type: 'email_verification',
    code: '123456',
  })
  await waitFor(() =>
    expect(screen.getByText('Try a new code.')).toBeInTheDocument()
  )
})

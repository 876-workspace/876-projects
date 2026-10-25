/**
 * `local UI/auth` — Clerk-style embeddable auth UI for the 876 platform.
 *
 * Render an {@link AuthFlow} inside an {@link AuthProvider}, give it a configured
 * `@876/account` client and a `mode`, and it handles the entire progressive,
 * email-first authentication experience. Each app keeps ownership of its own
 * session; this package is presentation + flow logic only.
 *
 * @example
 * ```tsx
 * 'use client'
 * import { create876Client } from '@876/client'
 * import { AuthProvider, AuthFlow } from '@/components/ui/auth/index'
 *
 * const $876 = create876Client({ baseUrl: '/api' })
 *
 * export function ConsumerAuth() {
 *   return (
 *     <AuthProvider
 *       config={{
 *         mode: 'consumer',
 *         client: $876.auth,
 *         socialProviders: ['google'],
 *         onSuccess: () => { window.location.assign('/app') },
 *       }}
 *     >
 *       <AuthFlow />
 *     </AuthProvider>
 *   )
 * }
 * ```
 *
 * @module local UI/auth
 */

export { AuthProvider, useAuthUI } from './context.js'
export { AuthFlow } from './auth-flow.js'
export { useAuthFlow } from './use-auth-flow.js'
export type {
  AuthFlowController,
  FlowNotice,
  FlowStatus,
  FlowState,
} from './use-auth-flow.js'
export {
  AppLogo,
  AuthAlert,
  AuthFooterLink,
  AuthHeader,
  AuthPageShell,
  Field,
  FieldError,
  IdentityRow,
  Notice,
  OtpField,
  PasswordField,
  StepForm,
  StepShell,
  SubmitButton,
} from './components.js'
export { BusinessSignUpStep } from './business-sign-up-step.js'
export {
  EmailStep,
  OtpStep,
  PasswordStep,
  ProfileStep,
  RecoverStep,
  ResetPasswordStep,
  SocialButtons,
} from './steps.js'
export { resolveCapabilities, resolveLabels } from './capabilities.js'
export { createDefaultIdentifierResolver } from './resolve-identifier.js'
export type {
  AuthCapabilities,
  AuthIntent,
  AuthLabels,
  AuthMethod,
  AuthMode,
  AuthStep,
  AuthUIConfig,
  AuthUIEvent,
  IdentifierResolution,
} from './types.js'
export type { SDK876AuthClient, SocialProvider, User } from './types.js'

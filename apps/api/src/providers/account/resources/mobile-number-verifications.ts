import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions } from '@876/projects/shared/account/types/api'
import {
  mobileNumberVerificationApproveParamsSchema,
  mobileNumberVerificationCreateParamsSchema,
  mobileNumberVerificationSchema,
} from '@876/projects/shared/account/types/mobile-numbers'
import type {
  MobileNumberVerificationApproveParams,
  MobileNumberVerificationCreateParams,
  MobileNumberVerificationResult,
} from '@876/projects/shared/account/types/mobile-numbers'
import { validateParams } from '@876/projects/shared/account/validation'

import { MOBILE_NUMBERS_ENDPOINT } from './mobile-numbers.js'

/** `$876.mobileNumberVerifications.*` — provider-owned checks for the user's numbers. */
export function createMobileNumberVerificationsResource(runtime: SdkRuntime) {
  return {
    create(
      mobileNumberId: string,
      params: MobileNumberVerificationCreateParams,
      options?: RequestOptions
    ): Promise<MobileNumberVerificationResult> {
      const validation = validateParams(
        mobileNumberVerificationCreateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)
      return sendAuthRequest(
        runtime,
        'POST',
        `${MOBILE_NUMBERS_ENDPOINT}/${mobileNumberId}/verifications`,
        validation.data,
        mobileNumberVerificationSchema,
        options
      )
    },

    approve(
      mobileNumberId: string,
      verificationId: string,
      params: MobileNumberVerificationApproveParams,
      options?: RequestOptions
    ): Promise<MobileNumberVerificationResult> {
      const validation = validateParams(
        mobileNumberVerificationApproveParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)
      return sendAuthRequest(
        runtime,
        'POST',
        `${MOBILE_NUMBERS_ENDPOINT}/${mobileNumberId}/verifications/${verificationId}/approve`,
        validation.data,
        mobileNumberVerificationSchema,
        options
      )
    },
  }
}

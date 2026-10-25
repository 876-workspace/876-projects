import { buildClientQuery } from '@876/projects/shared/core/client/index'

import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions } from '@876/projects/shared/account/types/api'
import { sdk876FeatureListSchema } from '@876/projects/shared/account/types/features'
import type { FeatureListResult } from '@876/projects/shared/account/types/features'

export function createFeaturesResource(runtime: SdkRuntime) {
  return {
    evaluate(
      params: {
        organizationId?: string | undefined
        appSlug?: string | undefined
      } = {},
      requestOptions?: RequestOptions
    ): Promise<FeatureListResult> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/features/evaluate/me${buildClientQuery(params)}`,
        undefined,
        sdk876FeatureListSchema,
        requestOptions
      )
    },
  }
}

import {
  buildClientQuery,
  toCursorQuery,
  type CursorPageParams,
} from '@876/projects/shared/core/client/index'

import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions } from '@876/projects/shared/account/types/api'
import {
  sdk876ProductListSchema,
  sdk876ProductSchema,
} from '@876/projects/shared/account/types/products'
import type { ProductListResult, ProductResult } from '@876/projects/shared/account/types/products'

export function createProductsResource(runtime: SdkRuntime) {
  return {
    /** Lists products (with their prices). */
    list(
      params?: CursorPageParams & {
        appId?: string | undefined
        status?: 'active' | 'archived' | undefined
      },
      requestOptions?: RequestOptions
    ): Promise<ProductListResult> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/products${buildClientQuery({
          ...toCursorQuery(params),
          appId: params?.appId,
          status: params?.status,
        })}`,
        undefined,
        sdk876ProductListSchema,
        requestOptions
      )
    },

    /** Retrieves a product. */
    retrieve(
      productId: string,
      requestOptions?: RequestOptions
    ): Promise<ProductResult> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/products/${productId}`,
        undefined,
        sdk876ProductSchema,
        requestOptions
      )
    },
  }
}

import type { ClientHttpMethod } from '../../core/client/index.js'
import type { ServiceCredential } from '../../core/service-auth/client.js'

import type { Result } from './common.js'

/** Server-only credentials for one Billing request tier. */
export type BillingServerCredentials =
  | {
      accessToken: string
      credential?: never
      organizationId?: string
    }
  | {
      accessToken?: never
      credential: ServiceCredential
      organizationId?: never
    }
  | {
      accessToken?: never
      credential?: never
      organizationId?: never
      public: true
    }

/** Options for the server-only Billing transport. */
export type BillingServerClientOptions = BillingServerCredentials & {
  baseUrl?: string
  fetch?: typeof fetch
  requestId?: string
}

/** A versioned Billing API request made by a server-only compatibility caller. */
export interface BillingServerRequest {
  method?: ClientHttpMethod
  path: string
  body?: unknown
  query?: Record<string, boolean | number | string | undefined>
}

/** Result returned by the server-only Billing transport. */
export type BillingServerResult<T> = Result<T>

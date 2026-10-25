import type { TimeProvider } from './types.js'
import { create876TimeSessionClient } from '@876/time/session'
import { create876TimeOperatorClient } from '@876/time/operator'
import { serviceCredential } from '../../platform/service-credential.js'

export const time876: TimeProvider = {
  kind: '876',
  get enabled() {
    return Boolean(process.env.TIME_API_URL?.trim())
  },
  createClient: ({ accessToken, actorUserId, requestId }) =>
    actorUserId
      ? create876TimeOperatorClient({
          baseUrl: process.env.TIME_API_URL,
          credential: serviceCredential(),
          actorUserId,
          requestId,
        })
      : create876TimeSessionClient({
          baseUrl: process.env.TIME_API_URL,
          apiKey: process.env.API_876_SECRET_KEY?.trim(),
          accessToken,
          requestId,
        }),
}

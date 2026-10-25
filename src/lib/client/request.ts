'use client'

import { requestApiResult } from '@876/projects/shared/core/client/index'
import type { ClientResult } from '@/types/client'

export function request<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<ClientResult<T>> {
  return requestApiResult<T>(input, init)
}

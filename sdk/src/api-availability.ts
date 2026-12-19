import type { ClientError } from './types.js'

export function projectsApiUnavailable(
  baseUrl: string,
  status?: number
): ClientError {
  const reason =
    status === 402 ? '402 payment/quota' : (status ?? 'network error')
  return {
    code: 'projects/api-unavailable',
    message: `876 Projects API at ${baseUrl} is unavailable (${reason}). Check the hosting/database, or point eight76 at another server with \`eight76 login --url <url>\`.`,
  }
}

export function isProjectsOutageStatus(
  status: number,
  errorCode?: string
): boolean {
  return (
    status === 402 ||
    (status >= 500 &&
      status < 600 &&
      (!errorCode || errorCode === 'projects/internal-error'))
  )
}

export function isProjectsApiUnavailable(error: { code: string }): boolean {
  return (
    error.code === 'projects/api-unavailable' ||
    error.code === 'network/offline' ||
    error.code === 'network/timeout'
  )
}

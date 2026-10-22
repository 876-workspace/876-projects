'use client'

import dynamic from 'next/dynamic'
import 'swagger-ui-react/swagger-ui.css'

const SwaggerUI = dynamic(() => import('swagger-ui-react'), { ssr: false })

export function DocsApiExplorer({
  document,
}: {
  document: Record<string, unknown>
}) {
  return (
    <details className="border-line my-5 rounded border p-4">
      <summary className="cursor-pointer font-medium">API Explorer</summary>
      <p className="text-fg-muted my-3 text-[13px]">
        Browse the canonical API contract. Request execution is disabled.
      </p>
      <a
        className="underline"
        download="openapi.json"
        href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(document, null, 2))}`}
      >
        Download OpenAPI
      </a>
      <SwaggerUI
        spec={document}
        supportedSubmitMethods={[]}
        tryItOutEnabled={false}
        persistAuthorization={false}
        withCredentials={false}
        queryConfigEnabled={false}
        requestInterceptor={() => {
          throw new Error('Network requests are disabled in the Docs Explorer.')
        }}
      />
    </details>
  )
}

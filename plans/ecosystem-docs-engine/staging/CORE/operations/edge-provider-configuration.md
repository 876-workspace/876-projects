---
title: Edge provider configuration
summary: Configuring REQUEST_EDGE_PROVIDER across 876 sites so apps extract visitor IP and geo headers safely without header spoofing.
layer: operations
kind: config
sources:
  - packages/core/src/request-context/index.ts
  - apps/api/src/services/auth-telemetry.ts
replaces:
  - /root/projects/876/docs/deployment/edge-provider.md
---

# Edge provider configuration

Every 876 web application reads visitor IP and geographic metadata from its hosting edge's headers and forwards them to Core API on authentication and session mutations. Which host's headers are trusted is **explicit configuration, never request sniffing**, because headers such as `x-vercel-id` or `cf-ray` can be forged by any client.

## Keys

{% attribute name="REQUEST_EDGE_PROVIDER" type="enum" required=false in="env" default="none" %}
Selects the single hosting adapter whose IP and geo headers the site trusts. Must be set per deployed site (`console`, `876`, `enterprise`, `invoice`, and `api`). Any unset or unrecognized value resolves to `none`.

  {% enum-value value="vercel" %}Site is served by Vercel. Trusts `x-real-ip` (falling back to the first `x-forwarded-for` entry) and `x-vercel-ip-{country,country-region,city,latitude,longitude,timezone,postal-code}` (`city` percent-decoded).{% /enum-value %}
  {% enum-value value="netlify" %}Site is served by Netlify. Trusts `x-nf-client-connection-ip` and `x-nf-geo` (base64 JSON up to 4096 bytes containing city, country, subdivision, timezone, latitude, longitude, and postal code).{% /enum-value %}
  {% enum-value value="cloudflare" %}Traffic arrives through Cloudflare's orange-cloud proxy or a Cloudflare development tunnel. Trusts `cf-connecting-ip` and `cf-{ipcountry,region-code,region,ipcity,iplatitude,iplongitude,timezone,postal-code,asn,as-organization}`.{% /enum-value %}
  {% enum-value value="none" default=true %}Local development without a tunnel. Records no IP or geo metadata.{% /enum-value %}
{% /attribute %}

## Precedence

1. **Explicit environment configuration (`REQUEST_EDGE_PROVIDER`):** Normalized via trim + lowercase; any unknown string falls back to `none`.
2. **Strict single-adapter isolation:** Each adapter reads only its own provider's headers. Under `vercel`, visitor-supplied `cf-connecting-ip` or `x-nf-geo` headers are ignored completely. Unknown country placeholders (`XX`, `T1`) are discarded, and coordinates must match `^-?\d+(?:\.\d+)?$`.
3. **Common request headers:** All adapters additionally read `user-agent`, `origin`, `x-request-id`, and `Sec-CH-UA*` client hints (requested from browsers via `Accept-CH`).
4. **Core trust boundary:** Core API accepts forwarded `x-876-*` context headers (`REQUEST_CONTEXT_HEADERS`) only when the request carries a validated app API key (`trusted: true`); otherwise Core extracts headers from its own `REQUEST_EDGE_PROVIDER` setting (`trusted: false`).

{% callout type="caution" title="Cloudflare DNS-only warning" %}
Never set `REQUEST_EDGE_PROVIDER=cloudflare` on a DNS-only (grey-cloud) record. When traffic bypasses Cloudflare's proxy and reaches Vercel or Netlify directly, trusting `cf-*` headers allows any visitor to spoof their IP address and country.
{% /callout %}

## Examples

### Moving a site between hosting providers

Environment variable updates reach serverless functions only on a new deployment. When switching hosting providers across production:

1. Update `REQUEST_EDGE_PROVIDER` in the target host's environment variables on all five sites (`876`, `console`, `enterprise`, `invoice`, `api`).
2. Redeploy each site so functions load the new value.
3. Perform a test sign-in and confirm `auth_attempts` records a valid `ip_address` and `ip_country_code` (and `auth.capture` logs `has_ip: true`, `has_country: true`).

{% code language="bash" title="Example .env setting" %}
```bash
# Vercel production deployment
REQUEST_EDGE_PROVIDER=vercel

# Local development without Cloudflare Tunnel
REQUEST_EDGE_PROVIDER=none
```
{% /code %}

## Under the hood

{% under-the-hood title="Under the hood" targetEntity="module:packages/core/request-context" layer="internals" %}
`resolveEdgeProvider`, `extractRequestContext`, `readForwardedRequestContext`, and the 14 `REQUEST_CONTEXT_HEADERS` constants live in `packages/core/src/request-context/index.ts`. Core applies the trusted-bridge check inside `resolveRequestContext` in `apps/api/src/services/auth-telemetry.ts`.

{% source path="packages/core/src/request-context/index.ts" symbol="resolveEdgeProvider" role="owner" /%}
{% source path="packages/core/src/request-context/index.ts" symbol="REQUEST_CONTEXT_HEADERS" role="owner" /%}
{% source path="apps/api/src/services/auth-telemetry.ts" symbol="resolveRequestContext" role="enforcer" /%}
{% /under-the-hood %}

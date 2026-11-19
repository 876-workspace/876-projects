---
title: Sensitive field encryption and PIN hashing
summary: WorkOS Vault and local AES-256-GCM sealing providers, AAD context binding, fixed-width masking, peppered duplicate hashes, and scrypt PIN hashing.
layer: internals
kind: architecture
sources:
  - packages/core/src/crypto/secure-field.ts
  - apps/api/src/services/identification-secrets.ts
  - apps/api/src/platform/secure-field.ts
  - apps/api/src/platform/pin.ts
  - packages/data-protection/src/mask.ts
replaces:
  - /root/projects/876/docs/sensitive-field-encryption.md
---

# Sensitive field encryption and PIN hashing

Restricted identifiers (such as `jm.trn` and `intl.passport` in `user_identifications`, bank account numbers in Billing, and restricted onboarding answers) are sealed through `@876/core/crypto/secure-field`. Account PINs are one-way hashed with scrypt and never decrypted.

## Encrypted identification columns (`user_identifications`)

| Column | Type | Purpose |
| --- | --- | --- |
| `value_ciphertext` | `Text` | Provider-prefixed ciphertext of the normalized value (`wv1:...` or `la1:...`). |
| `value_key_id` | `String` | Provider key identifier when returned. |
| `value_provider` | `String` | Provider name that produced the ciphertext (`local_aesgcm`, `workos_vault`, etc.). |
| `value_last4` | `String(4)` | Last four normalized characters stored in the clear for key-free masking. |
| `value_hash` | `String` | `HMAC-SHA256(IDENTIFICATION_HASH_PEPPER, "{type}:{issuing_country}:{normalized_value}")` for duplicate detection without decrypting. |

`user_identifications` stores no plaintext `value` column.

## Sealing providers (`resolveSecureFieldProvider`)

Provider selection happens at startup in `packages/core/src/crypto/secure-field.ts`:

1. **WorkOS Vault (`WorkOSVaultProvider`, prefix `wv1:`):** Selected first whenever `WORKOS_VAULT_ENABLED=true` and a Vault client is injected, regardless of whether `SECURE_FIELD_KEY` is also set. Key material never enters the Node.js process. Each service passes a fixed per-service key context (`{ service: 'core' | 'billing' | 'work' }`) so Vault's key limit does not scale with organization count (tenant/record binding stays in AAD; future BYOK will use `{ organization_id }`).
2. **Local AES-256-GCM (`LocalAesGcmProvider`, prefix `la1:`):** Used in development and CI when `SECURE_FIELD_KEY` contains a base64-encoded 32-byte key. Emits `la1:<base64-12-byte-nonce>.<base64-ciphertext-plus-16-byte-tag>`.
3. **Fail-closed fallback (`UnconfiguredProvider`):** Used when neither Vault nor `SECURE_FIELD_KEY` is configured. Calling `seal` raises `SecureFieldError` rather than silently storing plaintext; existing ciphertexts cannot be unsealed either.

## Context binding (AAD)

{% rule id="core-secure-field-aad-binding" name="Ciphertexts are cryptographically bound to record identity" status="specified" %}
Every identification seal and unseal binds `{ user_id, type, issuing_country }` as authenticated associated data (AAD). Copying a ciphertext row onto another user or identifier type fails unsealing with `SecureFieldError`.
{% source path="apps/api/src/services/identification-secrets.ts" symbol="sealIdentificationValue" line=75 role="enforcer" /%}
{% source path="apps/api/src/services/identification-secrets.ts" symbol="revealIdentificationValue" line=117 role="enforcer" /%}
{% /rule %}

## Masking and duplicate detection

- **Fixed-width masking (`maskValue` in `packages/data-protection/src/mask.ts`):** Always emits four bullets plus the last three characters (`••••789`), derived from `value_last4` without touching the decryption key. Fixed width avoids leaking identifier length.
- **Peppered duplicate hash (`computeIdentificationHash`):** Computes `HMAC-SHA256` keyed by `IDENTIFICATION_HASH_PEPPER` over `{type}:{issuing_country}:{normalized_value}`. Raises `SecureFieldError` if the pepper is unset so small identifier spaces (such as 9-digit TRNs) cannot be brute-forced from a database dump.

## Configuration keys

| Environment variable | Default | Effect when unset |
| --- | --- | --- |
| `WORKOS_VAULT_ENABLED` | `false` | Skips WorkOS Vault and falls through to `SECURE_FIELD_KEY`. |
| `SECURE_FIELD_KEY` | `""` | Skips `LocalAesGcmProvider` and selects fail-closed `UnconfiguredProvider`. |
| `IDENTIFICATION_HASH_PEPPER` | `""` | `computeIdentificationHash` throws `SecureFieldError`; duplicate detection fails. |

*(Never commit or log values for `SECURE_FIELD_KEY` or `IDENTIFICATION_HASH_PEPPER`. Vault key context is fixed per service rather than read from an environment variable.)*

## Account PIN hashing (`apps/api/src/platform/pin.ts`)

Account PINs (`MIN_LENGTH = 4`, `MAX_LENGTH = 8`) are hashed with Node `crypto.scrypt` using `SCRYPT_N = 32768` (`2^15`), `SCRYPT_R = 8`, `SCRYPT_P = 1`, a 16-byte random salt, and a 32-byte derived key, stored as `scrypt$N$r$p$<base64-salt>$<base64-hash>`. `verifyPin` reads `N`, `r`, and `p` back from the stored string so cost increases do not invalidate existing PINs.

- **Explicit `maxmem` required:** `scrypt` at `N=32768, r=8` consumes ~32 MiB, which hits OpenSSL's default ceiling; `pin.ts` sets `maxmem = 128 * N * r * 2` explicitly so hashing does not fail with memory-limit errors.
- **Lockout policy:** `MAX_FAILED_ATTEMPTS = 5` consecutive failures lock PIN verification for `LOCKOUT_SECONDS = 900` (15 minutes), checked via `isLocked`, and each failure is recorded as a `pin_verify` / `failed` auth attempt.

## Used by

{% used-by targets=["guide:CORE/data-protection-overview", "business-rule:CORE/data-protection-reveal-and-access-grants", "workflow:CORE/onboarding-engine-and-sealing"] %}
- Core `user_identifications`, restricted onboarding answers, and PIN step-up verification (`apps/api`).
- Billing bank account sealing (`apps/billing-api/src/platform/secure-field.ts`) and Work sealing (`apps/work-api/src/platform/secure-field.ts`).
{% /used-by %}

## Implementation and decisions

{% source path="packages/core/src/crypto/secure-field.ts" symbol="resolveSecureFieldProvider" role="owner" /%}
{% source path="apps/api/src/services/identification-secrets.ts" symbol="computeIdentificationHash" role="enforcer" /%}
{% source path="apps/api/src/platform/pin.ts" symbol="hashPin" role="owner" /%}
{% source path="packages/data-protection/src/mask.ts" symbol="maskValue" role="owner" /%}
{% decision id="ADR-035" summary="Vault per-service key context (D12), dropped plaintext value column (D16), fixed-width masking (D01)" status="accepted" /%}

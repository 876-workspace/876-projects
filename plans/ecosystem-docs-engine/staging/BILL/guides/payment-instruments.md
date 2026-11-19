---
title: Payment instruments and payment intents
summary: How 876 Billing separates display metadata from sealed payment credentials, enforces PCI boundaries, and drives the payment intent lifecycle.
layer: guides
kind: concept
sources:
  - apps/billing-api/prisma/schema/payment-method.prisma
  - apps/billing-api/prisma/schema/payment-credential.prisma
  - apps/billing-api/prisma/schema/payment-intent.prisma
  - apps/billing-api/src/modules/payment-methods/payment-methods.routes.ts
  - apps/billing-api/src/modules/payment-methods/payment-methods.service.ts
  - apps/billing-api/src/modules/payment-intents/payment-intents.routes.ts
  - apps/billing-api/src/modules/payment-intents/payment-intents.service.ts
replaces:
  - /root/projects/876/docs/billing/payment-instruments.md
---

# Payment instruments and payment intents

876 Billing separates customer payment methods (safe display metadata) from sensitive credentials (processor tokens or vaulted bank account numbers) and coordinates collection through idempotent payment intents.

## Definition

Every payment method belongs to a customer and declares its credential storage mode according to its instrument type:

- **Processor token (`provider_token`):** Required for card and wallet payment methods. Billing stores only the opaque processor token reference, keeping Billing out of PCI DSS cardholder-data scope.
- **Sealed vault (`vault`):** Accepted only for bank account payment methods. Billing seals the bank account number with a tenant- and method-bound secure-field provider (WorkOS Vault in production, local AES-GCM in development) and discards the plaintext value. Attempting to vault a card number is rejected (`payment_method/card_number_not_accepted`).
- **No credential (omitted):** Required for manual instruments such as cash, bank transfer, cheque, wire, mobile money, point of sale, cash deposit, or other manual methods. Manual payment methods cannot carry a credential payload.

### Payment intent lifecycle

{% state-machine entity="PaymentIntent" initial="requires_payment_method" title="Payment intent lifecycle" %}
{% state id="requires_payment_method" label="Requires payment method" %}Intent created without an attached payment method.{% /state %}
{% state id="requires_confirmation" label="Requires confirmation" %}Payment method attached; awaiting confirmation.{% /state %}
{% state id="requires_action" label="Requires action" %}Customer or 3DS authentication required by processor.{% /state %}
{% state id="processing" label="Processing" %}Submitted to external payment processor awaiting final settlement.{% /state %}
{% state id="requires_capture" label="Requires capture" %}Funds authorized under manual capture mode, awaiting capture.{% /state %}
{% state id="succeeded" label="Succeeded" terminal=true %}Payment collected and safe method metadata snapshotted onto Payment.{% /state %}
{% state id="canceled" label="Canceled" terminal=true %}Intent canceled before completion.{% /state %}
{% transition from="requires_payment_method" to="requires_confirmation" event="Attach payment method" /%}
{% transition from="requires_confirmation" to="succeeded" event="Confirm (manual method)" sideEffects="Records PaymentAttempt and unapplied Payment with display metadata snapshot" /%}
{% transition from="requires_confirmation" to="processing" event="Confirm (provider method)" sideEffects="Transitions to processing; returns 503 payment/provider-unavailable until a live processor adapter is configured" /%}
{% transition from="processing" to="requires_action" event="Action required" /%}
{% transition from="processing" to="succeeded" event="Processor succeeded" /%}
{% transition from="requires_capture" to="succeeded" event="Capture" /%}
{% transition from="requires_confirmation" to="canceled" event="Cancel" /%}
{% transition from="succeeded" to="canceled" event="Cancel after success" allowed=false %}Use a refund instead of canceling a succeeded intent.{% /transition %}
{% /state-machine %}

## Invariants

- **Strict PCI data separation:** Payment methods persist safe display fields only — last four digits, card brand, expiry, masked routing details, and verification check results. Billing never accepts or stores full card numbers (PANs), card verification digits (CVV/CVC/CID), PIN data, magnetic track data, plaintext account numbers, sealed credential ciphertexts in responses, or provider client secrets.
- **Revocation on detach:** Detaching a payment method revokes and clears its linked credential and returns a tombstone record.
- **Separate permission granularity:** Managing stored payment methods requires dedicated `payment_methods:read` and `payment_methods:write` permissions, kept narrower than general `payments:read` and `payments:write` permissions used on payment intents and payment receipts.
- **Idempotent intent creation:** Creating a payment intent honors `Idempotency-Key` so retries never create duplicate collection attempts.
- **Manual vs provider confirmation:** Confirming a manual payment intent requires an active payment mode and an active deposit account matching the intent currency (else HTTP 422 `payment-intent/manual-settlement-unavailable`), then records a succeeded payment attempt and an unapplied payment holding only safe display metadata. Until a live processor adapter is wired, confirming a non-manual payment intent transitions it to `processing` and returns HTTP 503 (`payment/provider-unavailable`).

## Relationships

| Resource | Operations | Permissions |
| --- | --- | --- |
| Payment methods | List, create, retrieve, update, set default, detach, and list by customer | `payment_methods:read`, `payment_methods:write` |
| Payment intents | List, create, retrieve, confirm, capture, and cancel | `payments:read`, `payments:write` |

{% under-the-hood title="Under the hood" targetEntity="service:apps/billing-api" %}
Payment method (`/api/v1/organizations/:organizationId/payment-methods` and `/customers/:customerId/payment-methods`) and payment intent (`/api/v1/organizations/:organizationId/payment-intents`) routes, Zod schemas, and credential sealing live in `apps/billing-api/src/modules/payment-methods/` and `apps/billing-api/src/modules/payment-intents/`, backed by `payment-method.prisma`, `payment-credential.prisma`, and `payment-intent.prisma` (`PaymentCredentialType`: `BANK_ACCOUNT_NUMBER` | `PROVIDER_TOKEN`; `PaymentCredentialStorage`: `WORKOS_VAULT` | `LOCAL_KEY` | `PROVIDER_TOKEN`).

{% source path="apps/billing-api/prisma/schema/payment-method.prisma" symbol="PaymentMethod" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/payment-credential.prisma" symbol="PaymentCredential" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/payment-intent.prisma" symbol="PaymentIntent" role="owner" /%}
{% source path="apps/billing-api/src/modules/payment-methods/payment-methods.routes.ts" symbol="createPaymentMethodsRouter" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/payment-methods/payment-methods.service.ts" symbol="paymentMethodsService" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/payment-intents/payment-intents.routes.ts" symbol="createPaymentIntentsRouter" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/payment-intents/payment-intents.service.ts" symbol="paymentIntentsService" role="enforcer" /%}
{% /under-the-hood %}

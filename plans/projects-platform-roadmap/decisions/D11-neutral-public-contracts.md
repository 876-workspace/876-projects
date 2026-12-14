# Public SDKs and contracts stay provider-neutral; hosted code stays in the private package

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

Public code calls domain providers (providers.customers), never another domain's provider for it (not providers.billing.createClient().customers). The public SDK, routes and types name no 876 service, URL, package or secret. Hosted adapters, their configuration and validation live in @876/projects-provider-876.

## Consequences

A CI source check rejects private names in public code.

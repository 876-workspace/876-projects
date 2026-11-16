---
id: D15
status: proposed
date: 2026-11-16
---

# D15: Pages state country scope and never contain sensitive data

## Context

876 builds for the Caribbean: tax, currency, identification and invoice rules differ by country. Codex: "A Jamaican-specific rule should not silently become the default business rule for Trinidad and Tobago, Barbados, or the entire Caribbean." Console now stores secrets in WorkOS Vault, and 876 classifies data as Public, Internal, Confidential and Restricted.

## Decision

- `business-rule`, `workflow`, `message` and `config` pages gain an optional `regions` field: ISO country codes, or `all`. When it is set to particular countries, the reader shows "Applies in: Jamaica" under the lede. A rule that differs by country has one row per country in Cases and outcomes. Legal requirements cite their source by name.
- Pages that describe sensitive data (`integration`, `permissions`, `data-model`, and auth and secret `workflow` pages) gain a `dataHandling` field, at `standard` level and `reader` tier. It says what is stored, where, how it is protected, who can read it, and how long it is kept. It never contains values, identifiers, tokens or decrypted samples (DW-02 enforces this).

## Why

Both are cheap fields that prevent the two most expensive documentation mistakes for 876: a rule applied to the wrong country, and a secret in a page.

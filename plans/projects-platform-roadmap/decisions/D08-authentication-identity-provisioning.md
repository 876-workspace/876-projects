# Authentication is separate from identity and provisioning; commercial provisioning stays outside

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

Sign-in proves who someone is; the identity directory holds users, organizations and memberships; provisioning creates product defaults. Projects owns product provisioning (roles, workflows, views, modules). Accounts, subscriptions, entitlements and platform customer records are created by the 876 commercial platform, which then calls Projects provisioning. A sign-in never creates a customer or subscription.

## Consequences

Standalone installs need no commercial platform. Hosted signup orchestration lives in 876.

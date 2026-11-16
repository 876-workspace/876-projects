---
id: D14
status: proposed
date: 2026-11-16
---

# D14: A Project is something that ships on its own; features never become Projects; pages link across Projects instead of copying

## Context

On 2026-11-15 the releases run created ACCT, ENT, UI, PERS, WID, STOR, COMM, CRM, TIME, WORK, DOC, BILL and CORE under its D10: "every service, product and shared library that ships on its own gets a Project. An SDK lives in the Project of the thing it is a client of" (`plans/releases-and-shared-rules/plan.md` §5). The owner asked where Invoice's email templates fit, and whether guidance says when a Project is created.

## Decision

The documentation guidance states the rule, with its examples:

| Thing | Where it lives |
| ----- | -------------- |
| An app, service or library that deploys or publishes on its own | Its own Project |
| An SDK | The Project of the service it calls |
| A feature, screen, email template, reminder or business rule | A page (and Software entity) in its owner's Project |
| Background delivery, retries, providers | The owning service's Project (COMM for email and SMS) |
| Work spanning Invoice, Communications and Core | A Goal (or Initiative) with Issues in each Project, never a new Project |

- Pages live where their code lives (PD-D30). A page in one Project links to the related page in another and never copies it. Example: INV's "Send invoice reminders" links to COMM's "How email delivery works".
- Agents never create a Project. They propose one in their report when a new deployable unit appears.

## Why

The rule already exists for releases. Stating it in the documentation guidance stops agents inventing Projects such as "Invoice Email Integration", and keeps Stripe's one-product-per-API shape.

---
id: D01
status: accepted
date: 2026-11-13
---

# D01: No layers. Documentation follows the Software map, and understanding starts at the feature page

## Context

The first draft of this decision grouped page kinds into five layers (Map, Guides, Reference, Operations, History). The owner (2026-11-13): "I'm wondering if I should even think about it in layers, or if layers would cause too much complication, especially for one feature. Progressive documentation is to help me to understand what it is that I'm making. I may not be able to understand the code that I'm looking at, but I should be able to know what it does."

A person who wants to know how Bold works should open one page, not choose among five groups.

## Decision

- There are no layers. Nothing is named, stored or shown as a layer.
- Documentation is organized by the Software map, as it is today: Application, then Product Area, then Software Feature.
- **The feature page is where understanding starts.** It answers, on one page and in this order: what it does, how to use it, how it works, the rules it follows, what it changes, when it fails. Everything more detailed is a link from that page: the Business Rule pages, the Workflow page, the Subsystem behind it, the screen, the interface reference.
- A reader never needs to know what kind of page they are on. Page kinds and modes stay as authoring concepts for agents and templates.
- Reference pages (endpoints, SDK methods, data models) are reached from the feature or resource they belong to, and from a single "Reference" entry per Application for people who look things up directly. That entry is navigation, not a layer.

## Why

The owner's goal is to understand what the software does. One page per thing a person can name, with detail one link away, meets that goal without a classification to learn.

## Rejected

- Five layers: a classification the reader must learn before reading.
- Diátaxis's four types as navigation: the same objection.

## Amendments

- 2026-11-13: replaces "Five layers: Map, Guides, Reference, Operations, History" after the owner's feedback.
- 2026-11-14: amended by [D27](D27-docs-is-a-catalog-like-stripe.md) after the owner asked for Stripe-style documentation. Readers navigate products and their doc sets (Overview, Get started, Guides, Knowledge base, the reference sets, Changelog). "No layers" still holds for authoring: agents choose page kinds, nothing stores a doc set, and the feature page is still where understanding of a feature starts. The single "Reference" entry per Application is replaced by the product's reference tabs.

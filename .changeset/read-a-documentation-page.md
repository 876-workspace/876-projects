---
'@876/projects-mcp': minor
---

Read documentation pages as Markdown through `projects_read` (`docs_page.get`). The summary gives the page's headings and text length; detail reads return the text in 12,000-character parts cut at headings, with section reads by key. Pending drafts are shown only to readers who may read them, unreadable pages read as not found, and `docs.write` warns when a page changed since the caller read it.

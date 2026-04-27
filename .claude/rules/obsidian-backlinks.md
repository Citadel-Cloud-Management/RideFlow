# Obsidian Backlinks Rules

## Bidirectional Linking

All wiki pages in docs/vault/wiki/ use Obsidian-compatible [[backlinks]]:

- **Forward links**: `[[page-name]]` references in page body
- **Backlinks**: Automatically maintained in page frontmatter under `backlinks: []`
- **Every entity mention** in any wiki page should be a [[link]]

## Link Format

- Use kebab-case for page names: `[[ride-service]]`, `[[auth-service]]`
- For display text: `[[ride-service|Ride Service]]`
- Anchors: `[[ride-service#api-endpoints]]`

## Auto-Linking Rules

When writing or updating wiki content:

1. Scan for mentions of known entities (service names, agent names, tool names)
2. Convert plain text mentions to [[backlinks]]
3. Update the referenced page's backlinks frontmatter
4. Do not link common words — only link specific RideFlow entities

## Link Graph Maintenance

- Run /wiki-lint periodically to detect broken links
- When a page is renamed, update all pages that link to it
- When a page is deleted, remove all backlinks pointing to it
- Orphan pages (no incoming links) should be reviewed for relevance

## Vault Structure

```
docs/vault/
├── raw/              # Immutable source documents (never edit)
├── wiki/
│   ├── index.md      # Master catalog of all pages
│   ├── entities/     # One page per service, agent, tool
│   ├── concepts/     # Cross-cutting topics (multi-tenancy, RBAC, etc.)
│   ├── sources/      # Summaries of ingested documents
│   └── contradictions/ # Conflicting facts needing resolution
└── SCHEMA.md         # Governance rules
```

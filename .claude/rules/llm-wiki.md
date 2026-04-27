# LLM Wiki Rules

## Wiki-First Lookup Protocol

Before answering any question about the RideFlow platform, agents, services, or architecture:

1. **Check the wiki first** — Search docs/vault/wiki/index.md before generating from memory
2. **Cite sources** — Always reference which wiki page the answer came from
3. **Flag staleness** — If wiki content seems outdated compared to code, flag it
4. **Never fabricate** — If the wiki doesn't have the answer and code inspection is needed, say so

## Ingest Protocol

When new knowledge is created or discovered:

1. Determine the correct wiki category (entity, concept, or source)
2. Check for existing pages that should be updated vs. new pages
3. Add [[backlinks]] to all related existing pages
4. Update the index.md entry
5. If the new knowledge contradicts existing content, create a contradiction entry

## Wiki Page Format

Every wiki page must have YAML frontmatter:

```yaml
---
title: Page Title
type: entity | concept | source
created: YYYY-MM-DD
updated: YYYY-MM-DD
source: path/to/original/document (if ingested)
tags: [relevant, tags]
---
```

## Contradiction Handling

When contradictions are detected:
1. Log both versions in docs/vault/wiki/contradictions/
2. Reference both source pages
3. Do NOT silently overwrite — contradictions must be explicitly resolved

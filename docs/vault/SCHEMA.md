# RideFlow Knowledge Vault Schema

> Governance rules for the Obsidian-compatible knowledge vault.
> Every page in `docs/vault/wiki/` MUST conform to this schema.

## Directory Layout

```
docs/vault/
  raw/              # Immutable source documents (never edited after commit)
  wiki/
    index.md        # Content catalog — first lookup point for any query
    entities/       # One page per agent, service, tool, person
    concepts/       # Cross-cutting topics (e.g., surge-pricing, event-sourcing)
    sources/        # Summaries of ingested documents
    contradictions/ # Flagged conflicts between sources
```

## Page Frontmatter (required)

Every wiki page starts with YAML frontmatter:

```yaml
---
id: <kebab-case unique identifier>
title: <Human-readable title>
type: entity | concept | source | contradiction
domain: <service name or cross-cutting domain>
tags: [tag1, tag2]
created: <ISO 8601 date>
updated: <ISO 8601 date>
confidence: high | medium | low
sources: [<source-id>, ...]
backlinks: [<page-id>, ...]
---
```

### Field Rules

| Field | Required | Description |
|-------|----------|-------------|
| `id` | Yes | Unique kebab-case identifier, matches filename without `.md` |
| `title` | Yes | Human-readable display name |
| `type` | Yes | One of: `entity`, `concept`, `source`, `contradiction` |
| `domain` | Yes | Primary domain: service name or `platform`, `infrastructure`, `security` |
| `tags` | Yes | At least one tag for discoverability |
| `created` | Yes | ISO 8601 date of page creation |
| `updated` | Yes | ISO 8601 date of last content update |
| `confidence` | Yes | `high` = verified, `medium` = inferred, `low` = uncertain |
| `sources` | No | List of source-page IDs this page derives from |
| `backlinks` | No | Auto-maintained list of pages that link to this page |

## Backlink Format

Use Obsidian-style `[[double-bracket]]` links:

```markdown
The [[ride-service]] communicates with [[payment-service]] via [[kafka-events]].
```

- Links resolve to `wiki/<type>/<id>.md` based on the target page's `type`
- Backlinks are bidirectional: if A links to B, B's `backlinks` frontmatter includes A
- The vault-linker tool maintains backlink consistency automatically

## Content Rules

1. **One topic per page** -- never combine unrelated concepts
2. **Lead paragraph** -- first paragraph summarizes the page in 2-3 sentences
3. **Sections** -- use `##` headings for major sections, `###` for subsections
4. **No orphan pages** -- every page must have at least one incoming or outgoing link
5. **Source attribution** -- claims must reference a source page or external link
6. **Contradiction flagging** -- when sources disagree, create a contradiction page

## Entity Pages

Entity pages describe a specific thing: a microservice, agent, tool, API, or team.

Required sections:
- **Overview** -- what it is and its responsibility
- **Relationships** -- links to related entities
- **Configuration** -- key environment variables or settings
- **Status** -- current state (active, deprecated, planned)

## Concept Pages

Concept pages describe cross-cutting ideas: patterns, algorithms, architectural decisions.

Required sections:
- **Definition** -- clear explanation of the concept
- **Context** -- where and why it applies in RideFlow
- **Related** -- links to entities and other concepts

## Source Pages

Source pages summarize ingested documents, meeting notes, or external references.

Required sections:
- **Summary** -- 3-5 sentence digest
- **Key Points** -- bulleted list of extracted facts
- **Extracted Entities** -- links to entity/concept pages created or updated from this source

## Contradiction Pages

Contradiction pages flag conflicting information between sources.

Required sections:
- **Conflict** -- describe the disagreement
- **Source A** -- link and position
- **Source B** -- link and position
- **Resolution** -- proposed resolution or `unresolved`

## Index Page

`wiki/index.md` is the master catalog. It lists all pages grouped by type with links.
Updated automatically by the wiki-manager when pages are added or removed.

## Naming Conventions

- Filenames: `<id>.md` in kebab-case
- Entity IDs match service/agent names: `ride-service`, `auth-agent`
- Concept IDs are descriptive: `surge-pricing`, `event-sourcing`
- Source IDs include date: `2026-04-meeting-notes`, `rfc-0042-pooling`
- Contradiction IDs: `contradiction-<topic>-<date>`

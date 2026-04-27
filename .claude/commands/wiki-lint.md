Run a health check on the RideFlow knowledge vault.

Check for:
1. Broken [[backlinks]] — links pointing to pages that don't exist
2. Orphan pages — wiki pages with no incoming links
3. Stale content — pages not updated in 90+ days
4. Missing frontmatter — pages without required metadata (title, updated, source)
5. Contradictions — entries in docs/vault/wiki/contradictions/ needing resolution
6. Schema violations — pages not following docs/vault/SCHEMA.md governance rules
7. Duplicate entities — multiple pages describing the same concept

Output a health report with counts and specific files needing attention.

Usage: /wiki-lint

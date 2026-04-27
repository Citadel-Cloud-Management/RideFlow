Ingest a document into the RideFlow knowledge vault.

Steps:
1. Read the source document from the provided path
2. Extract key entities (services, agents, tools, concepts, people)
3. Create/update wiki pages under docs/vault/wiki/entities/ and docs/vault/wiki/concepts/
4. Create a source summary under docs/vault/wiki/sources/
5. Auto-link [[backlinks]] to existing wiki pages
6. Update docs/vault/wiki/index.md with the new entries
7. If any facts contradict existing wiki content, log to docs/vault/wiki/contradictions/

Usage: /wiki-ingest <path-to-document>

The source document is stored immutably in docs/vault/raw/ — never modified after ingest.

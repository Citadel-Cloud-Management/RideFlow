Initialize or reset the RideFlow knowledge vault.

Steps:
1. Create the vault directory structure if it doesn't exist:
   - docs/vault/raw/
   - docs/vault/wiki/index.md
   - docs/vault/wiki/entities/
   - docs/vault/wiki/concepts/
   - docs/vault/wiki/sources/
   - docs/vault/wiki/contradictions/
   - docs/vault/SCHEMA.md
2. Scan the codebase for existing entities (services, agents, tools)
3. Create initial wiki pages for each discovered entity
4. Build the index.md with all entries
5. Run /wiki-lint to verify health

Usage: /wiki-init

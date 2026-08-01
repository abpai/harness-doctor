---
"@andypai/harness-doctor": minor
---

Add the `docs-structure/orphaned-doc` check: a root-level markdown file or a
file under `docs/` with no inbound route from the router chain (entry point,
README, `docs/INDEX.md`, or another contract-fixed route, followed
transitively through markdown links and inline path mentions) is flagged as
provably unread. Forge-convention basenames (README, CHANGELOG, LICENSE,
CONTRIBUTING, CODE_OF_CONDUCT, SECURITY) and contract-fixed routes are exempt;
intentional exceptions are allowlisted per rule under `ignore.overrides`.

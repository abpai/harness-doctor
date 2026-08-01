# Check fix recipes

When a structural check fires, the diagnostic already tells you the essentials:
a one-line `message` (what's wrong and why) and a `help` (the fix). This file is
the longer version — the recipe a coding agent follows when it sees the finding
and needs more than a sentence. The recipes are generic: they apply to any
repository Harness Doctor scans, not just this one.

One thing holds across all of them: **the fix is almost always editing or
splitting markdown, never touching source code.** These checks are about how a
repository explains itself, so the repair happens in its docs.

## The idea behind docs-structure

The docs-structure checks enforce a single principle: **progressive
disclosure**. An agent should be routed to the one document it needs, not handed
a monolith to re-read from the top every time.

That implies a shape. There's an **entry-point** — `AGENTS.md`, or failing that
`CLAUDE.md` or `.cursorrules` — and it's a short _map_: what the project is, its
conventions, its layout, and pointers onward. The depth lives in **`docs/`**,
the _system of record_, where each topic gets its own file an agent can fetch in
isolation. The checks below each guard one part of that shape.

## docs-structure/entry-point-exists

**What fired:** there's no agent entry-point file at the repo root, so every
agent that arrives starts by guessing the project's conventions.

**The fix:** create an `AGENTS.md` at the root. Keep it a map, not a manual — a
paragraph on what the project is, a _conventions_ section, a _layout_ section,
and links into `docs/` for anything that needs real depth. Resist pasting full
guides into it; that just trades this finding for `entry-point-is-a-map`.

## docs-structure/entry-point-is-a-map

**What fired:** the entry-point is longer than `ENTRY_POINT_MAX_LINES` non-blank
lines. It has crossed the line from map to manual.

**The fix:** move the detail out into focused files under `docs/`, and leave a
one-line pointer behind. A long "how to write a check" section becomes
`docs/HOW_TO_WRITE_A_CHECK.md`, and the entry-point keeps just
`See docs/HOW_TO_WRITE_A_CHECK.md`. Re-run the scan; the line count should fall
back under the threshold. (This fix and the next two tend to travel together —
shortening the entry-point usually means you're filling out `docs/`.)

## docs-structure/docs-directory-exists

**What fired:** there's no `docs/` directory, or it exists but holds no markdown
file. There's nowhere for the detail to live.

**The fix:** create `docs/` at the root with at least one `.md` file carrying
the conventions the entry-point should delegate to. If that detail is currently
crammed inside the entry-point, this is its new home — do this fix and
`entry-point-is-a-map` in one pass.

## docs-structure/entry-point-links-into-docs

**What fired:** the entry-point never references `docs/`. The map and the system
of record both exist, but nothing connects them, so an agent reading the
entry-point never learns the depth is there.

**The fix:** add at least `ENTRY_POINT_MIN_DOCS_LINKS` reference from the
entry-point into `docs/`. A markdown link to a real docs file or a bare relative
path such as `docs/INDEX.md` both count. Point at the documents an agent will
reach for most.

## docs-structure/no-monolithic-instruction-file

**What fired:** a markdown instruction file — under `docs/` or at the repo root,
excluding the entry-point — runs past `MONOLITHIC_DOC_MAX_LINES` non-blank
lines. One document has quietly become the thing progressive disclosure exists
to prevent.

**The fix:** split it into smaller, topic-scoped documents an agent can fetch
one at a time, and cross-link them. A 600-line `docs/GUIDE.md` becomes
`docs/guide/setup.md`, `docs/guide/testing.md`, and so on — or a few flat files,
whatever keeps each one under the threshold.

## docs-structure/docs-index-exists

**What fired:** `docs/` exists but has no `INDEX.md`, so there is no stable table
of contents.

**The fix:** add `docs/INDEX.md` and link to the major docs areas that actually
exist: architecture, glossary, engineering, design, todos, and domains. Keep it
as a route map, not a second manual.

## docs-structure/architecture-map-exists

**What fired:** `docs/ARCHITECTURE.md` is missing. Agents need one current map
of the system before touching shared behavior.

**The fix:** add a compact architecture map that names package boundaries,
major domains, and where deeper docs live. Keep historical decisions elsewhere
unless they describe current structure.

## docs-structure/spec-contract-exists

**What fired:** `docs/SPEC_CONTRACT.md` is missing, so task intake cannot know
which acceptance criteria this repo can verify.

**The fix:** add `docs/SPEC_CONTRACT.md` with three sections: a _quality bar_
(what a ready spec contains), a _proof menu_ table mapping change type →
validation command → proof artifact, and _escalation boundaries_. Derive every
proof-menu row from a validation command that exists and runs — never invent
commands. Route to the file from the agent entry-point.

## docs-structure/spec-contract-has-required-sections

**What fired:** `docs/SPEC_CONTRACT.md` exists but lacks one of its required
sections (quality bar, proof menu, escalation boundaries).

**The fix:** add the missing sections. The proof menu is the load-bearing part:
a contract without it cannot tell intake what this repo can prove.

## docs-structure/spec-contract-declares-grader-sufficiency

**What fired:** the repo opted into the Harness docs contract, but the proof
menu does not declare whether each change type's automated grader is sufficient
or requires human sign-off.

**The fix:** add a `Sufficiency` column to the proof-menu table and set every
row to `auto` or `human-gate`. Use `auto` only when the listed validation and
proof artifact are enough to establish completion without subjective review.

## docs-structure/proof-menu-command-exists

**What fired:** a proof-menu row is malformed, or its validation command does
not resolve to the repository's discovered command signals.

**The fix:** keep the proof menu in the constrained table shape:
`Change type`, `Lane`, `Validation command`, `Proof artifact`, and
`Sufficiency`. Set `Lane` to `fast` or `full`; set `Sufficiency` to `auto` or
`human-gate`. The `Validation command` cell must contain only one or more
backtick-wrapped commands, and each command must be an existing package script,
Makefile target, or just recipe discovered by `harness-doctor signals`.

## docs-structure/behavior-baseline-artifacts-exist

**What fired:** baseline checking is enabled, but
`docs/BEHAVIOR_INVENTORY.md` or `docs/BEHAVIOR_LEDGER.md` is missing.

**The fix:** run the Harness baseline workflow to create the inventory, ratify
its proposed behaviors, and capture terminal outcomes in the ledger. Commit
both artifacts before enabling `baselineCheck: true` in routine scans or CI.

## docs-structure/behavior-inventory-valid

**What fired:** `docs/BEHAVIOR_INVENTORY.md` has no recognizable table, is
missing required columns, or contains malformed IDs, duplicate IDs, missing
entry points, or unsupported confidence, risk, status, or priority values.

**The fix:** restore the baseline inventory table header and keep one row per
stable `B-001`-style ID. Supply concrete entry-point evidence and use only the
allowed confidence, risk, status, and priority values named in the diagnostic.

## docs-structure/behavior-ledger-valid

**What fired:** `docs/BEHAVIOR_LEDGER.md` is not machine-readable or a row has
an invalid or duplicate ID, an orphaned inventory reference, an unsupported
status/capture type/confidence, or incomplete captured proof metadata.

**The fix:** restore the required ledger columns, keep one terminal outcome per
inventory ID, and use the allowed enum values. Captured and bug-pinned rows must
record test paths, the exact run command, and durable run evidence.

## docs-structure/behavior-ledger-covers-confirmed

**What fired:** a confirmed or corrected P0/P1 inventory behavior has no valid
terminal ledger outcome. A missing or malformed ledger does not waive this
coverage requirement.

**The fix:** run the baseline capture workflow for each reported behavior and
record a captured, bug-pinned, gap, failed, or stale ledger row. If the behavior
is not actually in scope, correct its inventory status or priority instead.

## docs-structure/behavior-ledger-test-path-exists

**What fired:** a captured or bug-pinned ledger row has no test path, names a
path that does not exist, or points outside the repository root.

**The fix:** commit the referenced test, snapshot, fixture, or snapshot
directory inside the repository and update the ledger path. If the proof no
longer exists, mark the row as gap or stale rather than preserving a false link.

## docs-structure/engineering-docs-exist

**What fired:** the repo opted into the Harness docs contract
(`docsContract: true`) but is missing `docs/engineering/commands.md` or
`docs/engineering/testing.md`.

**The fix:** add the missing file. `commands.md` holds canonical
install/dev/test/lint/build commands — run each one before documenting it.
`testing.md` maps change type → required validation → proof, seeded from the
spec-contract proof menu.

## docs-structure/no-structure-md

**What fired:** a root `STRUCTURE.md` exists as a parallel, non-canonical
structure map.

**The fix:** move durable structure information into `docs/ARCHITECTURE.md`,
route to it from `docs/INDEX.md`, and delete `STRUCTURE.md`. A repo
mid-migration can set `"harness-doctor/docs-structure/no-structure-md": "off"`
in `harness.config.*` until the move lands.

## docs-structure/agents-md-within-byte-budget

**What fired:** the combined size of every `AGENTS.md` in the repo exceeds
32 KiB — Codex silently stops loading project docs past its
`project_doc_max_bytes` budget, so guidance beyond the cap is dropped without
warning.

**The fix:** trim or consolidate `AGENTS.md` files. Keep each one a short map
and move depth into `docs/` files that load on demand; nested `AGENTS.md`
files must not restate the root.

## docs-structure/claude-shim-imports-agents

**What fired:** a `CLAUDE.md` exists beside an `AGENTS.md` — at the repo root
or in a nested subtree — but never imports it. Claude Code reads only
`CLAUDE.md` while other agents read `AGENTS.md`, so two free-standing entry
points in the same directory drift into competing instructions.

**The fix:** replace that `CLAUDE.md`'s body with the single import line
`@AGENTS.md` (Claude Code's import syntax). Keep `AGENTS.md` the one source of
truth; a prose "see AGENTS.md" does not reliably load the file.

## docs-structure/single-canonical-glossary

**What fired:** more than one canonical glossary candidate exists.

**The fix:** choose one vocabulary file as the source of truth. Turn the others
into links to it or remove them after moving any unique terms across.

## docs-structure/todos-index-exists

**What fired:** the repo opted into the Harness docs contract, or already has
`docs/todos/`, but the todo-spec index is missing.

**The fix:** add `docs/todos/INDEX.md` with a table of open durable follow-up
specs. If the repo intentionally does not keep durable todo specs, remove the
empty `docs/todos/` directory or leave `docsContract` unset/false.

## docs-structure/domain-docs-complete

**What fired:** a `docs/domains/<domain>/` folder is missing one of the required
files: `INDEX.md`, `code-map.md`, `invariants.md`, or `test-map.md`.

**The fix:** add the missing files. Keep them boring and consistent: ownership
in `INDEX.md`, task-to-code routes in `code-map.md`, current constraints in
`invariants.md`, and validation paths in `test-map.md`.

## docs-structure/no-banned-long-lived-path

**What fired:** a path reserved for temporary or external harness material is
committed as a long-lived repo default.

**The fix:** remove the path, move durable knowledge into the smallest relevant
doc, or keep generated scanner output and agent utility tooling outside the
product repo. The default banned list includes `.agent/`, `scripts/agent/`,
`.cursor/rules/`, `docs/product-specs/`, `docs/exec-plans/`,
`docs/references/vendor-docs/`, and `feature-registry.json`. (`docs/adr/` is
deliberately not banned — an existing maintained ADR convention is preserved
and linked from `docs/INDEX.md`.)

## docs-structure/markdown-link-target-exists

**What fired:** a markdown link points to a local file or directory that does
not exist.

**The fix:** update the link to the current repo path, create the missing target
if it is a real route, or remove the stale reference.

## docs-structure/orphaned-doc

**What fired:** a root-level markdown file or a file under `docs/` has no
inbound route — no chain of markdown links or inline path mentions reaches it
from the router chain (the entry point, a README, `docs/INDEX.md`, or another
contract-fixed route).

**The fix:** route to it from `docs/INDEX.md` or the entry point, merge its
content into a doc that is already routed, or delete it. A doc no agent can
reach is provably unread, however important its content claims to be. Keep an
intentionally unrouted file (an archive, a generated report) by allowlisting
it for this rule under `ignore.overrides` in `harness.config`.

## docs-structure/todo-spec-has-required-sections

**What fired:** a durable todo spec under `docs/todos/` lacks the sections that
make it pick-up-ready for the next agent.

**The fix:** add status, scope, start points, invariants, validation, and close
condition sections. If the note cannot name those, it probably belongs in an
issue, PR note, or branch-local scratch file instead of `docs/todos/`.

## Tuning, or turning a check off

The thresholds — `ENTRY_POINT_MAX_LINES`, `ENTRY_POINT_MIN_DOCS_LINKS`,
`MONOLITHIC_DOC_MAX_LINES` — all live in
[`packages/core/src/constants.ts`](../packages/core/src/constants.ts). Adjust
them there if your project's conventions genuinely differ.

If you'd rather silence a check than satisfy it, set its severity to `"off"` in
your `harness.config.*` under `rules`. The key is the fully qualified rule name:

```jsonc
{
  "rules": {
    "harness-doctor/docs-structure/entry-point-is-a-map": "off",
  },
}
```

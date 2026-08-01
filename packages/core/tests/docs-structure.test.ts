import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  checkDocsStructure,
  ENTRY_POINT_MAX_LINES,
  HARNESS_DOCTOR_RULE_CATALOG,
  MONOLITHIC_DOC_MAX_LINES,
} from "@harness-doctor/core";

const ENTRY_POINT_EXISTS_RULE_KEY = "docs-structure/entry-point-exists";
const ENTRY_POINT_IS_A_MAP_RULE_KEY = "docs-structure/entry-point-is-a-map";
const DOCS_DIRECTORY_EXISTS_RULE_KEY = "docs-structure/docs-directory-exists";
const ENTRY_POINT_LINKS_INTO_DOCS_RULE_KEY = "docs-structure/entry-point-links-into-docs";
const NO_MONOLITHIC_INSTRUCTION_FILE_RULE_KEY = "docs-structure/no-monolithic-instruction-file";
const DOCS_INDEX_EXISTS_RULE_KEY = "docs-structure/docs-index-exists";
const ARCHITECTURE_MAP_EXISTS_RULE_KEY = "docs-structure/architecture-map-exists";
const SINGLE_CANONICAL_GLOSSARY_RULE_KEY = "docs-structure/single-canonical-glossary";
const SPEC_CONTRACT_EXISTS_RULE_KEY = "docs-structure/spec-contract-exists";
const SPEC_CONTRACT_SECTIONS_RULE_KEY = "docs-structure/spec-contract-has-required-sections";
const SPEC_CONTRACT_SUFFICIENCY_RULE_KEY =
  "docs-structure/spec-contract-declares-grader-sufficiency";
const PROOF_MENU_COMMAND_EXISTS_RULE_KEY = "docs-structure/proof-menu-command-exists";
const ENGINEERING_DOCS_EXIST_RULE_KEY = "docs-structure/engineering-docs-exist";
const NO_STRUCTURE_MD_RULE_KEY = "docs-structure/no-structure-md";
const AGENTS_BYTE_BUDGET_RULE_KEY = "docs-structure/agents-md-within-byte-budget";
const CLAUDE_SHIM_RULE_KEY = "docs-structure/claude-shim-imports-agents";
const TODOS_INDEX_EXISTS_RULE_KEY = "docs-structure/todos-index-exists";
const DOMAIN_DOCS_COMPLETE_RULE_KEY = "docs-structure/domain-docs-complete";
const BANNED_LONG_LIVED_PATH_RULE_KEY = "docs-structure/no-banned-long-lived-path";
const MARKDOWN_LINK_TARGET_EXISTS_RULE_KEY = "docs-structure/markdown-link-target-exists";
const ORPHANED_DOC_RULE_KEY = "docs-structure/orphaned-doc";
const TODO_SPEC_SECTIONS_RULE_KEY = "docs-structure/todo-spec-has-required-sections";
const BEHAVIOR_BASELINE_ARTIFACTS_EXIST_RULE_KEY =
  "docs-structure/behavior-baseline-artifacts-exist";
const BEHAVIOR_INVENTORY_VALID_RULE_KEY = "docs-structure/behavior-inventory-valid";
const BEHAVIOR_LEDGER_VALID_RULE_KEY = "docs-structure/behavior-ledger-valid";
const BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY = "docs-structure/behavior-ledger-covers-confirmed";
const BEHAVIOR_LEDGER_TEST_PATH_EXISTS_RULE_KEY = "docs-structure/behavior-ledger-test-path-exists";

// Absolute path to this repo's root (packages/core/tests → up 3). The repo
// itself is the canonical PASSING fixture: a short AGENTS.md that links
// into a populated docs/, with no monolithic doc.
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

const markdownLines = (count: number): string =>
  Array.from(
    { length: count },
    (_lineValue, lineIndex) => `Line ${lineIndex + 1} of content.`,
  ).join("\n");

const BEHAVIOR_INVENTORY_HEADER =
  "| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |";
const BEHAVIOR_LEDGER_HEADER =
  "| ID | Status | Capture type | Test paths | Run command | Run evidence | Confidence | Remaining gap |\n| --- | --- | --- | --- | --- | --- | --- | --- |";
const CONFIRMED_BEHAVIOR_ROW =
  "| B-001 | Auth | Google login | `src/auth/google.ts:42` | none | no e2e proof | high | high | confirmed | P0 |  |";

interface FixtureFile {
  readonly filename: string;
  readonly contents: string;
}

interface FixtureLayout {
  readonly entryPoint?: { readonly filename: string; readonly contents: string };
  readonly docs?: ReadonlyArray<FixtureFile>;
  readonly rootMarkdown?: ReadonlyArray<FixtureFile>;
  readonly rootFiles?: ReadonlyArray<FixtureFile>;
  readonly directories?: ReadonlyArray<string>;
}

const cleanDocs: ReadonlyArray<FixtureFile> = [
  {
    filename: "INDEX.md",
    contents:
      "# Documentation index\n\n- [Architecture](ARCHITECTURE.md)\n- [Glossary](GLOSSARY.md)\n- [Guide](guide.md)\n",
  },
  {
    filename: "ARCHITECTURE.md",
    contents: "# Architecture\n\nCurrent system shape lives here.\n",
  },
  {
    filename: "GLOSSARY.md",
    contents: "# Glossary\n\n| Term | Definition | Aliases to avoid |\n| --- | --- | --- |\n",
  },
  { filename: "guide.md", contents: "# Guide\n\nDetail lives here.\n" },
  {
    filename: "SPEC_CONTRACT.md",
    contents:
      "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n\n## Proof menu\n\n| Change type | Lane | Validation command | Proof artifact | Sufficiency |\n| --- | --- | --- | --- | --- |\n| logic | full | `pnpm test` | passing run | auto |\n\n## Escalation boundaries\n\n- Stop on irreversible actions.\n",
  },
];

// Same shape as cleanDocs but with a proof menu that omits the Sufficiency
// column — the fixture for the docsContract-gated sufficiency check.
const SPEC_CONTRACT_WITHOUT_SUFFICIENCY =
  "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n\n## Proof menu\n\n| Change type | Lane | Validation command | Proof artifact |\n| --- | --- | --- | --- |\n| logic | full | `pnpm test` | passing run |\n\n## Escalation boundaries\n\n- Stop on irreversible actions.\n";

const docsWithoutSufficiencyColumn: ReadonlyArray<FixtureFile> = cleanDocs.map((docFile) =>
  docFile.filename === "SPEC_CONTRACT.md"
    ? { filename: "SPEC_CONTRACT.md", contents: SPEC_CONTRACT_WITHOUT_SUFFICIENCY }
    : docFile,
);

// Proof menu has no Sufficiency column, but a `sufficiency` alias appears in a
// data cell of an UNRELATED table later in the file — the check must still
// flag, proving detection is scoped to the proof-menu header row.
const SPEC_CONTRACT_SUFFICIENCY_ONLY_IN_STRAY_TABLE =
  "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n\n## Proof menu\n\n| Change type | Lane | Validation command | Proof artifact |\n| --- | --- | --- | --- |\n| logic | full | `pnpm test` | passing run |\n\n## Escalation boundaries\n\n- Stop on irreversible actions.\n\n## Notes\n\n| Field | Value |\n| --- | --- |\n| sufficiency | tracked elsewhere |\n";

const docsWithStraySufficiencyCell: ReadonlyArray<FixtureFile> = cleanDocs.map((docFile) =>
  docFile.filename === "SPEC_CONTRACT.md"
    ? { filename: "SPEC_CONTRACT.md", contents: SPEC_CONTRACT_SUFFICIENCY_ONLY_IN_STRAY_TABLE }
    : docFile,
);

const completeTodoSpec = `# Pricing entitlement copy

## Status

Open

## Scope

- Compare copy to entitlement mapping.

## Start here

| Task | Start here |
| --- | --- |
| Compare copy | \`apps/web\` |

## Invariants

- Copy must match entitlements.

## Validation

| Change type | Required validation |
| --- | --- |
| Copy | entitlement check |

## Close when

- Validation passes.
`;

describe("checkDocsStructure", () => {
  let temporaryRoot: string;

  beforeEach(() => {
    temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-doctor-docs-structure-"));
  });

  afterEach(() => {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  });

  const writeFile = (relativePath: string, contents: string): void => {
    const filePath = path.join(temporaryRoot, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  };

  const writeLayout = (layout: FixtureLayout): string => {
    if (layout.entryPoint) {
      writeFile(layout.entryPoint.filename, layout.entryPoint.contents);
    }
    for (const rootFile of [...(layout.rootMarkdown ?? []), ...(layout.rootFiles ?? [])]) {
      writeFile(rootFile.filename, rootFile.contents);
    }
    for (const directory of layout.directories ?? []) {
      fs.mkdirSync(path.join(temporaryRoot, directory), { recursive: true });
    }
    if (layout.docs !== undefined) {
      for (const docFile of layout.docs) {
        writeFile(path.join("docs", docFile.filename), docFile.contents);
      }
    }
    return temporaryRoot;
  };

  const writeCleanLayout = (overrides: Partial<FixtureLayout> = {}): string =>
    writeLayout({
      entryPoint: {
        filename: "AGENTS.md",
        contents: "# Project\n\nThis is a map. See docs/INDEX.md for detail.\n",
      },
      docs: cleanDocs,
      ...overrides,
      rootFiles: [
        {
          filename: "package.json",
          contents: JSON.stringify({ name: "fixture", scripts: { test: "vitest" } }),
        },
        ...(overrides.rootFiles ?? []),
      ],
    });

  const ruleKeysFor = (rootDirectory: string): string[] =>
    checkDocsStructure(rootDirectory).map((diagnostic) => diagnostic.rule);

  // ── Passing layouts (must NOT flag) ───────────────────────────────────

  it("this repo's own root passes every docs-structure check", () => {
    expect(checkDocsStructure(REPO_ROOT)).toEqual([]);
  });

  it("a short entry-point that links into a populated docs/ flags nothing", () => {
    const rootDirectory = writeCleanLayout();
    expect(checkDocsStructure(rootDirectory)).toEqual([]);
  });

  it("accepts a markdown-link reference like [guide](docs/guide.md)", () => {
    const rootDirectory = writeCleanLayout({
      entryPoint: {
        filename: "AGENTS.md",
        contents: "# Project\n\nSee [the docs index](docs/INDEX.md).\n",
      },
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(ENTRY_POINT_LINKS_INTO_DOCS_RULE_KEY);
  });

  it("accepts a `./docs/...` relative reference", () => {
    const rootDirectory = writeCleanLayout({
      entryPoint: {
        filename: "AGENTS.md",
        contents: "# Project\n\nRead ./docs/INDEX.md before editing.\n",
      },
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(ENTRY_POINT_LINKS_INTO_DOCS_RULE_KEY);
  });

  it("accepts CLAUDE.md as the entry-point fallback", () => {
    const rootDirectory = writeCleanLayout({
      entryPoint: {
        filename: "CLAUDE.md",
        contents: "# Project\n\nSee docs/INDEX.md.\n",
      },
    });
    expect(checkDocsStructure(rootDirectory)).toEqual([]);
  });

  it("a docs file at exactly the monolith threshold does not flag", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "big.md", contents: markdownLines(MONOLITHIC_DOC_MAX_LINES) },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(NO_MONOLITHIC_INSTRUCTION_FILE_RULE_KEY);
  });

  it("accepts complete domain docs and complete todo specs", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "todos/INDEX.md", contents: "# Todo specs\n\n- pricing.md\n" },
        { filename: "todos/pricing.md", contents: completeTodoSpec },
        { filename: "domains/pricing/INDEX.md", contents: "# Pricing domain\n" },
        { filename: "domains/pricing/code-map.md", contents: "# Pricing code map\n" },
        { filename: "domains/pricing/invariants.md", contents: "# Pricing invariants\n" },
        { filename: "domains/pricing/test-map.md", contents: "# Pricing validation\n" },
        { filename: "engineering/commands.md", contents: "# Commands\n\n- `pnpm test`\n" },
        {
          filename: "engineering/testing.md",
          contents: "# Validation\n\n| Change type | Required validation |\n| --- | --- |\n",
        },
      ],
    });
    expect(checkDocsStructure(rootDirectory, { docsContract: true })).toEqual([]);
  });

  it("does NOT flag a CLAUDE.md shim that imports AGENTS.md", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [{ filename: "CLAUDE.md", contents: "@AGENTS.md\n" }],
    });
    expect(checkDocsStructure(rootDirectory)).toEqual([]);
  });

  it("does NOT flag docs/adr (an existing ADR convention is preserved, not banned)", () => {
    const rootDirectory = writeCleanLayout({ directories: ["docs/adr"] });
    expect(ruleKeysFor(rootDirectory)).not.toContain(BANNED_LONG_LIVED_PATH_RULE_KEY);
  });

  it("does NOT flag a missing glossary (earned surface, not a default)", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs
        .filter((docFile) => docFile.filename !== "GLOSSARY.md")
        .map((docFile) =>
          docFile.filename === "INDEX.md"
            ? {
                filename: "INDEX.md",
                contents:
                  "# Documentation index\n\n- [Architecture](ARCHITECTURE.md)\n- [Guide](guide.md)\n",
              }
            : docFile,
        ),
    });
    expect(checkDocsStructure(rootDirectory)).toEqual([]);
  });

  // ── Violating layouts (must flag) ─────────────────────────────────────

  it("flags entry-point-exists when no entry-point file is present", () => {
    const rootDirectory = writeLayout({
      docs: cleanDocs,
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(ENTRY_POINT_EXISTS_RULE_KEY);
    // With no entry-point, the map/links checks must stay silent (nothing to measure).
    expect(ruleKeys).not.toContain(ENTRY_POINT_IS_A_MAP_RULE_KEY);
    expect(ruleKeys).not.toContain(ENTRY_POINT_LINKS_INTO_DOCS_RULE_KEY);
  });

  it("flags entry-point-is-a-map when the entry-point exceeds the line threshold", () => {
    const longBody = markdownLines(ENTRY_POINT_MAX_LINES + 1);
    const rootDirectory = writeCleanLayout({
      entryPoint: { filename: "AGENTS.md", contents: `See docs/INDEX.md.\n${longBody}` },
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === ENTRY_POINT_IS_A_MAP_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain(String(ENTRY_POINT_MAX_LINES + 2));
  });

  it("flags docs-directory-exists when docs/ is missing", () => {
    const rootDirectory = writeLayout({
      entryPoint: { filename: "AGENTS.md", contents: "# Map\n" },
    });
    expect(ruleKeysFor(rootDirectory)).toContain(DOCS_DIRECTORY_EXISTS_RULE_KEY);
  });

  it("flags docs-directory-exists when docs/ exists but holds no markdown", () => {
    const rootDirectory = writeLayout({
      entryPoint: { filename: "AGENTS.md", contents: "# Map\n" },
      docs: [{ filename: "notes.txt", contents: "not markdown" }],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === DOCS_DIRECTORY_EXISTS_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("no markdown file");
  });

  it("flags entry-point-links-into-docs when the entry-point never references docs/", () => {
    const rootDirectory = writeCleanLayout({
      entryPoint: { filename: "AGENTS.md", contents: "# Map\n\nNo references here.\n" },
    });
    expect(ruleKeysFor(rootDirectory)).toContain(ENTRY_POINT_LINKS_INTO_DOCS_RULE_KEY);
  });

  it("does NOT flag entry-point-links-into-docs when docs/ is absent (missing-docs check owns it)", () => {
    const rootDirectory = writeLayout({
      entryPoint: { filename: "AGENTS.md", contents: "# Map\n\nNo references here.\n" },
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(DOCS_DIRECTORY_EXISTS_RULE_KEY);
    expect(ruleKeys).not.toContain(ENTRY_POINT_LINKS_INTO_DOCS_RULE_KEY);
  });

  it("flags no-monolithic-instruction-file for an oversized docs/ file", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "big.md", contents: markdownLines(MONOLITHIC_DOC_MAX_LINES + 1) },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === NO_MONOLITHIC_INSTRUCTION_FILE_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.filePath).toBe("docs/big.md");
  });

  it("exempts oversized behavior artifacts from no-monolithic-instruction-file", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${markdownLines(MONOLITHIC_DOC_MAX_LINES + 1)}`,
        },
      ],
    });
    const monolithFindings = checkDocsStructure(rootDirectory).filter(
      (diagnostic) => diagnostic.rule === NO_MONOLITHIC_INSTRUCTION_FILE_RULE_KEY,
    );
    expect(monolithFindings).toEqual([]);
  });

  it("flags an oversized root-level instruction file other than the entry-point", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [
        { filename: "CONTRIBUTING.md", contents: markdownLines(MONOLITHIC_DOC_MAX_LINES + 5) },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === NO_MONOLITHIC_INSTRUCTION_FILE_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.filePath).toBe("CONTRIBUTING.md");
  });

  it("does NOT double-flag the entry-point as a monolith (entry-point-is-a-map owns it)", () => {
    const longBody = markdownLines(MONOLITHIC_DOC_MAX_LINES + 1);
    const rootDirectory = writeCleanLayout({
      entryPoint: { filename: "AGENTS.md", contents: `See docs/INDEX.md.\n${longBody}` },
    });
    const monolithFlags = checkDocsStructure(rootDirectory).filter(
      (diagnostic) =>
        diagnostic.rule === NO_MONOLITHIC_INSTRUCTION_FILE_RULE_KEY &&
        diagnostic.filePath === "AGENTS.md",
    );
    expect(monolithFlags).toHaveLength(0);
  });

  it("flags a missing docs/INDEX.md", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.filter((docFile) => docFile.filename !== "INDEX.md"),
    });
    expect(ruleKeysFor(rootDirectory)).toContain(DOCS_INDEX_EXISTS_RULE_KEY);
  });

  it("does NOT flag docs-index-exists when docs/INDEX.md uses the canonical case", () => {
    const rootDirectory = writeCleanLayout();
    expect(ruleKeysFor(rootDirectory)).not.toContain(DOCS_INDEX_EXISTS_RULE_KEY);
  });

  it("hints to rename a lowercase docs/index.md instead of reporting a generic missing index", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.map((docFile) =>
        docFile.filename === "INDEX.md" ? { ...docFile, filename: "index.md" } : docFile,
      ),
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === DOCS_INDEX_EXISTS_RULE_KEY,
    );
    expect(flagged?.filePath).toBe("docs/index.md");
    expect(flagged?.message).toContain("Found `docs/index.md`");
    expect(flagged?.message).toContain("rename to `docs/INDEX.md`");
    expect(flagged?.help).toContain("Rename `docs/index.md` to `docs/INDEX.md`");
  });

  it("flags a missing docs/ARCHITECTURE.md", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.filter((docFile) => docFile.filename !== "ARCHITECTURE.md"),
    });
    expect(ruleKeysFor(rootDirectory)).toContain(ARCHITECTURE_MAP_EXISTS_RULE_KEY);
  });

  it("flags a missing docs/SPEC_CONTRACT.md", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.filter((docFile) => docFile.filename !== "SPEC_CONTRACT.md"),
    });
    expect(ruleKeysFor(rootDirectory)).toContain(SPEC_CONTRACT_EXISTS_RULE_KEY);
  });

  it("flags a spec contract missing required sections", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.map((docFile) =>
        docFile.filename === "SPEC_CONTRACT.md"
          ? {
              filename: "SPEC_CONTRACT.md",
              contents: "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n",
            }
          : docFile,
      ),
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === SPEC_CONTRACT_SECTIONS_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("proof menu");
    expect(flagged?.message).toContain("escalation boundaries");
  });

  it("flags spec-contract-declares-grader-sufficiency when the proof menu has no Sufficiency column under the docs contract", () => {
    const rootDirectory = writeCleanLayout({ docs: docsWithoutSufficiencyColumn });
    const flagged = checkDocsStructure(rootDirectory, { docsContract: true }).filter(
      (diagnostic) => diagnostic.rule === SPEC_CONTRACT_SUFFICIENCY_RULE_KEY,
    );
    expect(flagged).toHaveLength(1);
    expect(flagged[0]?.filePath).toBe("docs/SPEC_CONTRACT.md");
    expect(flagged[0]?.message).toContain("Sufficiency column");
  });

  it("does NOT flag spec-contract-declares-grader-sufficiency when the proof menu declares a Sufficiency column", () => {
    const rootDirectory = writeCleanLayout();
    const ruleKeys = checkDocsStructure(rootDirectory, { docsContract: true }).map(
      (diagnostic) => diagnostic.rule,
    );
    expect(ruleKeys).not.toContain(SPEC_CONTRACT_SUFFICIENCY_RULE_KEY);
  });

  it("does NOT flag spec-contract-declares-grader-sufficiency when docsContract is unset", () => {
    const rootDirectory = writeCleanLayout({ docs: docsWithoutSufficiencyColumn });
    expect(ruleKeysFor(rootDirectory)).not.toContain(SPEC_CONTRACT_SUFFICIENCY_RULE_KEY);
  });

  it("does NOT flag spec-contract-declares-grader-sufficiency when SPEC_CONTRACT.md is absent (spec-contract-exists owns that gap)", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.filter((docFile) => docFile.filename !== "SPEC_CONTRACT.md"),
    });
    const ruleKeys = checkDocsStructure(rootDirectory, { docsContract: true }).map(
      (diagnostic) => diagnostic.rule,
    );
    expect(ruleKeys).toContain(SPEC_CONTRACT_EXISTS_RULE_KEY);
    expect(ruleKeys).not.toContain(SPEC_CONTRACT_SUFFICIENCY_RULE_KEY);
  });

  it("flags spec-contract-declares-grader-sufficiency when a sufficiency alias appears only outside the proof-menu header", () => {
    const rootDirectory = writeCleanLayout({ docs: docsWithStraySufficiencyCell });
    const flagged = checkDocsStructure(rootDirectory, { docsContract: true }).filter(
      (diagnostic) => diagnostic.rule === SPEC_CONTRACT_SUFFICIENCY_RULE_KEY,
    );
    expect(flagged).toHaveLength(1);
  });

  it("does NOT flag proof-menu-command-exists when every proof-menu command resolves", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.map((docFile) =>
        docFile.filename === "SPEC_CONTRACT.md"
          ? {
              filename: "SPEC_CONTRACT.md",
              contents:
                "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n\n## Proof menu\n\n| Change type | Lane | Validation command | Proof artifact | Sufficiency |\n| --- | --- | --- | --- | --- |\n| API | full | `pnpm test` | passing run | auto |\n| Build | fast | `make build` | clean exit | auto |\n| Release | full | `just deploy` | human notes | human-gate |\n\n## Escalation boundaries\n\n- Stop on irreversible actions.\n",
            }
          : docFile,
      ),
      rootFiles: [
        { filename: "Makefile", contents: "build:\n\tpnpm build\n" },
        { filename: "justfile", contents: "deploy:\n  pnpm build\n" },
      ],
    });

    expect(ruleKeysFor(rootDirectory)).not.toContain(PROOF_MENU_COMMAND_EXISTS_RULE_KEY);
  });

  it("flags proof-menu-command-exists when a proof-menu command is stale", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.map((docFile) =>
        docFile.filename === "SPEC_CONTRACT.md"
          ? {
              filename: "SPEC_CONTRACT.md",
              contents:
                "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n\n## Proof menu\n\n| Change type | Lane | Validation command | Proof artifact | Sufficiency |\n| --- | --- | --- | --- | --- |\n| API | full | `pnpm test:contract` | passing run | auto |\n\n## Escalation boundaries\n\n- Stop on irreversible actions.\n",
            }
          : docFile,
      ),
    });
    const flagged = checkDocsStructure(rootDirectory).filter(
      (diagnostic) => diagnostic.rule === PROOF_MENU_COMMAND_EXISTS_RULE_KEY,
    );

    expect(flagged).toHaveLength(1);
    expect(flagged[0]?.severity).toBe("error");
    expect(flagged[0]?.message).toContain("pnpm test:contract");
  });

  it("flags proof-menu-command-exists when a proof-menu row is malformed", () => {
    const rootDirectory = writeCleanLayout({
      docs: cleanDocs.map((docFile) =>
        docFile.filename === "SPEC_CONTRACT.md"
          ? {
              filename: "SPEC_CONTRACT.md",
              contents:
                "# Spec contract\n\n## Quality bar\n\n- Self-contained.\n\n## Proof menu\n\n| Change type | Lane | Validation command | Proof artifact | Sufficiency |\n| --- | --- | --- | --- | --- |\n| API | full | `pnpm test` plus fixture | passing run | auto |\n\n## Escalation boundaries\n\n- Stop on irreversible actions.\n",
            }
          : docFile,
      ),
    });
    const flagged = checkDocsStructure(rootDirectory).filter(
      (diagnostic) => diagnostic.rule === PROOF_MENU_COMMAND_EXISTS_RULE_KEY,
    );

    expect(flagged).toHaveLength(1);
    expect(flagged[0]?.message).toContain("backtick-wrapped commands");
  });

  it("flags missing engineering docs only under the docs contract", () => {
    const rootDirectory = writeCleanLayout();
    expect(ruleKeysFor(rootDirectory)).not.toContain(ENGINEERING_DOCS_EXIST_RULE_KEY);
    const contractRuleKeys = checkDocsStructure(rootDirectory, { docsContract: true }).map(
      (diagnostic) => diagnostic.rule,
    );
    expect(contractRuleKeys).toContain(ENGINEERING_DOCS_EXIST_RULE_KEY);
  });

  it("flags STRUCTURE.md as a non-canonical structure map", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [{ filename: "STRUCTURE.md", contents: "# Structure\n\nA parallel map.\n" }],
    });
    expect(ruleKeysFor(rootDirectory)).toContain(NO_STRUCTURE_MD_RULE_KEY);
  });

  it("flags combined AGENTS.md content over the Codex byte budget", () => {
    const oversized = `See docs/INDEX.md.\n${"x".repeat(33_000)}\n`;
    const rootDirectory = writeCleanLayout({
      entryPoint: { filename: "AGENTS.md", contents: oversized },
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === AGENTS_BYTE_BUDGET_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("32768");
  });

  it("counts nested AGENTS.md files toward the combined byte budget", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: "packages/api/AGENTS.md", contents: `# API\n${"y".repeat(33_000)}\n` },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).toContain(AGENTS_BYTE_BUDGET_RULE_KEY);
  });

  it("does not flag sibling AGENTS.md files when no root→leaf chain exceeds the budget", () => {
    // 30 × 2 KB siblings sum to ~60 KB repo-wide, but Codex only ever loads
    // root + one package per session (~2.1 KB), so no chain is over budget.
    const rootDirectory = writeCleanLayout({
      rootFiles: Array.from({ length: 30 }, (_unused, packageIndex) => ({
        filename: `packages/pkg-${packageIndex}/AGENTS.md`,
        contents: `# Package ${packageIndex}\n${"z".repeat(2_000)}\n`,
      })),
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(AGENTS_BYTE_BUDGET_RULE_KEY);
  });

  it("points the byte-budget diagnostic at the heaviest file on the offending chain", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: "packages/api/AGENTS.md", contents: `# API\n${"y".repeat(33_000)}\n` },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === AGENTS_BYTE_BUDGET_RULE_KEY,
    );
    expect(flagged?.filePath).toBe("packages/api/AGENTS.md");
    expect(flagged?.message).toContain("packages/api");
  });

  it("ignores markdown inside build-output directories", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: "dist/notes.md", contents: "[gone](./missing-target.md)\n" },
        { filename: "coverage/AGENTS.md", contents: `# Coverage\n${"w".repeat(40_000)}\n` },
      ],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).not.toContain(MARKDOWN_LINK_TARGET_EXISTS_RULE_KEY);
    expect(ruleKeys).not.toContain(AGENTS_BYTE_BUDGET_RULE_KEY);
  });

  it("flags a CLAUDE.md beside AGENTS.md that never imports it", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [
        { filename: "CLAUDE.md", contents: "# Claude\n\nFollow docs/INDEX.md closely.\n" },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).toContain(CLAUDE_SHIM_RULE_KEY);
  });

  it("flags a nested CLAUDE.md beside a nested AGENTS.md that never imports it", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: "packages/api/AGENTS.md", contents: "# API subtree\n\nLocal commands.\n" },
        { filename: "packages/api/CLAUDE.md", contents: "# Claude\n\nCompeting instructions.\n" },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === CLAUDE_SHIM_RULE_KEY,
    );
    expect(flagged?.filePath).toBe("packages/api/CLAUDE.md");
  });

  it("accepts a nested CLAUDE.md shim that imports its sibling AGENTS.md", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: "packages/api/AGENTS.md", contents: "# API subtree\n\nLocal commands.\n" },
        { filename: "packages/api/CLAUDE.md", contents: "@AGENTS.md\n" },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(CLAUDE_SHIM_RULE_KEY);
  });

  it("does not flag a nested CLAUDE.md without a sibling AGENTS.md", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: "packages/api/CLAUDE.md", contents: "# Claude-only folder context.\n" },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(CLAUDE_SHIM_RULE_KEY);
  });

  it("flags multiple canonical glossaries", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [{ filename: "UBIQUITOUS_LANGUAGE.md", contents: "# Ubiquitous language\n" }],
    });
    expect(ruleKeysFor(rootDirectory)).toContain(SINGLE_CANONICAL_GLOSSARY_RULE_KEY);
  });

  it("flags docs/todos/INDEX.md when the docs contract is enabled", () => {
    const rootDirectory = writeCleanLayout();
    expect(ruleKeysFor(rootDirectory)).not.toContain(TODOS_INDEX_EXISTS_RULE_KEY);
    expect(checkDocsStructure(rootDirectory, { docsContract: true }).map((d) => d.rule)).toContain(
      TODOS_INDEX_EXISTS_RULE_KEY,
    );
  });

  it("flags docs/todos/INDEX.md when a todos directory exists without an index", () => {
    const rootDirectory = writeCleanLayout({
      directories: ["docs/todos"],
    });
    expect(ruleKeysFor(rootDirectory)).toContain(TODOS_INDEX_EXISTS_RULE_KEY);
  });

  it("does NOT flag todos-index-exists when docs/todos/INDEX.md uses the canonical case", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "todos/INDEX.md", contents: "# Todo specs\n\n- pricing.md\n" },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(TODOS_INDEX_EXISTS_RULE_KEY);
  });

  it("hints to rename a lowercase docs/todos/index.md instead of reporting a generic missing todos index", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "todos/index.md", contents: "# Todo specs\n\n- pricing.md\n" },
      ],
    });
    const diagnostics = checkDocsStructure(rootDirectory);
    const flagged = diagnostics.find(
      (diagnostic) => diagnostic.rule === TODOS_INDEX_EXISTS_RULE_KEY,
    );
    expect(flagged?.filePath).toBe("docs/todos/index.md");
    expect(flagged?.message).toContain("Found `docs/todos/index.md`");
    expect(flagged?.message).toContain("rename to `docs/todos/INDEX.md`");
    expect(flagged?.help).toContain("Rename `docs/todos/index.md` to `docs/todos/INDEX.md`");
    // The rename hint owns this file — it must not ALSO be flagged as a todo spec
    // missing required sections (that double-flag was the noise this fix removes).
    const doubleFlag = diagnostics.find(
      (diagnostic) =>
        diagnostic.rule === TODO_SPEC_SECTIONS_RULE_KEY &&
        diagnostic.filePath === "docs/todos/index.md",
    );
    expect(doubleFlag).toBeUndefined();
  });

  it("flags incomplete domain docs", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "domains/pricing/INDEX.md", contents: "# Pricing domain\n" },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === DOMAIN_DOCS_COMPLETE_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("code-map.md");
    expect(flagged?.message).toContain("invariants.md");
    expect(flagged?.message).toContain("test-map.md");
  });

  it("flags banned long-lived harness paths", () => {
    const rootDirectory = writeCleanLayout({
      directories: ["docs/exec-plans"],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === BANNED_LONG_LIVED_PATH_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.filePath).toBe("docs/exec-plans");
  });

  it("flags markdown links to missing repo paths", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "broken.md", contents: "# Broken\n\nSee [missing](missing.md).\n" },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === MARKDOWN_LINK_TARGET_EXISTS_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.filePath).toBe("docs/broken.md");
    expect(flagged?.message).toContain("missing.md");
  });

  it("ignores markdown under scratch directories, gitignored directories, and nested checkouts", () => {
    const rootDirectory = writeCleanLayout({
      rootFiles: [
        { filename: ".scratch/BIG.md", contents: "# Scratch\n\nSee [missing](missing.md).\n" },
        {
          filename: ".understand/NOTES.md",
          contents: "# Notes\n\nSee [missing](missing.md).\n",
        },
        { filename: "tmp/NOTES.md", contents: "# Temp\n\nSee [missing](missing.md).\n" },
        {
          filename: "vendor/checkout/README.md",
          contents: "# Checkout\n\nSee [missing](missing.md).\n",
        },
        { filename: ".gitignore", contents: "tmp/\n" },
      ],
    });
    fs.mkdirSync(path.join(rootDirectory, "vendor", "checkout", ".git"), { recursive: true });
    const markdownLinkFindings = checkDocsStructure(rootDirectory).filter(
      (diagnostic) => diagnostic.rule === MARKDOWN_LINK_TARGET_EXISTS_RULE_KEY,
    );
    expect(markdownLinkFindings).toEqual([]);
  });

  it("ignores markdown links inside fenced code examples", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "example.md",
          contents:
            "# Example\n\n```md\n- [Ordering](./src/ordering/CONTEXT.md)\n```\n\nActual text.\n",
        },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(MARKDOWN_LINK_TARGET_EXISTS_RULE_KEY);
  });

  it("flags a root doc with no inbound route from the router chain", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [{ filename: "PRODUCT.md", contents: "# Product\n\nA first-class promise.\n" }],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === ORPHANED_DOC_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.filePath).toBe("PRODUCT.md");
    expect(flagged?.message).toContain("no inbound route");
  });

  it("flags a docs/ file that only another orphan links to", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "island-a.md", contents: "# Island A\n\nSee [B](island-b.md).\n" },
        { filename: "island-b.md", contents: "# Island B\n\nSee [A](island-a.md).\n" },
      ],
    });
    const orphanPaths = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === ORPHANED_DOC_RULE_KEY)
      .map((diagnostic) => diagnostic.filePath);
    expect(orphanPaths).toContain("docs/island-a.md");
    expect(orphanPaths).toContain("docs/island-b.md");
  });

  it("reaches docs transitively through backtick path mentions", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs.map((docFile) =>
          docFile.filename === "guide.md"
            ? { filename: "guide.md", contents: "# Guide\n\nDeep detail: `docs/deep.md`.\n" }
            : docFile,
        ),
        { filename: "deep.md", contents: "# Deep\n\nDetail.\n" },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(ORPHANED_DOC_RULE_KEY);
  });

  it("counts a route from a README as reachable", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [
        { filename: "README.md", contents: "# Readme\n\nSee [notes](docs/notes.md).\n" },
      ],
      docs: [...cleanDocs, { filename: "notes.md", contents: "# Notes\n\nDetail.\n" }],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(ORPHANED_DOC_RULE_KEY);
  });

  it("never flags forge-convention basenames or contract-fixed routes", () => {
    const rootDirectory = writeCleanLayout({
      rootMarkdown: [
        { filename: "CHANGELOG.md", contents: "# Changelog\n\n- 1.0.0\n" },
        { filename: "CONTRIBUTING.md", contents: "# Contributing\n\nOpen a PR.\n" },
      ],
      docs: [
        ...cleanDocs,
        { filename: "todos/INDEX.md", contents: "# Todo specs\n\nNo open specs.\n" },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(ORPHANED_DOC_RULE_KEY);
  });

  it("emits no orphan findings when the repo has no parseable router root", () => {
    const rootDirectory = writeLayout({
      docs: [{ filename: "stray.md", contents: "# Stray\n\nDetail.\n" }],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(ENTRY_POINT_EXISTS_RULE_KEY);
    expect(ruleKeys).not.toContain(ORPHANED_DOC_RULE_KEY);
  });

  it("flags todo specs missing required sections", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "todos/INDEX.md", contents: "# Todo specs\n\n- pricing.md\n" },
        { filename: "todos/pricing.md", contents: "# Pricing copy\n\n## Status\n\nOpen\n" },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === TODO_SPEC_SECTIONS_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("Scope");
    expect(flagged?.message).toContain("Validation");
    expect(flagged?.message).toContain("Close when");
  });

  it("only requires baseline artifacts when baselineCheck is explicit", () => {
    const rootDirectory = writeCleanLayout();

    expect(ruleKeysFor(rootDirectory)).not.toContain(BEHAVIOR_BASELINE_ARTIFACTS_EXIST_RULE_KEY);

    const flagged = checkDocsStructure(rootDirectory, { baselineCheck: true }).find(
      (diagnostic) => diagnostic.rule === BEHAVIOR_BASELINE_ARTIFACTS_EXIST_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("BEHAVIOR_INVENTORY.md");
  });

  it("requires a baseline ledger when baselineCheck sees an inventory", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Search | Basic search | `src/search.ts:1` | none | no proof | medium | medium | proposed | P1 |  |\n",
        },
      ],
    });

    const flagged = checkDocsStructure(rootDirectory, { baselineCheck: true }).find(
      (diagnostic) => diagnostic.rule === BEHAVIOR_BASELINE_ARTIFACTS_EXIST_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("BEHAVIOR_LEDGER.md");
  });

  it("accepts a valid behavior inventory and ledger", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Auth | Google login | `src/auth/google.ts:42` | none | no e2e proof | high | high | confirmed | P0 |  |\n",
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents:
            "# Behavior ledger\n\n| ID | Status | Capture type | Test paths | Run command | Run evidence | Confidence | Remaining gap |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | captured | integration | `tests/auth/google.test.ts` | `bun test tests/auth/google.test.ts` | 3/3 green at abc123 | high |  |\n",
        },
      ],
      rootFiles: [
        {
          filename: "tests/auth/google.test.ts",
          contents: "test('google login characterization', () => {});\n",
        },
      ],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).not.toContain(BEHAVIOR_INVENTORY_VALID_RULE_KEY);
    expect(ruleKeys).not.toContain(BEHAVIOR_LEDGER_VALID_RULE_KEY);
    expect(ruleKeys).not.toContain(BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY);
    expect(ruleKeys).not.toContain(BEHAVIOR_LEDGER_TEST_PATH_EXISTS_RULE_KEY);
  });

  it("accepts an escaped pipe inside a ledger Run command cell", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | gap | none | none | \`bun test auth \\| bun test fallback\` | command unavailable | high | needs harness |\n`,
        },
      ],
    });
    expect(ruleKeysFor(rootDirectory)).not.toContain(BEHAVIOR_LEDGER_VALID_RULE_KEY);
  });

  it("stops the first of two abutting tables before the second header", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | gap | none | none |  |  | high | needs harness |\n| Metric | Value |\n| --- | --- |\n| captured | 0 |\n`,
        },
      ],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).not.toContain("cells but the header has");
  });

  it("ignores a fenced template table when finding behavior ledger tables", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n\`\`\`markdown\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | captured | integration | \`tests/auth.test.ts\` | \`bun test\` | green | high |  |\n\`\`\`\n`,
        },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) =>
        diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY &&
        diagnostic.message.includes("has no markdown table"),
    );
    expect(flagged).toBeDefined();
  });

  it("recognizes balanced emphasis around behavior table headers", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| **_ID_** | **Area** | **Behavior** | **Entry points** | **Existing proof** | **Missing proof** | **Confidence** | **Risk** | **Status** | **Priority** | **Notes** |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n" +
            `${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents:
            "# Behavior ledger\n\n| **ID** | **Status** | **Capture type** | **Test paths** | **Run command** | **Run evidence** | **Confidence** | **Remaining gap** |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | gap | none | none |  |  | high | needs harness |\n",
        },
      ],
    });
    const missingColumnFindings = checkDocsStructure(rootDirectory).filter(
      (diagnostic) =>
        (diagnostic.rule === BEHAVIOR_INVENTORY_VALID_RULE_KEY ||
          diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY) &&
        diagnostic.message.includes("missing required columns"),
    );
    expect(missingColumnFindings).toEqual([]);
  });

  it("selects behavior tables by their headers when summary tables come first", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| Gate | Outcome |\n| --- | --- |\n| Gate 0 | passed |\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Auth | Google login | `src/auth/google.ts:42` | none | no e2e proof | high | high | confirmed | P0 |  |\n",
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents:
            "# Behavior ledger\n\n| Status | Count |\n| --- | --- |\n| captured | 1 |\n\n| ID | Status | Capture type | Test paths | Run command | Run evidence | Confidence | Remaining gap |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | captured | integration | `tests/auth/google.test.ts` | `bun test tests/auth/google.test.ts` | 3/3 green at abc123 | high |  |\n",
        },
      ],
      rootFiles: [
        {
          filename: "tests/auth/google.test.ts",
          contents: "test('google login characterization', () => {});\n",
        },
      ],
    });

    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).not.toContain(BEHAVIOR_INVENTORY_VALID_RULE_KEY);
    expect(ruleKeys).not.toContain(BEHAVIOR_LEDGER_VALID_RULE_KEY);
    expect(ruleKeys).not.toContain(BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY);
  });

  it("flags invalid behavior inventory IDs", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| auth-1 | Auth | Google login |  | none | no e2e proof | sure | urgent | confirmed | soon |  |\n",
        },
      ],
    });
    const findings = checkDocsStructure(rootDirectory).filter(
      (diagnostic) => diagnostic.rule === BEHAVIOR_INVENTORY_VALID_RULE_KEY,
    );
    expect(findings.map((finding) => finding.message).join("\n")).toContain("B-001");
  });

  it("flags malformed behavior inventory enum values", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Auth | Google login |  | none | no e2e proof | sure | urgent | confirmed | soon |  |\n",
        },
      ],
    });
    const findings = checkDocsStructure(rootDirectory).filter(
      (diagnostic) => diagnostic.rule === BEHAVIOR_INVENTORY_VALID_RULE_KEY,
    );
    const messages = findings.map((finding) => finding.message).join("\n");
    expect(messages).toContain("entry point evidence");
    expect(messages).toContain("Confidence");
    expect(messages).toContain("Risk");
    expect(messages).toContain("Priority");
  });

  it("flags confirmed P0/P1 inventory rows without ledger outcomes", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Billing | Downgrade subscription | `src/billing.ts:10` | none | no proof | high | high | confirmed | P0 |  |\n",
        },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("B-001");
  });

  it("keeps coverage errors when a ledger has no markdown table", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        { filename: "BEHAVIOR_LEDGER.md", contents: "# Behavior ledger\n\nNo table yet.\n" },
      ],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(BEHAVIOR_LEDGER_VALID_RULE_KEY);
    expect(ruleKeys).toContain(BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY);
  });

  it("keeps coverage errors when a ledger is missing required columns", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: "# Behavior ledger\n\n| ID | Status |\n| --- | --- |\n| B-001 | captured |\n",
        },
      ],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(BEHAVIOR_LEDGER_VALID_RULE_KEY);
    expect(ruleKeys).toContain(BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY);
  });

  it("normalizes lowercase priority before applying P0/P1 coverage", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Billing | Downgrade subscription | `src/billing.ts:10` | none | no proof | high | high | confirmed | p0 |  |\n",
        },
      ],
    });
    const findings = checkDocsStructure(rootDirectory);
    expect(findings.map((finding) => finding.rule)).toContain(
      BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY,
    );
    expect(findings.map((finding) => finding.message).join("\n")).not.toContain(
      "has Priority `P0`",
    );
  });

  it("does not count an invalid ledger status as a terminal outcome", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Billing | Downgrade subscription | `src/billing.ts:10` | none | no proof | high | high | confirmed | P0 |  |\n",
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents:
            "# Behavior ledger\n\n| ID | Status | Capture type | Test paths | Run command | Run evidence | Confidence | Remaining gap |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | pending | none | none |  |  | medium | not captured |\n",
        },
      ],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(BEHAVIOR_LEDGER_VALID_RULE_KEY);
    expect(ruleKeys).toContain(BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY);
  });

  it("reports malformed inventory rows without inferring coverage fields", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Billing | Downgrade | with | stray pipe | none | no proof | high | high | confirmed | P0 |  |\n",
        },
      ],
    });
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(BEHAVIOR_INVENTORY_VALID_RULE_KEY);
    expect(ruleKeys).not.toContain(BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY);
  });

  it("flags ledger IDs as orphaned when a valid inventory table is empty", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | gap | none | none |  |  | high | needs inventory |\n`,
        },
      ],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain("references B-001");
  });

  it("flags duplicate behavior inventory IDs", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
      ],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_INVENTORY_VALID_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain("repeats behavior ID `B-001`");
  });

  it("flags duplicate behavior ledger IDs", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | gap | none | none |  |  | high | first |\n| B-001 | stale | none | none |  |  | high | duplicate |\n`,
        },
      ],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain("repeats behavior ID `B-001`");
  });

  it("flags invalid ledger capture types", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | gap | manual | none |  |  | high | needs automation |\n`,
        },
      ],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain("Capture type `manual`");
  });

  it("flags captured rows missing Run command and Run evidence", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | captured | integration | \`tests/auth.test.ts\` |  |  | high |  |\n`,
        },
      ],
      rootFiles: [{ filename: "tests/auth.test.ts", contents: "test('auth', () => {});\n" }],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_VALID_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain("has no Run command");
    expect(messages).toContain("has no Run evidence");
  });

  it("flags captured rows with empty Test paths", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | captured | integration |  | \`bun test\` | green at abc123 | high |  |\n`,
        },
      ],
    });
    const messages = checkDocsStructure(rootDirectory)
      .filter((diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_TEST_PATH_EXISTS_RULE_KEY)
      .map((diagnostic) => diagnostic.message)
      .join("\n");
    expect(messages).toContain("has no test path");
  });

  it("flags captured ledger rows that point to missing test paths", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents:
            "# Behavior inventory\n\n| ID | Area | Behavior | Entry points | Existing proof | Missing proof | Confidence | Risk | Status | Priority | Notes |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | Auth | Google login | `src/auth/google.ts:42` | none | no e2e proof | high | high | confirmed | P0 |  |\n",
        },
        {
          filename: "BEHAVIOR_LEDGER.md",
          contents:
            "# Behavior ledger\n\n| ID | Status | Capture type | Test paths | Run command | Run evidence | Confidence | Remaining gap |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| B-001 | captured | integration | `tests/auth/missing.test.ts` | `bun test tests/auth/missing.test.ts` | 3/3 green at abc123 | high |  |\n",
        },
      ],
    });
    const flagged = checkDocsStructure(rootDirectory).find(
      (diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_TEST_PATH_EXISTS_RULE_KEY,
    );
    expect(flagged).toBeDefined();
    expect(flagged?.message).toContain("tests/auth/missing.test.ts");
  });

  it("flags ledger test paths outside the repository even when they exist", () => {
    const outsideFilename = `${path.basename(temporaryRoot)}-outside.test.ts`;
    const outsideTestPath = path.join(path.dirname(temporaryRoot), outsideFilename);
    fs.writeFileSync(outsideTestPath, "test('outside', () => {});\n");
    try {
      const rootDirectory = writeCleanLayout({
        docs: [
          ...cleanDocs,
          {
            filename: "BEHAVIOR_INVENTORY.md",
            contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
          },
          {
            filename: "BEHAVIOR_LEDGER.md",
            contents: `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | captured | integration | \`../${outsideFilename}\` | \`bun test\` | green at abc123 | high |  |\n`,
          },
        ],
      });
      const flagged = checkDocsStructure(rootDirectory).find(
        (diagnostic) => diagnostic.rule === BEHAVIOR_LEDGER_TEST_PATH_EXISTS_RULE_KEY,
      );
      expect(flagged?.message).toContain(`../${outsideFilename}`);
    } finally {
      fs.rmSync(outsideTestPath, { force: true });
    }
  });

  it("parses behavior inventory and ledger tables with CRLF line endings", () => {
    const inventory =
      `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`.replaceAll(
        "\n",
        "\r\n",
      );
    const ledger =
      `# Behavior ledger\n\n${BEHAVIOR_LEDGER_HEADER}\n| B-001 | captured | integration | \`tests/auth.test.ts\` | \`bun test\` | green at abc123 | high |  |\n`.replaceAll(
        "\n",
        "\r\n",
      );
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        { filename: "BEHAVIOR_INVENTORY.md", contents: inventory },
        { filename: "BEHAVIOR_LEDGER.md", contents: ledger },
      ],
      rootFiles: [{ filename: "tests/auth.test.ts", contents: "test('auth', () => {});\r\n" }],
    });
    const behaviorFindings = checkDocsStructure(rootDirectory).filter((diagnostic) =>
      diagnostic.rule.startsWith("docs-structure/behavior-"),
    );
    expect(behaviorFindings).toEqual([]);
  });

  // ── Shape / metadata invariants ───────────────────────────────────────

  it("matches every finding severity to its rule catalog default", () => {
    const rootDirectory = writeCleanLayout({
      docs: [
        ...cleanDocs,
        {
          filename: "BEHAVIOR_INVENTORY.md",
          contents: `# Behavior inventory\n\n${BEHAVIOR_INVENTORY_HEADER}\n${CONFIRMED_BEHAVIOR_ROW}\n`,
        },
      ],
    });
    const diagnostics = checkDocsStructure(rootDirectory);
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.rule === BEHAVIOR_LEDGER_COVERS_CONFIRMED_RULE_KEY &&
          diagnostic.severity === "error",
      ),
    ).toBe(true);
    const catalogByRule = new Map(
      HARNESS_DOCTOR_RULE_CATALOG.filter((entry) => entry.plugin === "harness-doctor").map(
        (entry) => [entry.rule, entry],
      ),
    );
    for (const diagnostic of diagnostics) {
      const catalogEntry = catalogByRule.get(diagnostic.rule);
      expect(catalogEntry).toBeDefined();
      expect(diagnostic.plugin).toBe("harness-doctor");
      expect(diagnostic.severity).toBe(
        catalogEntry?.defaultSeverity === "warn" ? "warning" : "error",
      );
      expect(diagnostic.category).toBe("Maintainability");
      expect(diagnostic.rule.startsWith("docs-structure/")).toBe(true);
      expect(diagnostic.message.length).toBeGreaterThan(0);
      expect(diagnostic.help.length).toBeGreaterThan(0);
    }
  });

  it("returns the missing-entry-point and missing-docs findings for a bare directory", () => {
    const rootDirectory = writeLayout({});
    const ruleKeys = ruleKeysFor(rootDirectory);
    expect(ruleKeys).toContain(ENTRY_POINT_EXISTS_RULE_KEY);
    expect(ruleKeys).toContain(DOCS_DIRECTORY_EXISTS_RULE_KEY);
  });

  it("never throws on a missing project directory", () => {
    const missing = path.join(temporaryRoot, "does-not-exist");
    expect(() => checkDocsStructure(missing)).not.toThrow();
    expect(ruleKeysFor(missing)).toContain(ENTRY_POINT_EXISTS_RULE_KEY);
  });
});

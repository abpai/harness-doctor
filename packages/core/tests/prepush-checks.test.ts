import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkPrepushChecks } from "@harness-doctor/core";

const FIXTURES_DIRECTORY = path.resolve(import.meta.dirname, "fixtures", "check-prepush-checks");

const PREPUSH_RULE_KEY = "require-prepush-checks";

interface FixtureExpectation {
  readonly name: string;
  readonly description: string;
  readonly expectedRuleKeys: ReadonlyArray<string>;
  readonly expectedSubstrings: ReadonlyArray<string>;
}

const FIXTURE_EXPECTATIONS: ReadonlyArray<FixtureExpectation> = [
  {
    name: "ci-check-no-wiring",
    description: "CI runs prettier and nothing runs it earlier → one warning naming the tool",
    expectedRuleKeys: [PREPUSH_RULE_KEY],
    expectedSubstrings: ["prettier"],
  },
  {
    name: "gitlab-ruff-no-wiring",
    description: "the same gap in a Python repo on GitLab CI → one warning, no Node files involved",
    expectedRuleKeys: [PREPUSH_RULE_KEY],
    expectedSubstrings: ["ruff"],
  },
  {
    name: "ci-check-tracked-hooks-directory",
    description: "a tracked hooks directory already wires the check → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "ci-check-precommit-framework",
    description: "the pre-commit framework counts as wiring → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "ci-check-husky",
    description: "husky counts as wiring → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "ci-check-lefthook",
    description: "lefthook counts as wiring → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "ci-formatter-write-mode",
    description:
      "CI only reformats in write mode, which can never fail on formatting → silent (regression: gofmt -w was reported as a gate)",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "ci-formatter-check-mode",
    description: "the same formatter asked to verify does gate the build → one warning",
    expectedRuleKeys: [PREPUSH_RULE_KEY],
    expectedSubstrings: ["gofmt"],
  },
  {
    name: "ci-task-indirection",
    description:
      "CI runs a `lint` task whose tool is defined elsewhere, the most common shape → one warning",
    expectedRuleKeys: [PREPUSH_RULE_KEY],
    expectedSubstrings: ["bun run lint"],
  },
  {
    name: "ci-task-writes-only",
    description: "a bare `format` task usually rewrites rather than verifies → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "ci-without-cheap-check",
    description: "CI only runs tests and typechecks, so there is no cheap gate to protect → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
  {
    name: "no-ci-at-all",
    description: "no CI means no gate to rerun → silent",
    expectedRuleKeys: [],
    expectedSubstrings: [],
  },
];

describe("checkPrepushChecks", () => {
  for (const expectation of FIXTURE_EXPECTATIONS) {
    it(expectation.description, () => {
      const diagnostics = checkPrepushChecks(path.join(FIXTURES_DIRECTORY, expectation.name));

      expect(diagnostics.map((diagnostic) => diagnostic.rule)).toEqual([
        ...expectation.expectedRuleKeys,
      ]);
      for (const substring of expectation.expectedSubstrings) {
        expect(diagnostics.some((diagnostic) => diagnostic.message.includes(substring))).toBe(true);
      }
    });
  }

  it("points at the CI file and line that enforces the check", () => {
    const [diagnostic] = checkPrepushChecks(path.join(FIXTURES_DIRECTORY, "ci-check-no-wiring"));

    expect(diagnostic?.filePath).toBe(path.join(".github", "workflows", "ci.yml"));
    expect(diagnostic?.line).toBeGreaterThan(0);
    expect(diagnostic?.severity).toBe("warning");
    expect(diagnostic?.category).toBe("Maintainability");
  });

  it("returns nothing for a directory that does not exist", () => {
    expect(checkPrepushChecks(path.join(FIXTURES_DIRECTORY, "absent-fixture"))).toEqual([]);
  });

  it("survives an unreadable CI path instead of taking the scan down", () => {
    const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "prepush-checks-"));
    try {
      // A directory where a workflow file is expected: reading it throws, and
      // the check has to treat that as "no evidence", not as a crash.
      fs.mkdirSync(path.join(temporaryRoot, ".github", "workflows", "ci.yml"), {
        recursive: true,
      });
      expect(() => checkPrepushChecks(temporaryRoot)).not.toThrow();
      expect(checkPrepushChecks(temporaryRoot)).toEqual([]);
    } finally {
      fs.rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
});

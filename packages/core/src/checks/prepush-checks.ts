import fs from "node:fs";
import path from "node:path";
import { isDirectory, isFile } from "../project-info/index.js";
import type { Diagnostic } from "../types/index.js";

const PREPUSH_CHECKS_RULE_KEY = "require-prepush-checks";

/**
 * CI definitions worth reading. Every entry is a well-known fixed location, so
 * the scan stays deterministic and cheap: no globbing beyond one workflow
 * directory.
 */
const CI_WORKFLOW_DIRECTORY = path.join(".github", "workflows");
const CI_FILES = [
  ".gitlab-ci.yml",
  ".gitlab-ci.yaml",
  path.join(".circleci", "config.yml"),
  path.join(".circleci", "config.yaml"),
  "azure-pipelines.yml",
  "azure-pipelines.yaml",
  ".travis.yml",
  path.join(".buildkite", "pipeline.yml"),
] as const;

/**
 * Linters that fail on a violation by default, so naming one is already
 * evidence of a gate.
 */
const CHECKING_TOOL_PATTERN =
  /\b(eslint|oxlint|stylelint|flake8|pylint|golangci-lint|clippy|ktlint|detekt|rubocop|standardrb|phpcs|swiftlint|shellcheck|buf lint|ruff check)\b/i;

/**
 * Formatters, which only gate a build when asked to verify rather than
 * rewrite. `gofmt -w` reformats generated sources during a build and can never
 * fail on formatting; `gofmt -l` can.
 */
const FORMATTER_PATTERN =
  /\b(prettier|biome|dprint|black|isort|gofmt|rustfmt|cargo fmt|swift-format|clang-format|dotnet format|shfmt|terraform fmt|spotless|ruff format)\b/i;

const CHECK_FLAG_PATTERN =
  /(--check\b|--check-only\b|--list-different\b|--diff\b|--dry-run\b|--verify\b|\s-l\b)/i;

/** Write-mode invocations rewrite files instead of failing, so they gate nothing. */
const FIX_FLAG_PATTERN = /(--write\b|--fix\b|\s-w\b|\s-i\b)/i;

/**
 * Most CI files never name the tool: they run a task whose definition lives in
 * package.json, a Makefile, or a task runner. A task called `lint` is a check
 * by near-universal convention. Bare `format` and `fmt` are deliberately
 * absent, because those usually rewrite rather than verify.
 */
const GATING_TASK_PATTERN =
  /\b(?:npm|pnpm|yarn|bun|npx|deno|make|just|task|rake|mise|hatch|tox|nox)\s+(?:run\s+|-e\s+|-s\s+)?(?:lint(?::[\w:-]+)?|format:check|fmt:check|check-format|check:format|style)\b/i;

/**
 * Ways a repository can wire a check to run before a commit or push reaches
 * CI. Each is a tracked file or directory, so the finding stays a fact about
 * the repository rather than about one developer's machine: `core.hooksPath`
 * lives in local git config, which a repository scan cannot read for anyone
 * else.
 */
const HOOK_FILES = [
  ".pre-commit-config.yaml",
  ".pre-commit-config.yml",
  "lefthook.yml",
  "lefthook.yaml",
  "lefthook.toml",
  ".lefthook.yml",
  ".lefthook.yaml",
] as const;

const HOOK_DIRECTORIES = [
  ".husky",
  ".githooks",
  "githooks",
  "hooks",
  path.join(".github", "hooks"),
] as const;

const SIMPLE_GIT_HOOKS_PATTERN = /"simple-git-hooks"\s*:/;

interface CheapCheckEvidence {
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
  readonly tool: string;
}

const readFileSafely = (filePath: string): string | null => {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return null;
  }
};

const listDirectorySafely = (directoryPath: string): ReadonlyArray<string> => {
  try {
    return fs.readdirSync(directoryPath);
  } catch {
    return [];
  }
};

/**
 * A line gates the build when it names a linter, or names a formatter and asks
 * it to verify. Write-mode wins over both: a command that rewrites files
 * cannot fail on what it just rewrote.
 */
const matchGatingInvocation = (lineText: string): RegExpExecArray | null => {
  if (FIX_FLAG_PATTERN.test(lineText)) return null;

  const checkingTool = CHECKING_TOOL_PATTERN.exec(lineText);
  if (checkingTool !== null) return checkingTool;

  const formatter = FORMATTER_PATTERN.exec(lineText);
  if (formatter !== null && CHECK_FLAG_PATTERN.test(lineText)) return formatter;

  return GATING_TASK_PATTERN.exec(lineText);
};

const findCheapCheckInFile = (
  rootDirectory: string,
  relativePath: string,
): CheapCheckEvidence | null => {
  const content = readFileSafely(path.join(rootDirectory, relativePath));
  if (content === null) return null;

  const lines = content.split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex];
    if (lineText === undefined) continue;
    const match = matchGatingInvocation(lineText);
    if (match === null) continue;
    return {
      filePath: relativePath,
      line: lineIndex + 1,
      column: match.index + 1,
      tool: match[0],
    };
  }
  return null;
};

/**
 * Sorts a repository's primary CI definition first, so the diagnostic cites the
 * gate a reader recognizes rather than whichever workflow happens to sort
 * first.
 */
const compareWorkflowPriority = (left: string, right: string): number => {
  const rank = (entry: string): number => (/^ci\.ya?ml$/i.test(entry) ? 0 : 1);
  return rank(left) - rank(right) || left.localeCompare(right);
};

/**
 * First CI definition that can fail on a formatter or linter, if any. Files are
 * visited in a fixed order so the same repository always cites the same
 * evidence.
 */
const findCiEnforcedCheapCheck = (rootDirectory: string): CheapCheckEvidence | null => {
  const workflowDirectory = path.join(rootDirectory, CI_WORKFLOW_DIRECTORY);
  const workflowFiles = isDirectory(workflowDirectory)
    ? [...listDirectorySafely(workflowDirectory)]
        .filter((entry) => entry.endsWith(".yml") || entry.endsWith(".yaml"))
        .sort(compareWorkflowPriority)
        .map((entry) => path.join(CI_WORKFLOW_DIRECTORY, entry))
    : [];

  for (const relativePath of [...workflowFiles, ...CI_FILES]) {
    const evidence = findCheapCheckInFile(rootDirectory, relativePath);
    if (evidence !== null) return evidence;
  }
  return null;
};

/** True when the repository tracks any pre-commit or pre-push wiring. */
const hasTrackedHookWiring = (rootDirectory: string): boolean => {
  if (HOOK_FILES.some((hookFile) => isFile(path.join(rootDirectory, hookFile)))) return true;

  const tracksAHookDirectory = HOOK_DIRECTORIES.some((hookDirectory) => {
    const absoluteDirectory = path.join(rootDirectory, hookDirectory);
    if (!isDirectory(absoluteDirectory)) return false;
    return listDirectorySafely(absoluteDirectory).some((entry) => !entry.startsWith("."));
  });
  if (tracksAHookDirectory) return true;

  const packageJsonContent = readFileSafely(path.join(rootDirectory, "package.json"));
  return packageJsonContent !== null && SIMPLE_GIT_HOOKS_PATTERN.test(packageJsonContent);
};

/**
 * Flag a repository whose CI fails on a cheap mechanical check that nothing
 * runs beforehand. The cost is a full gate rerun to learn something a local
 * command answers in seconds.
 *
 * Both halves must hold before this says anything: the finding is only real
 * where CI actually enforces such a check, and the repository is free to wire
 * the check up any way it likes. Same `(rootDirectory) => Diagnostic[]`
 * contract as `checkPnpmHardening`.
 */
export const checkPrepushChecks = (rootDirectory: string): Diagnostic[] => {
  const evidence = findCiEnforcedCheapCheck(rootDirectory);
  if (evidence === null) return [];
  if (hasTrackedHookWiring(rootDirectory)) return [];

  return [
    {
      filePath: evidence.filePath,
      plugin: "harness-doctor",
      rule: PREPUSH_CHECKS_RULE_KEY,
      severity: "warning",
      message: `CI can fail on \`${evidence.tool}\` here, but nothing in the repository runs it before a commit reaches CI — a mechanical formatting failure costs a full gate rerun to discover`,
      help: "Track a pre-commit or pre-push hook running the same check (a tracked hooks directory, .pre-commit-config.yaml, lefthook, or husky), or document the pre-push command in the agent entry point",
      line: evidence.line,
      column: evidence.column,
      category: "Maintainability",
    },
  ];
};

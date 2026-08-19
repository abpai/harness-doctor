---
"@harness-doctor/core": minor
"@andypai/harness-doctor": minor
---

Add the `require-prepush-checks` structural check. It warns when CI can fail on
a cheap mechanical check — a linter, or a formatter asked to verify — that
nothing in the repository runs before a commit reaches CI, which turns a
formatting slip into a full gate rerun.

The check is ecosystem-neutral on both halves: it recognizes gates written as
direct tool invocations or as a `lint` task, across GitHub Actions, GitLab,
CircleCI, Azure, Travis, and Buildkite; and it accepts any pre-commit wiring,
whether that is a tracked hooks directory, `.pre-commit-config.yaml`, lefthook,
husky, or `simple-git-hooks`. Write-mode invocations such as `gofmt -w` are
ignored, because a command that rewrites files cannot fail on what it rewrote.

---
name: pr-review
description: Review a Recamans change the way a PR reviewer would — the current branch against main, or a GitHub PR number — for correctness and black-box test coverage of new behavior. Use when asked to review a PR, branch, or diff. Pass --post to post the review as a PR comment.
---

# Recamans PR review

## 1. Get the diff

- No argument: `git fetch origin main`, then `git diff origin/main...HEAD` plus `git log --oneline origin/main..HEAD`. Use `origin/main`, not local `main`. Include uncommitted changes (`git diff HEAD`) if any.
- A PR number: `gh pr view <n>` and `gh pr diff <n>`.

Read every changed file in full around each hunk, not only the hunk itself.

## 2. Check

Rank by severity. Only report things you can point at a line for.

**Correctness (`src/core`)**
- Sequence logic: off-by-one in step size, revisiting a value after a backward step, non-positive values, input validation.
- Performance: anything quadratic that should be linear (use a Set for visited values).
- No `Math.random()` in core.

**Tests (from CLAUDE.md)**
- New or changed public behavior in `src/core` without a test in `tests/blackbox`: flag it.
- A black-box test importing anything but `@/core`, mocking internals, or asserting on private state: flag it.
- Something exported only so a test could reach it: flag it.
- Run `.claude/skills/coverage-gate/gate.sh` and include the result.

## 3. Output

```
## Review: <branch or PR #>
Gate: <pass/fail, NN.N%>

1. [high|medium|low] path/to/file.ts:LINE — what's wrong. Failure: concrete input → wrong result.

No issues found in: <areas checked clean>
```

Keep it to real findings. No style nits unless they hide a bug.

## 4. Posting

Only with `--post` and a PR number: `gh pr comment <n> --body-file <review.md>`. Without `--post`, print the review only.

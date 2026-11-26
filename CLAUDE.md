# Recamans

Small TypeScript experiment around Recamán's sequence.

- `src/core`: all logic. Public API is `src/core/index.ts`.
- `tests/blackbox`: black-box tests, import only from `@/core`. These are what the coverage gate measures.
- `tests/unit`: optional white-box tests, not counted by the gate.

Package manager: pnpm. Lint: `pnpm lint`. Types: `pnpm typecheck`. Test: `pnpm test`.

## Before calling a change done

1. `pnpm lint` and `pnpm typecheck` pass.
2. Run the `coverage-gate` skill (`.claude/skills/coverage-gate/gate.sh`). It runs the whole suite. Never lower the threshold without asking.
3. For a branch or PR, run the `pr-review` skill.

Core behavior changes ship with black-box tests in the same change. No `Math.random()` in `src/core`.

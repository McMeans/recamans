# Recamans

Small TypeScript experiment around Recamán's sequence.

- `src/core`: all logic. Public API is `src/core/index.ts`.
- `tests/blackbox`: black-box tests, import only from `@/core`. These are what the coverage gate measures.
- `tests/unit`: optional white-box tests, not counted by the gate.

Package manager: pnpm. Lint: `pnpm lint`. Types: `pnpm typecheck`. Test: `pnpm test`.

## Before calling a change done

1. `pnpm lint` and `pnpm typecheck` pass.
2. Run the coverage gate: `scripts/coverage-gate.sh`. It runs the whole suite. Never lower the threshold without asking. When it fails, follow `.agents/skills/coverage-gate/SKILL.md`.
3. For a branch or PR, review it with the checklist in `.agents/skills/pr-review/SKILL.md`.

Core behavior changes ship with black-box tests in the same change. No `Math.random()` in `src/core`.

## Working across agents

This repo is worked on by more than one coding agent (Claude Code, Gemini CLI, Antigravity, Codex). Keep it tool-neutral:

- This file is the single source of project rules. `CLAUDE.md` only imports it; `.gemini/settings.json` points Gemini at it. Don't put rules anywhere else.
- Shared skills live in `.agents/skills/<name>/SKILL.md`, with `name` and `description` frontmatter. `.claude/skills/<name>` entries are symlinks to them. Add a new shared skill there, not in a tool's own folder.
- Scripts that CI or any agent runs live in `scripts/`, not inside a skill or tool folder.
- Hand off through git: commit work in progress to the branch and keep the PR description current (what's done, what's left, open questions), so the next agent can pick up from the branch alone.

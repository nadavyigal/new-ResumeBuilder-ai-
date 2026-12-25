# Repository Guidelines

**Run `scripts/check.sh` before saying done.** (Lint, typecheck and Jest, the same as CI. Review rules: `REVIEW.md`.)

## Before you change something a user can see
- Read `PRODUCT.md` (who it is for, what it may promise) and `DESIGN.md` (colors, type, components).
- Data, sign-in, payments, uploads or AI input: read `docs/security-principles.md`.
- Before you commit, run the `verify` skill (`.agents/skills/verify/SKILL.md`): it runs the app and tries to break the change.

## Project Structure & Module Organization
- `src/app`: Next.js routes, API handlers, layouts and pages.
- `src/components`: Reusable React components (PascalCase files).
- `src/lib`: Core logic (Supabase, OpenAI, parsers, templates, utils).
- `public`: Static assets (icons, images).
- `supabase`: Local config and SQL migrations.
- `scripts`: Setup and verification utilities (Supabase, auth).

## Build, Test, and Development Commands
- `npm run dev` — Start local dev server with hot reload.
- `npm run build` — Production build (Next.js + TypeScript).
- `npm start` — Run the compiled production server.
- `npm run lint` — Lint code with ESLint.

## Coding Style & Naming Conventions
- TypeScript-first; 2-space indentation; prefer explicit types at module boundaries.
- React functional components; files `PascalCase.tsx` in `src/components`.
- Modules/utilities in `src/lib` use kebab-case (e.g., `resume-versions.ts`).
- Next.js route segments are lowercase; pages named `page.tsx`.
- Run `npm run lint` locally before pushing.

## Testing Guidelines
- Jest runs the unit, contract, API and agent tests in `tests/` and in `__tests__` folders under `src/` (`npx jest`). Playwright runs the browser tests in `e2e/`.
- Add new Jest tests next to the closest existing ones.
- Aim for focused tests on utilities and API routes; keep fixtures small and deterministic.

## Commit & Pull Request Guidelines
- Use clear, imperative subject lines: "Add X", "Fix Y"; keep to ~72 chars.
- Describe motivation and approach; link related issues (e.g., `Closes #123`).
- Conventional Commits encouraged: `feat:`, `fix:`, `chore:`, `refactor:`.
- PRs should include: summary, screenshots for UI changes, and test notes.

## Security & Configuration Tips
- Create `.env.local` for secrets. Common vars: `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Never commit secrets or `.env*` files. Validate configs with `scripts/verify-setup.js`.
- Review SQL changes in `supabase/migrations` and keep them idempotent.


## Session End Rule: Nothing Stays Local

Every session that produces committed code ends with a push and an open PR (or an explicit handoff) before declaring done. No exceptions. This applies to Claude Code, Codex, and Cursor alike.

1. Before declaring done, run `git status --short --branch` and `git log --oneline @{u}..` and report the output in the final message.
2. If you cannot push or open a PR, end with exactly: "N commits are local-only on branch X - you need to push and open a PR."
3. Never leave work in a worktree without reporting the worktree path and branch in the final message.
4. Safety net: the Agentic OS Stranded Work board (`./agentic-os refresh`, then PROJECT-STATUS.md) lists every unpushed branch, local-only commit, and leftover worktree across all projects. It runs as part of the morning brief.

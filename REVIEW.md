# Review rules (Resumely web)

How many AI reviews a PR needs: Agentic OS `GLOBAL-WORKFLOWS.md` section 7b.
This file says what a review must look for.

## Blockers (must be fixed before merge)

- A bug or a regression in behavior that worked before.
- A security hole: auth bypass, missing RLS, a leaked secret, an open Supabase function.
- Anything that can lose, leak or mix up user data (resumes, job posts, credits).
- Red CI, or `scripts/check.sh` not run or not passing.
- Scope creep: changes the PR description does not explain.

Resumely-specific blockers:

- The optimizer adds a claim the candidate did not make: a skill, a title, years,
  leadership, or the hiring company's name as a skill (see `tasks/lessons.md`).
- A new Supabase function or table without `REVOKE` from `anon`/`authenticated`
  and RLS, or Apple IAP receipt checks that accept a refunded or replayed payload.
- Hebrew (RTL) copy that mixes a Latin word, a colon and a number, or English UI
  strings with no Hebrew version.

## Evidence

Every finding names `path/to/file.ts:line` and what goes wrong, with an input or
step that shows it. No file:line evidence, no blocker.

## Nits
At most five nits per review, clearly marked as nits. They never block a merge.

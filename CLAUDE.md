# CLAUDE.md — ResumeBuilder

> Global rules and skills catalog: `~/.claude/CLAUDE.md` (auto-loaded every session).
> Read `docs/agent-os/project-context.md` and `tasks/lessons.md` at session start.
> Follow the planning protocol for any task touching more than 2 files: plan, get approval, implement one story at a time.

---

## Operating Mode

Plan before code. One story at a time. Lint + tests before done.

Source of truth hierarchy:
1. `docs/agent-os/project-context.md` — scope, decisions, open questions
2. `docs/` plan files — `plan.contracts.md`, `plan.deploy.md`, `plan.rollout.md`
3. This file — commands and architecture
4. The code

---

## Development Commands

Run from the repo root (the Next.js app lives at the repo root — there is no `resume-builder-ai/` subdirectory):

```bash
npm run dev      # Start dev server at http://localhost:3000
npm run build    # Build for production
npm run start    # Start production server
npm run lint     # Run ESLint
```

Package manager: npm. If a yarn.lock exists, still prefer npm.

**Before declaring any task done (run in order):**
```bash
npm run lint
npx tsc --noEmit
npm run build
```

---

## Architecture Overview

AI Resume Optimizer — a Next.js application that analyzes resumes against job descriptions, generates AI-powered improvements, and scores ATS compatibility.

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js (App Router) + TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| Database + Auth | Supabase (PostgreSQL + RLS + Auth) |
| AI | OpenAI |
| Storage | Supabase Storage |
| Payments | Apple In-App Purchase export credits, verified server-side (`/api/v1/iap/*`, `src/lib/iap.ts`). No Stripe code in `src/`. |

### Core Data Flow

1. **Resume Ingestion** → parse PDF/DOCX → structured JSON
2. **Job Description Input** → paste text or URL → clean/structure
3. **AI Optimization** → GPT analyzes resume vs JD → generates improvements
4. **ATS Scoring** → keyword match % using embeddings
5. **Template Rendering** → professional output templates
6. **Export** → PDF/DOCX download

### Directory Structure

```
.                            ← repo root, run all commands from here
├── src/
│   ├── app/                # Next.js App Router
│   │   ├── api/            # API routes
│   │   ├── auth/           # Signin, signup pages
│   │   ├── dashboard/      # Main app
│   │   ├── layout.tsx
│   │   └── page.tsx        # Landing page
│   ├── components/
│   │   ├── auth/
│   │   ├── layout/
│   │   ├── providers/
│   │   └── ui/             # shadcn/ui components
│   ├── lib/
│   │   ├── ai-optimizer/   # Resume optimization pipeline (runOptimizePipeline)
│   │   ├── ats/            # ATS scoring
│   │   ├── prompts/        # AI prompts
│   │   ├── constants.ts
│   │   ├── supabase.ts     # Browser Supabase client
│   │   ├── supabase-server.ts  # Server Supabase client
│   │   └── utils.ts
│   └── types/
├── evals/resume-optimizer/  # LM-judge eval for the AI optimizer (npm run eval:resume)
├── tests/                   # Jest unit/contract/api/agent tests
└── .claude/agents/          # Subagents (architect, code-reviewer, qa-tdd, etc.)
```

### API Routes

- `POST /api/upload-resume` — parse and store resume (job description travels with it)
- `POST /api/optimize` — run AI optimization
- `POST /api/ats/score`, `POST /api/public/ats-check` — Match Score (signed-in / free public check)
- `GET /api/download/[id]` — export PDF/DOCX
- `/api/v1/*` — iOS and dashboard API (optimizations, design, chat, expert workflows, credits, IAP, consent)

### Database Tables (Supabase)

`profiles`, `resumes`, `job_descriptions`, `optimizations`, `templates`, `events`

All tables use Row Level Security (RLS). Never query without considering RLS. Use `.maybeSingle()` not `.single()` unless the row is guaranteed to exist.

### Business Model

See `docs/agent-os/project-context.md` → Business Model (pricing v2, iOS export credits). The web gate is `MONETIZATION_ENABLED` in `src/lib/premium-access.ts`.

### Environment Variables Required

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
OPENAI_API_KEY
NEXT_PUBLIC_POSTHOG_KEY / POSTHOG_API_KEY (analytics; full list in .env.example)
```

### Development Patterns

- TypeScript strict mode
- Path alias: `@/*` → `src/*`
- Server vs browser Supabase clients: use `supabase-server.ts` in Route Handlers, `supabase.ts` in client components
- Rate limiting required on all AI routes (OpenAI calls)
- shadcn/ui for all new UI components

---

## Do NOT Rules

- Do not modify `.env*` files or commit secrets
- Do not add npm dependencies without asking
- Do not change Supabase migrations or RLS policies without explicit instruction
- Do not call OpenAI in a new route without adding rate limiting
- Do not refactor unrelated code during a bug fix
- Do not leave `console.log` in production code paths

---

## Known Issues / Lessons

See `tasks/lessons.md` when it exists. Until then, known patterns:

- **Supabase 406:** `.single()` on 0 or multiple rows → use `.maybeSingle()`
- **Wrong Supabase project:** verify `NEXT_PUBLIC_SUPABASE_URL` subdomain matches your dashboard
- **OpenAI timeout:** streaming responses need `export const maxDuration = 60` in the route file

## Second Brain (Builder OS vault)

Vault: `/Users/nadavyigal/Developer/Nadav Builder OS`. Product context, past decisions and lessons live there, not in this repo. Added 2026-12-09: in the 60 days before, no session opened it.

- **Before planning** a feature, release, pricing or strategy change: read `02-Products/ResumeBuilder/ResumeBuilder Brain Map.md` (short, regenerated daily), then `grep -ril "<topic>"` the vault and open only the matching notes. Do not read `wiki-index.md` whole (about 14k tokens).
- **After** a release, a durable decision or a lesson: add one dated line to `02-Products/ResumeBuilder/ResumeBuilder.md` under Current State, and one entry to `wiki-log.md`. The vault is backed up nightly; do not commit it from this repo.
- Skip the vault for small fixes, copy edits and test-only work.

## Session End Rule: Nothing Stays Local

Every session that produces committed code ends with a push and an open PR (or an explicit handoff) before declaring done. No exceptions. This applies to Claude Code, Codex, and Cursor alike.

1. Before declaring done, run `git status --short --branch` and `git log --oneline @{u}..` and report the output in the final message.
2. If you cannot push or open a PR, end with exactly: "N commits are local-only on branch X - you need to push and open a PR."
3. Never leave work in a worktree without reporting the worktree path and branch in the final message.
4. Safety net: the Agentic OS Stranded Work board (`./agentic-os refresh`, then PROJECT-STATUS.md) lists every unpushed branch, local-only commit, and leftover worktree across all projects. It runs as part of the morning brief.

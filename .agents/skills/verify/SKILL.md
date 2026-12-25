---
name: verify
description: Check a Resumely web change by running the site and trying to break the changed flow. Use before committing or shipping anything a user can see or an API route returns. Not for docs or test-only changes.
---

# Verify (Resumely web)

`scripts/check.sh` proves the code compiles and the tests pass. This proves the change works.

## 1. Pick the size
- **Small** (copy, one component, one style): the changed page only, English and Hebrew.
- **Normal** (a flow, a route, shared code): the changed flow end to end, then step 3.
- Already verified this session and nothing relevant changed since? Say so and stop.

## 2. Run it
From the repo root. Needs `node_modules` (`npm ci`).

```bash
NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder-anon-key npx next dev -p 3100
```

These are the placeholder values CI uses. Public pages work with them; sign-in, saved data and AI calls do not. Use a real `.env.local` only if the founder already has one there. Never print it.

- English: `http://localhost:3100/` (no `/en`). Hebrew: `/he`. Free check: `/ats-checker` and `/he/ats-checker`.
- The first open of each page compiles for about 25 seconds. Wait; it is not broken.
- Use the built-in browser. Check desktop, then the mobile preset.
- Free check flow without a backend (needs Playwright's Chromium, installed once with `npx playwright install chromium`): `PLAYWRIGHT_BASE_URL=http://localhost:3100 npx playwright test e2e/ats-checker-activation.spec.ts`

## 3. Try to break it
Pick what fits the change:
- A wrong file type, an empty file, a job post under 100 words, a very long one.
- Double click on submit, reload halfway, browser back.
- Hebrew: layout is right to left, nothing is cut off, no English strings left.
- API route: no session, another user's id, a malformed body. Expect 401, 403, 404 or 400, never a 500 or someone else's data.
- Optimizer or prompt change: the output adds no skill, title, year or employer the resume did not have. Run `npm run eval:resume:estimate` first; the paid eval needs the founder's yes.

## 4. Report
Say what you opened, what you did and what it showed, with a screenshot of the changed screen. Name what you could not check (signed-in screens, live AI) and why. If it did not start, give the error. Stop the server you started.

Never test against the live site or live database with made-up data.

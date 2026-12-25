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
From the root of a checkout with **no env file**, such as a fresh worktree. Next.js loads every key in `.env.local`, so a made-up test there would reach live analytics, AI and data. The command stops if one exists, and `env -i` keeps out keys set in your shell. Needs `node_modules` (`npm ci`).

```bash
if ls -d .env .env.local .env.development .env.development.local 2>/dev/null | grep .; then echo "STOP: env file found. Use a fresh worktree."
elif lsof -nP -iTCP:3100 -sTCP:LISTEN; then echo "STOP: port 3100 is in use."; else
env -i HOME="$HOME" PATH="$PATH" NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder-anon-key npx next dev -p 3100
fi
```

If it prints STOP, open nothing on 3100 and run no browser test: that server is not yours and may use real keys. For a busy port, pick a free one and change it everywhere below.

These are the placeholder values CI uses. Public pages open with them. Sign-in, saved data, AI calls and **submitting the free check** do not work: its route needs a database and answers 500 for every request. Report those as not checked. Use a real backend only if the founder names a test project for it.

Google Analytics is the exception: its ID is fixed in `src/app/layout.tsx`, so every page you open in dev still counts as a visit. Open only the pages you need, and say so in the report.

- English: `http://localhost:3100/` (no `/en`). Hebrew: `/he`. Free check: `/ats-checker` and `/he/ats-checker`.
- The first open of each page compiles for about 25 seconds. Wait; it is not broken. Open `/ats-checker` once before you run the browser test, or it can time out.
- Use the built-in browser. Check desktop, then the mobile preset.
- Free check flow with a faked API answer, so it proves the screens and not the route (needs Playwright's Chromium, installed once with `npx playwright install chromium`): `PLAYWRIGHT_BASE_URL=http://localhost:3100 npx playwright test e2e/ats-checker-activation.spec.ts`

## 3. Try to break it
Pick what fits the change:
- In the browser: a wrong file type, a job post under 100 words, a very long one.
- Double click on submit, reload halfway, browser back. For the free check, use the faked Playwright answer; a real submit returns 500 here.
- Hebrew: layout is right to left, nothing is cut off, no English strings left.
- API route: no session, another user's id, an empty file, a malformed body. Prove these with Jest route tests and a faked database. Expect 401, 403, 404 or 400, never a 500 or someone else's data.
- Optimizer or prompt change: the output adds no skill, title, year or employer the resume did not have. Run `npm run eval:resume:estimate` first; the paid eval needs the founder's yes.

## 4. Report
Say what you opened, what you did and what it showed, with a screenshot of the changed screen. Name what you could not check (signed-in screens, live AI) and why. If it did not start, give the error. Stop the server you started.

Never test against the live site or live database with made-up data.

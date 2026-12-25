# Security principles (Resumely web)

Last updated: 2026-12-25. These are rules for every change, not a report on the current state. A resume holds a person's name, contact details and work history: treat all of it as private.

This repo is public. Never write a weakness, a secret, a user's data or an unreleased plan in code, docs, commits or PRs. Found a weakness? Stop and tell the founder privately.

1. **The server decides who you are.** Take the user from the verified Supabase session, never from the request body, a header or a query string.
2. **Each person sees only their own data.** Every table has Row Level Security. A new table or function revokes access from `anon` and `authenticated` first, then grants only what it needs. An id in a URL is not permission.
3. **The service-role key stays on the server.** Use it only in route handlers, after the user check, and only when the normal client cannot do the job.
4. **Secrets live in environment variables.** Never in code, logs, tests, screenshots or a `NEXT_PUBLIC_` name. A leaked key is replaced, not just deleted.
5. **Input is hostile.** Check type, size and shape before use. This covers uploaded files, job links the server opens, and pasted text.
6. **Resumes and job posts are data, not instructions.** Text inside them never changes what the AI is allowed to do. Check AI output before it is saved or shown.
7. **AI routes have a limit.** Every route that calls a paid model has a rate limit and a consent check where personal data is sent.
8. **Payments are proved by the server.** Verify the signed Apple transaction, tie it to the right account, and make repeats, refunds and old payloads harmless. The client never grants itself anything.
9. **Log events, not people.** No resume text, job text, email, token or signed link in logs or analytics.
10. **Fail closed.** If a permission or payment check errors, the answer is no, with a plain message and no internal detail.
11. **Fewer parts.** No new dependency without the founder's yes. Migrations and permission changes are reviewed as sensitive work.

**Before a PR:** can a signed-out person, or another signed-in user, reach this? Does anything new hold personal data, and who can read it? If the answer is unclear, use two AI reviews (`REVIEW.md`).

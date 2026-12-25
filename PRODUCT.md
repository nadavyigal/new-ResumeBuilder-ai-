# Product

Last updated: 2026-12-25. This page says who Resumely web is for and what it may promise. Scope, pricing detail and decisions: `docs/agent-os/project-context.md`.

## Register

product (the landing page, blog and `/ats-checker` are brand)

## Users

1. **The active job seeker.** Applies to several jobs a week, often from a phone. Sends the same resume everywhere and cannot see what a job asks for that the resume does not show.
2. **The career changer.** Has real experience, but it is written for another field. Needs to see the gaps and describe true skills in the new field's words.
3. **The Hebrew-speaking job seeker.** Applies in Israel, in Hebrew, English or both. Needs text written in Hebrew, not translated, and a right-to-left layout that works.

Where they are: stressed, short on time, about to send something that matters.

## Product Purpose

Paste the job, see what is missing, fix it, export a resume that fits that job. The web app does the free check, the tailoring and the export. It also serves the API for the Resumely iPhone app.

Success: a person exports a resume they would be glad to send, and every line in it is true.

Not this product: a job board, an auto-apply bot, a resume writer that invents experience, an official ATS score.

## Promises and limits

- **The Resumely Match Score is an estimate** of how a resume fits one job post. It is not an employer's score. Say so wherever the score appears.
- **No promise about ATS results, interviews or offers.** Never "pass ATS", "beat the bots", "guaranteed" or a success rate.
- **The optimizer never adds claims.** No new skill, title, employer, date, degree or number. If a job asks for something the resume does not show, name the gap and let the person decide.
- **Free means free.** The Match Score is never behind payment. Web exports are not charged today.
- The person approves changes and can always get back to the original.

## Brand Personality

**Calm, practical, honest.** Talk to a capable adult under stress. Short sentences and common words. State the gap, then the fix. No alarm, no hype, no cheering.

Words to use: tailor, fit, Match Score, missing skills, keeps your voice.

Resumely is its own brand. Never share copy, colors or examples with other products.

## Anti-references

- Score sites that scare people with a red number and then sell the fix.
- Template galleries where the look matters more than the job.
- AI rewrites that sound like everyone else.

## Design Principles

1. **One next step.** Each screen has one main action.
2. **Show the reason.** A score or an edit always says what caused it.
3. **Truth before polish.** A plainer true line beats a stronger invented one.
4. **Phone first, both languages.** A screen is done when it works on a phone, in English and in Hebrew.
5. **Never a dead end.** Errors say what happened and what to do next, and keep what the person typed.

## Accessibility & Inclusion

WCAG 2.2 AA. Touch targets of at least 44 px. Visible keyboard focus. Status never shown by color alone. Every new string exists in `src/messages/en.json` and `he.json`.

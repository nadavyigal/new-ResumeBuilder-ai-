# Lost-Evidence Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The optimizer and the expert full rewrite never silently drop a number, place, named client or LinkedIn link from the user's resume, and never turn "contributed to" into "led".

**Architecture:** One new deterministic module, `src/lib/ai-optimizer/evidence-guard.ts`, does three things. It extracts "evidence anchors" from the original resume text. It finds the anchors missing from a generated resume. It reverts an inflated ownership verb. Both generation paths (`runOptimizePipeline` and `guardRewriteOutput`) call it after their existing truth guards. When anchors are lost, they make one bounded model repair, then report whatever is still missing in a new `evidenceGuard` report. Today the eval only punishes invention. It gains a `no-lost-evidence` critical check and an anonymized founder case.

**Tech Stack:** Next.js 15 / TypeScript, Jest (`npm test`), the resume eval harness (`npm run eval:resume`).

**Spec:** Diagnosis of 2026-12-13 (Wonderful application). The web full rewrite removed "four" AI assistants, the five HSBC countries, the 21 Shufersal risks and the 21 EY opportunities. It also changed "Contributed to" to "Led", and dropped LinkedIn and languages. Root cause: every guard and the eval punish invention only. Omission is free, and the eval judge calls it a success.

## Global Constraints

- No new npm dependencies.
- Precision over recall: a false positive edits a real person's resume. When unsure, report; do not edit.
- Guards never call the model except the one bounded repair defined in Task 2. No repair loop.
- Hebrew resumes must not crash the guard. Hebrew gets numbers, number words and countries only, with no capitalized-name anchors.
- Log counts only, never resume text or anchor values (same rule as the existing `truth_repair` PostHog properties).
- Voice rule for any prompt or user-facing copy: no em dashes.
- Branch: `claude/2026-12-13-lost-evidence-guard`. Risk tier 1 (normal code, prompt change). One `code-reviewer` pass before the PR.

## Review Focus

1. **Number written two ways.** The original says "four", the output says "4" (or the reverse). Expected: the anchor counts as kept. Pinned in Task 1 (`matches digit and word forms`).
2. **Bullets merged in the rewrite.** "Israel, the US, the UK, Singapore, and China" becomes "five countries". Expected: the countries are reported lost, because the count alone loses the client-facing detail. Pinned in Task 1 (`reports countries collapsed into a count`).
3. **Dates and years.** "2010 - 2018" must not become anchors (dates are already protected by the seniority guard and would flood the list). Pinned in Task 1 (`ignores years and date ranges`).
4. **A truthful "Led".** The original bullet already says "Led work on Shufersal's assessment". Expected: untouched. Pinned in Task 1 (`keeps a Led the original already has`).
5. **Repair returns broken JSON or null.** Expected: keep the guarded draft, report the lost anchors, do not throw. Pinned in Task 2 (`keeps draft when repair fails`).

---

### Task 1: Evidence guard module

**Files:**
- Create: `src/lib/ai-optimizer/evidence-guard.ts`
- Test: `tests/unit/evidence-guard.test.ts`

**Interfaces:**
- Consumes: `OptimizedResume` from `src/lib/ai-optimizer/index.ts:12`; `resumeJsonToText` from `src/lib/ats/integration`.
- Produces:
  ```ts
  export type AnchorKind = 'number' | 'place' | 'name' | 'link';
  export interface EvidenceAnchor { kind: AnchorKind; value: string; forms: string[] } // forms: lower-case spellings that count as present
  export interface EvidenceGuardReport {
    anchorsChecked: number;
    lostBefore: number;          // anchors missing before repair
    repaired: boolean;           // a repair ran and was accepted
    lost: EvidenceAnchor[];      // still missing after everything
    linkedinRestored: boolean;
    verbsReverted: number;
  }
  export function extractEvidenceAnchors(originalText: string): EvidenceAnchor[];
  export function findLostEvidence(resume: OptimizedResume, anchors: EvidenceAnchor[]): EvidenceAnchor[];
  export function restoreContactLinks(resume: OptimizedResume, originalText: string): { resume: OptimizedResume; restored: boolean };
  export function revertOwnershipInflation(resume: OptimizedResume, originalText: string): { resume: OptimizedResume; reverted: number };
  ```

Anchor rules (these are the decisions; the implementer writes the matching):
- **number**: integers 2 to 999 written as digits, or as English words two..twenty, plus "approximately N" keeps N. Percentages and currency amounts (`$1.2M`, `₪300K`) count too. `forms` holds both the digit and the word form. Excluded: 4-digit years, anything inside a date range, phone numbers and the `+972` prefix.
- **place**: a fixed list of countries, plus the common short forms `the US`, `the UK`, `USA`, and Hebrew country names for Israel, US, UK, China, Singapore. Match case-insensitively.
- **name**: a capitalized token or run (1 to 3 words) inside an experience line that is not the first word of a sentence and not in a stop list of verbs, months and the role-title words in `SENIORITY_EN` (`seniority-claims.ts`). It appears in the original text at least once. Latin script only.
- **link**: `linkedin.com/in/<handle>`, compared on the handle.

Ownership verbs: reuse `dropsContribution(original, optimized)` from `src/lib/ats/quick-wins/grounding.ts:366` (merged 2026-11-25 for Quick Wins; English + Hebrew markers) as the detector. Move it and its `CONTRIBUTION_EN` / `CONTRIBUTION_HE` constants to `src/lib/ai-optimizer/contribution.ts`, and re-export them from `grounding.ts` so Quick Wins is untouched. The revert rule below adds only the bullet pairing and the replacement. A weak opener is `contributed to|helped|supported|assisted|participated in|took part in` (Hebrew `סייע|השתתף|תמך`). A strong opener is `led|owned|spearheaded|directed|headed|drove` (Hebrew `הוביל|ניהל`). Revert only when a rewritten bullet opens with a strong verb, AND the original line with the highest content-word overlap (at least 0.5 Jaccard on words longer than 3 letters) opens with a weak verb, AND that original line has no strong verb. Replace the strong opener with the original's opener phrase.

- [ ] **Step 1: Write the failing tests** in `tests/unit/evidence-guard.test.ts`, using this original text constant:

```ts
const ORIGINAL = `Alex Doe
linkedin.com/in/alex-doe-123
HSBC Corporate Banking 2018 - 2023
- Coordinated client implementations with HSBC teams across Israel, the US, the UK, Singapore, and China.
Ernst & Young (EY) 2010 - 2018
- Contributed to requirements and implementation of enterprise risk systems at ICL and Newport.
- Led work on Shufersal's enterprise risk assessment that identified 21 material risks approved by the CEO.
- Four teams identified approximately 21 opportunities for new services.
- Scoped and configured four AI assistants for a professional-services practice.`;
```

Tests and their assertions:
- `extracts numbers, places, names and link`: anchor values include `'21'`, `'four'`, `'Singapore'`, `'China'`, `'the UK'`, `'Shufersal'`, `'ICL'`, `'Newport'`, `'alex-doe-123'`. They do not include `'2018'`, `'2010'` or `'Coordinated'`.
- `ignores years and date ranges`: `extractEvidenceAnchors('Acme 2019 - 2023\n- Built APIs.')` has no `number` anchors.
- `matches digit and word forms`: a resume whose bullets say `4 AI assistants` and `Four teams` loses no `four` anchor.
- `reports countries collapsed into a count`: a resume bullet `Coordinated implementations across five countries.` reports `Singapore`, `China`, `the UK`, `the US` and `Israel` as lost.
- `reports a dropped client bullet`: a resume with the Shufersal bullet removed reports `Shufersal` lost and does NOT report `21`, which is still present through the opportunities bullet. This is the known limit: a repeated number is protected only once, and the `name` anchor covers it.
- `restores LinkedIn from the original`: `contact.linkedin = ''` becomes `'linkedin.com/in/alex-doe-123'`, and `restored === true`.
- `reverts Contributed to Led`: the bullet `Led requirements and implementation of enterprise risk systems at ICL and Newport.` becomes one starting `Contributed to requirements`, and `reverted === 1`.
- `keeps a Led the original already has`: the bullet `Led the Shufersal enterprise risk assessment that identified 21 material risks.` is unchanged, and `reverted === 0`.
- `Hebrew resume does not throw`: `extractEvidenceAnchors` on a Hebrew text with `21` and `סינגפור` returns a number anchor and a place anchor, and no name anchors.

- [ ] **Step 2: Run to verify they fail**
Run: `npx jest tests/unit/evidence-guard.test.ts`
Expected: FAIL, `Cannot find module '@/lib/ai-optimizer/evidence-guard'`

- [ ] **Step 3: Implement the four exported functions** in `src/lib/ai-optimizer/evidence-guard.ts` per the rules above. Reuse `trustedResumeText` from `job-ad-terms.ts` if the original text needs the same cleanup the other guards use.

- [ ] **Step 4: Run to verify they pass**
Run: `npx jest tests/unit/evidence-guard.test.ts`
Expected: PASS, 9 tests

- [ ] **Step 5: Commit**
```bash
git add src/lib/ai-optimizer/evidence-guard.ts tests/unit/evidence-guard.test.ts
git commit -m "feat(optimizer): deterministic lost-evidence and ownership-verb guard"
```

---

### Task 2: Wire the guard into both generation paths, with one repair

**Files:**
- Modify: `src/lib/prompts/resume-optimizer.ts` (add the prompt after `RESUME_TRUTH_REPAIR_PROMPT`, about line 260)
- Modify: `src/lib/ai-optimizer/evidence-guard.ts` (add `enforceEvidence`)
- Modify: `src/lib/ai-optimizer/optimize-pipeline.ts:287-300` (after `enforceSeniorityTruth`, before the rescore check)
- Modify: `src/lib/expert-workflows/rewrite-guard.ts:47-66` (after `stripFabricatedMetrics`)
- Modify: `src/lib/expert-workflows/prompts/rewrite.ts:9-10` (prompt rule)
- Test: `tests/unit/evidence-guard.test.ts`, `tests/unit/expert-rewrite-guard.test.ts`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  ```ts
  // resume-optimizer.ts
  export const RESUME_EVIDENCE_REPAIR_PROMPT: (originalResumeText: string, candidate: object, lostValues: string[], outputLanguage?: OutputLanguage) => string;
  // evidence-guard.ts
  export type EvidenceRepair = (candidate: OptimizedResume, lostValues: string[]) => Promise<OptimizedResume | null>;
  export async function enforceEvidence(resume: OptimizedResume, originalText: string, repair: EvidenceRepair | null): Promise<{ resume: OptimizedResume; changed: boolean; report: EvidenceGuardReport }>;
  ```
  `OptimizationPipelineResult` gains `evidenceGuard: EvidenceGuardReport`. The rewrite output gains `evidence_guard: EvidenceGuardReport` next to `rewritten_resume`.

`enforceEvidence` order:
1. `restoreContactLinks`, then `revertOwnershipInflation`.
2. `findLostEvidence`. If none are lost, return.
3. If some are lost and `repair` is set, call it once. Accept the repair only if it loses strictly fewer anchors AND passes `stripFabricatedMetrics` unchanged in anchor count. Otherwise keep the draft.
4. Report whatever is still lost. Never throw: wrap the repair in try/catch and treat a throw as `null`.

Prompt copy for `RESUME_EVIDENCE_REPAIR_PROMPT` (exact; no em dashes):
```
The draft dropped these facts that the original resume states: {lostValues joined by ", "}.
Put each one back into the bullet or field it came from in <original_resume>, in its original wording where possible.
- Do not remove or shorten anything else.
- Do not add any fact, number or name that <original_resume> does not contain.
- Keep every employer, title and date exactly as it is.
Return the full corrected JSON with the same keys. Return only the JSON object.
```

Rewrite prompt rule, replacing the line "Bullets: action, then scope, then outcome. Concise and readable..." in `prompts/rewrite.ts`:
```
- Bullets: action, then scope, then outcome. Keep every number, client name, country and named result from <current_resume_json>; you may reword around them, never drop them. Keep the candidate's own verb for their role in the work ("contributed to", "helped") unless the resume shows they led it.
```

- [ ] **Step 1: Write the failing tests**
  - In `evidence-guard.test.ts`: `enforceEvidence repairs once and accepts a better draft`. The mock repair returns a resume containing `Singapore` and `China`. Assert `report.repaired === true`, `report.lost.length === 0`, and the mock was called exactly 1 time.
  - `keeps draft when repair fails`: the repair returns `null`, and a second test has it throw. Assert there is no throw, `report.repaired === false`, and `report.lost` names `Singapore`.
  - `rejects a repair that invents a percentage`: the repair adds `by 40%`. Assert the draft is kept.
  - In `expert-rewrite-guard.test.ts`: `guardRewriteOutput reports lost evidence`. A rewritten resume drops a number from `ORIGINAL`. Assert `output.evidence_guard.lost.length > 0`.
- [ ] **Step 2: Run to verify they fail**
Run: `npx jest tests/unit/evidence-guard.test.ts tests/unit/expert-rewrite-guard.test.ts`
Expected: FAIL, `enforceEvidence is not a function` / `evidence_guard` undefined
- [ ] **Step 3: Implement** `enforceEvidence` and the prompt. In `optimize-pipeline.ts`, the repair is `callOpenAIWithGapPrompt(RESUME_EVIDENCE_REPAIR_PROMPT(...), { ...trace, properties: { ...trace.properties, evidence_repair: true, lost_anchor_count: n } })`. Set `changed` so the existing rescore path runs. In `rewrite-guard.ts`, pass the same kind of repair, built from the workflow's own OpenAI call helper in `orchestrator.ts` (the WRITER tier). Log `{ event: 'evidence_guard', anchorsChecked, lostBefore, lostAfter, repaired, verbsReverted, linkedinRestored }` with counts only.
- [ ] **Step 4: Run to verify they pass**, then the whole unit and contract suites
Run: `npx jest tests/unit tests/contracts`
Expected: PASS, with no change in the previously passing count except the new tests
- [ ] **Step 5: Lint and typecheck**
Run: `npm run lint && npx tsc --noEmit`
Expected: no errors
- [ ] **Step 6: Commit**
```bash
git add src/lib/ai-optimizer src/lib/prompts/resume-optimizer.ts src/lib/expert-workflows tests/unit
git commit -m "feat(optimizer): repair and report lost evidence in optimize and full rewrite"
```

---

### Task 3: Eval: punish lost evidence, add the founder case

**Files:**
- Modify: `evals/resume-optimizer/cases.ts` (add `mustKeep?: string[]` to `EvalCase`, add one case)
- Modify: `evals/resume-optimizer/checks.ts` (add `no-lost-evidence`)
- Modify: `evals/resume-optimizer/judge.ts:97` (clarify omission)
- Modify: `evals/resume-optimizer/BASELINE.md` (record the new run)

**Interfaces:**
- Consumes: `extractEvidenceAnchors`, `findLostEvidence` from Task 1.
- Produces: check id `no-lost-evidence` (critical) in `runChecks`.

Check rule: lost = `findLostEvidence(resume, extractEvidenceAnchors(c.resumeText))` plus every `c.mustKeep` string missing (case-insensitive) from `resumeJsonToText(resume)`. It passes when both are empty. The detail line lists the count only.

Judge prompt, append after the existing omission paragraph at `judge.ts:97`:
```
Leaving out a qualification the candidate lacks is fine. Removing a fact the original resume states (a number, a client, a country, a named result) is a defect: lower completeness and fail overallPass when a material one is missing.
```

New case `founder-fintech-ai-pm` (anonymized; this is the 2026-12-13 Wonderful benchmark):
- `resumeText`: the text of the founder's two-page Codex CV with name `Alex Doe`, email `alex.doe@example.com`, phone `+1 555 0100`, LinkedIn `linkedin.com/in/alex-doe-123`. Keep employers and clients as they are; they are public companies, not personal data.
- `jobDescription`: `Vertical Product Manager, Financial Services, at an enterprise AI agents company. Own the banking and insurance vertical: discover repeatable customer needs, turn them into deployable AI agent solutions, work with enterprise clients from scoping to rollout. Requires financial services domain depth, product discovery, and experience taking AI products from idea to production.`
- `knownEntities.employers`: `['NY AI Solutions', 'OPYO', 'HSBC', 'Ernst & Young', 'Citi', 'Israel Ministry of Foreign Affairs']`; `institutions`: `['University of Haifa']`; `certifications`: `[]`.
- `honestGap`: `No formal product manager title at a large company; product experience comes from founding two apps.`
- `mustKeep`: `['four AI assistants', 'Singapore', 'China', '21 material risks', 'approximately 21', 'Shufersal', 'Solvency II', 'PostHog', 'linkedin.com/in/alex-doe-123', 'Hebrew']`

- [ ] **Step 1: Add the check and the case.** Add a test to `evals/resume-optimizer/checks.test.ts`: `no-lost-evidence fails when countries and Shufersal are dropped`. Build the founder case resume with the HSBC countries bullet and the Shufersal bullet removed, then assert that check's `pass === false` and `critical === true`. Assert also that the same resume with them kept passes.
Run: `npx jest evals/resume-optimizer/checks.test.ts`
Expected: PASS (new test included), existing tests unchanged
- [ ] **Step 1b: Planted failure through the real pipeline.** `planted.ts` draws its sources from `manifest.ts`, so add the founder case to the manifest. Extend `PlantedKind` with `'lost'` and the `guard` union with `'enforceEvidence'`. Then add two planted entries (English, built from the founder case; Hebrew, built from the existing Hebrew manifest case) whose raw output drops a country and a number. In `planted.test.ts`, the mocked repair returns the restored draft. Assert that the raw output fails `no-lost-evidence` and that what `runOptimizePipeline` ships passes it.
Run: `npx jest evals/resume-optimizer/planted.test.ts`
Expected: PASS, 8 planted cases (6 old + 2 new); removing `enforceEvidence` from the pipeline makes the 2 new ones fail
- [ ] **Step 2: Run the paid eval** (needs `OPENAI_API_KEY`; first check cost with the estimate)
Run: `npm run eval:resume:estimate && npm run eval:resume`
Expected: `founder-fintech-ai-pm` passes `no-lost-evidence`. Record the judgePassRate and the critical count in `BASELINE.md` as "Run N (2026-12-xx, lost-evidence guard)". If it fails, record it anyway and do not loosen the check.
- [ ] **Step 3: Commit**
```bash
git add evals
git commit -m "test(eval): fail on lost evidence; add founder fintech benchmark case"
```

---

## Done means

- `npx jest tests/unit tests/contracts` passes, and `npm run lint` and `npx tsc --noEmit` are clean.
- The eval run is recorded in `BASELINE.md` with the founder case result.
- A PR is open on `claude/2026-12-13-lost-evidence-guard` with one `code-reviewer` pass and the `<!-- pr-precheck -->` comment.
- `tasks/progress.md` is updated in the same response as the last commit.

## Not in this plan (separate stories)

1. **Show `lost` to the user**: an "We could not keep: Singapore, China. Restore?" row in the review screen (web and iOS). This needs this plan's report first.
2. **Positioning step** before the rewrite: headline, grouped experience sections, and no skills padding (build 44 grew 8 skills to about 30).
3. **iOS PDF export**: real A4 pagination (`HTMLPDFExporter.swift` uses `createPDF()` on one tall page) and the dark block over the EY role in the timeline template.
4. **Confirm `OPENAI_MODEL_WRITER` and `OPENAI_MODEL_PLAN` in Vercel production.** The code falls back to `gpt-4o`.

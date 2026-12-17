/**
 * Live code defaults after the gpt-4o shutdown migration (2027-01-14).
 * Env overrides still win; these assertions cover the unset-env path.
 */
import { afterEach, describe, expect, it } from '@jest/globals';
import { TARGET_MODELS } from '@/lib/model-tiers';
import { OPTIMIZATION_CONFIG, selectOptimizerModel } from '@/lib/prompts/resume-optimizer';
import { buildCoverLetterPrompt } from '@/lib/expert-workflows/prompts/cover-letter';
import { buildRewritePrompt } from '@/lib/expert-workflows/prompts/rewrite';
import type { ExpertWorkflowContext } from '@/lib/expert-workflows/types';
import type { OptimizedResume } from '@/lib/ai-optimizer';

const ENV_KEYS = ['OPENAI_MODEL_PLAN', 'OPENAI_MODEL_WRITER', 'OPENAI_REASONING_EFFORT_PLAN'];

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

function context(workflow_type: ExpertWorkflowContext['workflow_type']): ExpertWorkflowContext {
  const resume: OptimizedResume = {
    summary: 'Backend engineer.',
    contact: { name: 'Dana Cohen', email: '', phone: '', location: '' },
    skills: { technical: ['Go'], soft: [] },
    experience: [],
    education: [],
    matchScore: 0,
    keyImprovements: [],
    missingKeywords: [],
  };
  return {
    user_id: 'u',
    optimization_id: 'o',
    workflow_type,
    options: {},
    evidence_inputs: {},
    resume_original_text: 'Dana Cohen, backend engineer.',
    job_description_text: 'Backend engineer. Go.',
    job_title: 'Backend Engineer',
    job_company: 'Acme',
    current_resume_json: resume,
    current_ats_score_optimized: null,
    current_ats_score_original: null,
  };
}

describe('live model code defaults', () => {
  it('uses gpt-6.2-sol for core CV tailoring when OPENAI_MODEL_PLAN is unset', () => {
    delete process.env.OPENAI_MODEL_PLAN;
    delete process.env.OPENAI_REASONING_EFFORT_PLAN;
    expect(OPTIMIZATION_CONFIG.model).toBe(TARGET_MODELS.PLAN);
    expect(selectOptimizerModel()).toEqual({
      tier: 'PLAN',
      model: 'gpt-6.2-sol',
      reasoningEffort: 'low',
    });
  });

  it('keeps an OPENAI_MODEL_PLAN override', () => {
    process.env.OPENAI_MODEL_PLAN = 'gpt-6-luna';
    expect(selectOptimizerModel().model).toBe('gpt-6-luna');
  });

  it('uses gpt-6.1-terra for cover letters and full rewrites', () => {
    expect(buildCoverLetterPrompt(context('cover_letter_architect'))).toMatchObject({
      tier: 'WRITER',
      model: TARGET_MODELS.WRITER,
    });
    expect(buildRewritePrompt(context('full_resume_rewrite'))).toMatchObject({
      tier: 'WRITER',
      model: TARGET_MODELS.WRITER,
    });
    expect(TARGET_MODELS.WRITER).toBe('gpt-6.1-terra');
  });
});

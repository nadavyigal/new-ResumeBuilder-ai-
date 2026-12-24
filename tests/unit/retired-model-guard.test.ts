/**
 * A retired model id left in a Vercel env var must not break AI calls once
 * OpenAI switches it off. Dates: developers.openai.com/api/docs/deprecations,
 * read 2026-12-24.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { selectModel, TARGET_MODELS } from '@/lib/model-tiers';

const ENV_KEYS = ['OPENAI_MODEL_PLAN', 'OPENAI_MODEL_WRITER', 'OPENAI_MODEL_FAST', 'AGENT_SDK_MODEL'];
const DAY_BEFORE = new Date('2027-01-13T23:59:59Z');
const SHUTDOWN_DAY = new Date('2027-01-14T00:00:00Z');

describe('retired model ids in env vars', () => {
  let warn: jest.SpiedFunction<typeof console.warn>;

  beforeEach(() => {
    jest.useFakeTimers();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    warn.mockRestore();
    jest.useRealTimers();
  });

  it('keeps using the env value until the shutdown date, and says so in the log', () => {
    jest.setSystemTime(DAY_BEFORE);
    process.env.OPENAI_MODEL_WRITER = 'gpt-4o';
    expect(selectModel('WRITER', TARGET_MODELS.WRITER).model).toBe('gpt-4o');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('OPENAI_MODEL_WRITER'));
  });

  it.each(['gpt-4o', 'gpt-4o-2024-08-06', 'gpt-4o-2024-11-20', 'gpt-4o-mini', 'gpt-4o-mini-2024-07-18'])(
    'ignores %s from the shutdown date and uses the tier default',
    (retired) => {
      jest.setSystemTime(SHUTDOWN_DAY);
      process.env.OPENAI_MODEL_PLAN = retired;
      expect(selectModel('PLAN', TARGET_MODELS.PLAN)).toEqual({
        tier: 'PLAN',
        model: TARGET_MODELS.PLAN,
        reasoningEffort: 'low',
      });
    }
  );

  it('falls from a retired AGENT_SDK_MODEL to a valid OPENAI_MODEL_FAST', () => {
    jest.setSystemTime(SHUTDOWN_DAY);
    process.env.AGENT_SDK_MODEL = 'gpt-4o-mini';
    process.env.OPENAI_MODEL_FAST = 'gpt-5-mini';
    expect(selectModel('FAST', TARGET_MODELS.FAST, undefined, 'AGENT_SDK_MODEL').model).toBe('gpt-5-mini');
  });

  it('replaces a retired code default too', () => {
    jest.setSystemTime(SHUTDOWN_DAY);
    expect(selectModel('FAST', 'gpt-4o-mini').model).toBe(TARGET_MODELS.FAST);
  });

  it('leaves every other env value alone after the date', () => {
    jest.setSystemTime(SHUTDOWN_DAY);
    process.env.OPENAI_MODEL_FAST = 'gpt-6.1-terra';
    expect(selectModel('FAST', TARGET_MODELS.FAST).model).toBe('gpt-6.1-terra');
    expect(warn).not.toHaveBeenCalled();
  });
});

/**
 * Agent intent classifier and planner on model tiers. No network.
 */
import { describe, it, expect, beforeEach } from '@jest/globals';

const mockCreate = jest.fn() as jest.Mock<any>;
jest.mock('openai', () => ({
  __esModule: true,
  default: function MockOpenAI() {
    return { chat: { completions: { create: (...args: any[]) => mockCreate(...args) } } };
  },
}));

import { classifyIntentLLM } from '@/lib/agent/intents';

describe('agent model tiers', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    process.env.OPENAI_API_KEY = 'test';
    delete process.env.OPENAI_MODEL_FAST;
    delete process.env.OPENAI_MODEL_WRITER;
    delete process.env.AGENT_SDK_MODEL;
  });

  it('intent classifier: defaults to Luna and ignores AGENT_SDK_MODEL', async () => {
    process.env.AGENT_SDK_MODEL = 'gpt-4o';
    mockCreate.mockResolvedValue({ choices: [{ message: { content: 'export' } }] });
    expect(await classifyIntentLLM('export as PDF')).toBe('export');
    const params = mockCreate.mock.calls[0][0];
    expect(params).toMatchObject({ model: 'gpt-6-luna', reasoning_effort: 'none', max_completion_tokens: 16 });
  });

  it('intent classifier respects an explicit FAST override', async () => {
    process.env.OPENAI_MODEL_FAST = 'gpt-6.1-terra';
    mockCreate.mockResolvedValue({ choices: [{ message: { content: 'add_skills' } }] });
    expect(await classifyIntentLLM('add Kubernetes to skills')).toBe('add_skills');
    const params = mockCreate.mock.calls[0][0];
    expect(params).toMatchObject({ model: 'gpt-6.1-terra', reasoning_effort: 'none', max_completion_tokens: 16 });
    expect(params).not.toHaveProperty('temperature');
    expect(params).not.toHaveProperty('max_tokens');
  });
});

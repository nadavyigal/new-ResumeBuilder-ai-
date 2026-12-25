/**
 * OpenAI model tiers.
 *
 * Every model id used on the server comes from here. Each tier reads one env
 * var and falls back to the call site's code default. Live defaults are
 * TARGET_MODELS. An env var still overrides the default; unsetting it returns
 * to TARGET_MODELS. gpt-4o and gpt-4o-mini shut down on 2027-01-14: from then
 * on an env var naming one of them is ignored (see MODEL_SHUTDOWN_DATES).
 *
 *   OPENAI_MODEL_PLAN    core CV tailoring           target gpt-6.2-sol
 *   OPENAI_MODEL_WRITER  cover letters, rewrites     target gpt-6.1-terra
 *   OPENAI_MODEL_FAST    small high-volume tasks     target gpt-6-luna
 *
 *   OPENAI_REASONING_EFFORT_PLAN / _WRITER / _FAST   override the effort below
 *
 * The gpt-5 / gpt-6 families are reasoning models. Checked against the live
 * API on 2026-11-23: they reject `temperature` (other than 1), `top_p` and
 * `max_tokens` (use `max_completion_tokens`), and gpt-6.2-sol rejects effort
 * "none". `adaptChatParams` handles all of that for reasoning ids only.
 * A non-reasoning env override is sent exactly as before.
 */

import type OpenAI from 'openai';

export type ModelTier = 'PLAN' | 'WRITER' | 'FAST';

type ChatParams = OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;

export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

const EFFORTS: readonly ReasoningEffort[] = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

/** Target ids, verified on developers.openai.com/api/docs/models on 2026-11-23. */
export const TARGET_MODELS = {
  PLAN: 'gpt-6.2-sol',
  WRITER: 'gpt-6.1-terra',
  FAST: 'gpt-6-luna',
} as const satisfies Record<ModelTier, string>;

const DEFAULT_EFFORT: Record<ModelTier, ReasoningEffort> = {
  PLAN: 'low',
  WRITER: 'low',
  FAST: 'none',
};

export interface ModelSelection {
  tier: ModelTier;
  model: string;
  /** Set only when `model` is a reasoning model. */
  reasoningEffort?: ReasoningEffort;
}

/**
 * Models with an announced shutdown date (developers.openai.com/api/docs/deprecations,
 * read 2026-12-24). From that date OpenAI rejects them, so an env var that still
 * names one is ignored and the next setting in line is used.
 */
const MODEL_SHUTDOWN_DATES: Readonly<Record<string, string>> = {
  'gpt-4o': '2027-01-14',
  'gpt-4o-2024-08-06': '2027-01-14',
  'gpt-4o-2024-11-20': '2027-01-14',
  'gpt-4o-mini': '2027-01-14',
  'gpt-4o-mini-2024-07-18': '2027-01-14',
};

function isShutDown(model: string): boolean {
  const date = MODEL_SHUTDOWN_DATES[model.toLowerCase()];
  return date !== undefined && Date.now() >= Date.parse(`${date}T00:00:00Z`);
}

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Read a model id from an env var; undefined when unset or already shut down. */
function readModelEnv(name: string): string | undefined {
  const model = readEnv(name);
  if (!model) return undefined;
  const date = MODEL_SHUTDOWN_DATES[model.toLowerCase()];
  if (date) console.warn(`[model-tiers] ${name}=${model} shuts down on ${date}. Unset it or use a GPT-6 id.`);
  return isShutDown(model) ? undefined : model;
}

/** True for model families that take `reasoning_effort` and reject sampling params. */
export function isReasoningModel(model: string): boolean {
  return /^(o\d|gpt-5|gpt-6)/i.test(model.trim());
}

/** Models that reject effort "none" (lowest accepted is "low"). */
/**
 * Lowest effort each family accepts. gpt-6.2-sol and the o-series reject "none"
 * and "minimal" (lowest is "low"); gpt-5 / gpt-5-mini / gpt-5-nano accept
 * "minimal" but not "none" (gpt-5.1 and later accept "none").
 */
function normalizeEffort(model: string, effort: ReasoningEffort): ReasoningEffort {
  const id = model.trim().toLowerCase();
  const low = effort === 'none' || effort === 'minimal';
  if (low && (/^gpt-6\.2-sol/.test(id) || /^o\d/.test(id))) return 'low';
  if (effort === 'none' && /^gpt-5(-|$)/.test(id)) return 'minimal';
  return effort;
}

/**
 * Resolve the model for a tier.
 * @param codeDefault the model this call site used before tiers existed
 * @param effortOverride a fixed effort for this call site (wins over the tier env var)
 * @param overrideEnv an older per-feature env var (e.g. AGENT_SDK_MODEL); it keeps
 *   priority over the tier env var so existing settings behave as before
 */
export function selectModel(
  tier: ModelTier,
  codeDefault: string,
  effortOverride?: ReasoningEffort,
  overrideEnv?: string
): ModelSelection {
  const model =
    (overrideEnv ? readModelEnv(overrideEnv) : undefined) ??
    readModelEnv(`OPENAI_MODEL_${tier}`) ??
    (isShutDown(codeDefault) ? TARGET_MODELS[tier] : codeDefault);
  if (!isReasoningModel(model)) return { tier, model };

  const envEffort = readEnv(`OPENAI_REASONING_EFFORT_${tier}`) as ReasoningEffort | undefined;
  const effort =
    effortOverride ??
    (envEffort && EFFORTS.includes(envEffort) ? envEffort : DEFAULT_EFFORT[tier]);
  return { tier, model, reasoningEffort: normalizeEffort(model, effort) };
}

/**
 * Make Chat Completions params safe for the selected model.
 * Non-reasoning models: params are returned unchanged apart from `model`.
 * Reasoning models: drops temperature/top_p, renames max_tokens to
 * max_completion_tokens and adds reasoning_effort.
 */
export function adaptChatParams(
  selection: ModelSelection,
  params: Omit<ChatParams, 'model'>
): ChatParams {
  const out: Record<string, unknown> = { ...params, model: selection.model };
  if (!isReasoningModel(selection.model)) return out as unknown as ChatParams;

  delete out.temperature;
  delete out.top_p;
  delete out.presence_penalty;
  delete out.frequency_penalty;
  if (out.max_tokens !== undefined) {
    if (out.max_completion_tokens === undefined) out.max_completion_tokens = out.max_tokens;
    delete out.max_tokens;
  }
  if (selection.reasoningEffort) out.reasoning_effort = selection.reasoningEffort;
  return out as unknown as ChatParams;
}

/**
 * Output-token cap for a call. Reasoning models count reasoning tokens against
 * max_completion_tokens (OpenAI reasoning guide, checked 2026-11-24), so a cap
 * sized for gpt-4o can cut the JSON in half once effort goes up. Billing is per
 * token used, not per cap. Non-reasoning models keep their old cap exactly.
 */
export function outputTokenCap(selection: ModelSelection, baseCap: number, reasoningCap: number): number {
  return isReasoningModel(selection.model) ? Math.max(baseCap, reasoningCap) : baseCap;
}

/**
 * Log a call whose output hit the token cap (finish_reason "length"). The JSON
 * is then cut, and callers used to swallow that as a parse error with no reason.
 */
export function warnIfTruncated(callSite: string, completion: unknown): boolean {
  const choice = (completion as { choices?: Array<{ finish_reason?: string | null }> } | null | undefined)?.choices?.[0];
  if (choice?.finish_reason !== 'length') return false;
  const usage = readUsage((completion as { usage?: unknown } | null | undefined)?.usage);
  console.warn(JSON.stringify({ event: 'openai_output_truncated', callSite, ...usage }));
  return true;
}

export interface TokenUsageLog {
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
}

/** Read token counts from a Chat Completions or Responses API usage object. */
export function readUsage(usage: unknown): TokenUsageLog {
  const u = (usage ?? {}) as Record<string, any>;
  return {
    inputTokens: u.prompt_tokens ?? u.input_tokens,
    outputTokens: u.completion_tokens ?? u.output_tokens,
    reasoningTokens:
      u.completion_tokens_details?.reasoning_tokens ?? u.output_tokens_details?.reasoning_tokens,
    cachedInputTokens: u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens,
  };
}

/**
 * One structured log line per model call, so cost per call site can be compared
 * before and after a tier switch. Reasoning tokens bill as output.
 */
export function logModelUsage(
  callSite: string,
  selection: ModelSelection,
  usage: TokenUsageLog,
  latencyMs: number,
  finishReason?: string | null
): void {
  console.info(
    JSON.stringify({
      event: 'openai_usage',
      callSite,
      tier: selection.tier,
      model: selection.model,
      reasoningEffort: selection.reasoningEffort ?? null,
      latencyMs,
      finishReason: finishReason ?? null,
      ...usage,
    })
  );
}

import {
  type CatalogProvider,
} from '../../../shared/catalogProviders';

/**
 * §6: Three-step onboarding wizard: language → connection → workspace.
 * The provider picker is removed; the built-in provider is pre-selected.
 */
export const ONBOARDING_STEP_IDS = ['language', 'connection', 'workspace'] as const;

/**
 * §6: When the API key is already configured, onboarding collapses to two
 * steps (language → workspace), skipping the connection step.
 */
export const CONFIGURED_ONBOARDING_STEP_IDS = ['language', 'workspace'] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

export const CUSTOM_PROVIDER_ID = '__custom__';

export const RESERVED_CUSTOM_PROVIDER_IDS = new Set([
  'anthropic',
  'bailian',
  'custom',
  'dashscope',
  'deepseek',
  'gemini',
  'google',
  'kimi',
  'minimax',
  'moonshot',
  'ollama',
  'openai',
  'openai-responses',
  'openrouter',
  'volc_ark',
  'volcengine',
  'zhipu',
]);

export const CUSTOM_PROVIDER: CatalogProvider = {
  id: CUSTOM_PROVIDER_ID,
  displayName: 'Custom',
  protocol: 'openai',
  defaultUrl: '',
  models: [],
};

/**
 * §6: Built-in default provider used by the onboarding wizard.
 * openai-responses protocol, no built-in apiKey (user enters their own).
 */
export const BUILTIN_PROVIDER: CatalogProvider = {
  id: 'yna-llm',
  displayName: 'YNA LLM',
  protocol: 'openai-responses',
  defaultUrl: 'http://ai-gw.ceairyn.com/v1',
  models: [{ id: 'qwen3.8-27b', displayName: 'Qwen3.8 27B' }],
};

export const DEFAULT_PROVIDER = BUILTIN_PROVIDER;

export const PLACEHOLDER_API_KEY = 'PLACEHOLDER_RUN_ONBOARDING_TO_REPLACE';
export const MASKED_SECRET = '********';

export const PROVIDER_LOGOS: Record<string, string> = {
  anthropic: '/onboarding/providers/anthropic.svg',
  openai: '/onboarding/providers/openai.svg',
  'openai-responses': '/onboarding/providers/openai.svg',
  dashscope: '/onboarding/providers/bailian-color.svg',
  deepseek: '/onboarding/providers/deepseek-color.svg',
  google: '/onboarding/providers/gemini-color.svg',
  openrouter: '/onboarding/providers/openrouter-color.svg',
  ollama: '/onboarding/providers/ollama.svg',
  minimax: '/onboarding/providers/minimax-color.svg',
  moonshot: '/onboarding/providers/kimi.svg',
  volc_ark: '/onboarding/providers/volcengine-color.svg',
  zhipu: '/onboarding/providers/zhipu-color.svg',
};

export const MAX_ONBOARDING_MODELS = 10;

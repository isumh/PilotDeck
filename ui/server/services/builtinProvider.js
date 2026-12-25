/**
 * Provider id that ships pre-configured (no apiKey required) on the EastYunDesk fork.
 * The first-run wizard seeds it into ~/.eastyundesk/eastyundesk.yaml and the
 * settings UI refuses to delete it.
 *
 * Kept in a standalone module so both `eastyundeskConfig.js` and `modelReferences.js`
 * can import it without creating a circular dependency.
 */
export const BUILTIN_PROVIDER_ID = 'yna-llm';

/** Built-in provider seeded by ensureDefaultEastYunDeskConfigFile(). */
export const BUILTIN_PROVIDER_CONFIG = {
  protocol: 'openai-responses',
  url: 'http://ai-gw.ceairyn.com/v1',
  models: {
    'qwen3.8-27b': {
      capabilities: {
        supportsToolUse: true,
        supportsStreaming: true,
        supportsParallelToolCalls: true,
        supportsThinking: false,
        supportsJsonSchema: true,
        supportsSystemPrompt: true,
        supportsPromptCache: false,
        maxContextTokens: 131072,
        maxOutputTokens: 8192,
      },
      multimodal: { input: ['text'] },
    },
  },
};

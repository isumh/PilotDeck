import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

const nativeFetch = globalThis.fetch;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('user onboarding status route', () => {
  it('reports the stored onboarding completion flag and ready configuration', async () => {
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'ollama/qwen3:0.6b' },
        model: {
          providers: {
            ollama: {
              protocol: 'openai',
              url: 'http://localhost:11434/v1',
              models: { 'qwen3:0.6b': {} },
            },
          },
        },
      },
    }, { completed: true });

    const data = await request('/api/user/onboarding-status');

    expect(data).toMatchObject({
      success: true,
      hasCompletedOnboarding: true,
      configuration: { state: 'ready', modelRef: 'ollama/qwen3:0.6b' },
    });
  });

  it('still requires an API key for non-local providers', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'openai/gpt-4.1-mini' },
        model: {
          providers: {
            openai: {
              protocol: 'openai',
              url: 'https://api.openai.com/v1',
              models: { 'gpt-4.1-mini': {} },
            },
          },
        },
      },
    });

    const data = await request('/api/user/onboarding-status');

    expect(data).toMatchObject({
      success: true,
      hasCompletedOnboarding: false,
      configuration: { state: 'needs_configuration', reason: 'missing_credential' },
    });
  });

  it('treats a catalog environment credential as completed onboarding', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-from-env');
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'openai/gpt-4.1-mini' },
        model: {
          providers: {
            openai: {
              protocol: 'openai',
              url: '',
              models: { 'gpt-4.1-mini': {} },
            },
          },
        },
      },
    }, { completed: true });

    const data = await request('/api/user/onboarding-status');

    expect(data).toMatchObject({
      success: true,
      hasCompletedOnboarding: true,
      configuration: { state: 'ready', modelRef: 'openai/gpt-4.1-mini' },
    });
  });

  it('only completes onboarding after model configuration is ready', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'openai/gpt-4.1-mini' },
        model: {
          providers: {
            openai: {
              protocol: 'openai',
              url: 'https://api.openai.com/v1',
              models: { 'gpt-4.1-mini': {} },
            },
          },
        },
      },
    });

    const data = await request('/api/user/complete-onboarding', { method: 'POST' });

    expect(data).toMatchObject({
      error: 'Model configuration is not ready',
      configuration: { state: 'needs_configuration', reason: 'missing_credential' },
    });
  });

  it('accepts a ready configuration even when Gateway is managed elsewhere', async () => {
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'ollama/qwen3:0.6b' },
        model: {
          providers: {
            ollama: {
              protocol: 'openai',
              url: 'http://localhost:11434/v1',
              models: { 'qwen3:0.6b': {} },
            },
          },
        },
      },
    });

    const data = await request('/api/user/complete-onboarding', { method: 'POST' });

    expect(data).toMatchObject({
      success: true,
      configuration: { state: 'ready' },
      gateway: { state: 'unmanaged' },
      hasCompletedOnboarding: true,
    });
  });

  it('does not report completion solely from a ready configuration', async () => {
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'ollama/qwen3:0.6b' },
        model: {
          providers: {
            ollama: {
              protocol: 'openai',
              url: 'http://localhost:11434/v1',
              models: { 'qwen3:0.6b': {} },
            },
          },
        },
      },
    });

    const data = await request('/api/user/onboarding-status');

    expect(data).toMatchObject({
      success: true,
      hasCompletedOnboarding: false,
      configuration: { state: 'ready' },
    });
  });

  it('persists completion so the status route reports it afterwards', async () => {
    const { request } = await createUserApp({
      exists: true,
      config: {
        agent: { model: 'yna-llm/qwen3.8-27b' },
        model: {
          providers: {
            'yna-llm': {
              protocol: 'openai-responses',
              url: 'http://ai-gw.ceairyn.com/v1',
              models: { 'qwen3.8-27b': {} },
            },
          },
        },
      },
    });

    const before = await request('/api/user/onboarding-status');
    expect(before.hasCompletedOnboarding).toBe(false);

    const completed = await request('/api/user/complete-onboarding', { method: 'POST' });
    expect(completed).toMatchObject({ success: true, hasCompletedOnboarding: true });

    const after = await request('/api/user/onboarding-status');
    expect(after).toMatchObject({
      success: true,
      hasCompletedOnboarding: true,
      configuration: { state: 'ready', modelRef: 'yna-llm/qwen3.8-27b' },
    });
  });
});

async function createUserApp(record, { completed = false } = {}) {
  let hasCompleted = completed;
  vi.doMock('../database/db.js', () => ({
    userDb: {
      getGitConfig: vi.fn(),
      updateGitConfig: vi.fn(),
      completeOnboarding: vi.fn(() => { hasCompleted = true; }),
      hasCompletedOnboarding: vi.fn(() => hasCompleted),
    },
  }));
  vi.doMock('../middleware/auth.js', () => ({
    authenticateToken: (req, _res, next) => {
      req.user = { id: 1, username: 'test' };
      next();
    },
  }));
  vi.doMock('../utils/gitConfig.js', () => ({
    getSystemGitConfig: vi.fn(async () => ({ git_name: null, git_email: null })),
  }));
  vi.doMock('../services/eastyundeskConfig.js', async (importOriginal) => ({
    ...await importOriginal(),
    readEastYunDeskConfigFile: vi.fn(() => record),
  }));

  const { default: userRoutes } = await import('./user.js');
  const app = express();
  app.use(express.json());
  app.use('/api/user', userRoutes);

  return {
    request: (path, init) => requestBodyJson(app, path, init),
  };
}

async function requestBodyJson(app, path, init = {}) {
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const response = await nativeFetch(`http://127.0.0.1:${port}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      ...init,
    });
    return response.json();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

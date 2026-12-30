// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestI18n } from '../../../i18n/testInstance';
import enOnboarding from '../../../i18n/locales/en/onboarding.json';
import Onboarding from './Onboarding';
import { I18nextProvider } from 'react-i18next';

const mocks = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  fetchProviderModels: vi.fn(),
  fetchRemoteDefaultModels: vi.fn(),
}));

vi.mock('../../../utils/api', () => ({ authenticatedFetch: mocks.authenticatedFetch }));
vi.mock('../../../shared/modelListApi', () => ({
  fetchProviderModels: mocks.fetchProviderModels,
  fetchRemoteDefaultModels: mocks.fetchRemoteDefaultModels,
}));
vi.mock('../../../i18n/changeInterfaceLanguage', () => ({ changeInterfaceLanguage: vi.fn() }));

const configProviderResponse = (overrides: Record<string, unknown> = {}) => ({
  ok: true,
  json: async () => ({ exists: false, provider: null, environmentCredentialProviderIds: [], ...overrides }),
});

async function renderOnboarding(onComplete = vi.fn()) {
  const i18n = await createTestI18n();
  i18n.addResourceBundle('en', 'onboarding', enOnboarding);
  const result = render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Onboarding onComplete={onComplete} />
      </MemoryRouter>
    </I18nextProvider>,
  );
  return { ...result, onComplete, i18n };
}

async function goToConnection() {
  fireEvent.click(await screen.findByRole('button', { name: 'Start setup' }));
  return screen.findByRole('heading', { name: 'Add connection details' });
}

describe('three-step onboarding wizard', () => {
  beforeEach(() => {
    mocks.authenticatedFetch.mockImplementation(async (url: string) => {
      if (url === '/api/config/provider') return configProviderResponse();
      return { ok: true, json: async () => ({}) };
    });
    mocks.fetchProviderModels.mockResolvedValue([{ id: 'qwen3.8-27b', displayName: 'Qwen3.8 27B' }]);
    mocks.fetchRemoteDefaultModels.mockResolvedValue([]);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows language, connection and workspace steps without the provider step', async () => {
    await renderOnboarding();
    expect(screen.getByRole('heading', { name: 'Connect your model and start collaborating' })).toBeTruthy();
    const steps = [...document.querySelectorAll('.progress-rail li span:last-child')].map((item) => item.textContent);
    expect(steps).toEqual(['Language', 'Model access', 'Workspace']);
  });

  it('fetches the built-in provider models live and renders them as chips named by model ID', async () => {
    await renderOnboarding();
    await goToConnection();

    await waitFor(() => expect(mocks.fetchProviderModels).toHaveBeenCalledWith({
      protocol: 'openai-responses',
      baseUrl: 'http://ai-gw.ceairyn.com/v1',
      apiKey: '',
      providerId: 'yna-llm',
    }));
    expect(await screen.findByRole('button', { name: 'qwen3.8-27b' })).toBeTruthy();
    expect(screen.getByText('YNA LLM')).toBeTruthy();
    expect(mocks.fetchRemoteDefaultModels).not.toHaveBeenCalled();
  });

  it('shows a visible error with retry when the built-in provider returns no models', async () => {
    mocks.fetchProviderModels.mockResolvedValueOnce([]);
    await renderOnboarding();
    await goToConnection();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No models were returned by the provider');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(mocks.fetchProviderModels).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: 'qwen3.8-27b' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('shows a visible error with retry when fetching built-in models fails', async () => {
    mocks.fetchProviderModels.mockRejectedValueOnce(new Error('gateway unavailable'));
    await renderOnboarding();
    await goToConnection();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('gateway unavailable');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('requires a passed connection test before continuing to the workspace step', async () => {
    mocks.authenticatedFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/config/provider') return configProviderResponse();
      if (url === '/api/config/test-connections' && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            testId: 'test-1',
            status: 'passed',
            models: [{ modelId: 'qwen3.8-27b', imageInput: 'unsupported' }],
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    await renderOnboarding();
    await goToConnection();

    fireEvent.click(await screen.findByRole('button', { name: 'qwen3.8-27b' }));
    const continueButton = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(continueButton.disabled).toBe(true);
    expect(screen.getByText('Not tested')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Test connection qwen3.8-27b' }));
    await waitFor(() => expect(screen.getByText('Passed').className).toContain('success'));
    await waitFor(() => expect(continueButton.disabled).toBe(false));
  });

  it('keeps the next button disabled after a failed connection test', async () => {
    mocks.authenticatedFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/config/provider') return configProviderResponse();
      if (url === '/api/config/test-connections' && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ status: 'failed', error: { message: 'invalid key' } }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    await renderOnboarding();
    await goToConnection();

    fireEvent.click(await screen.findByRole('button', { name: 'qwen3.8-27b' }));
    fireEvent.click(screen.getByRole('button', { name: 'Test connection qwen3.8-27b' }));
    await waitFor(() => expect(screen.getByText('Failed').className).toContain('error'));
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('collapses to two steps when an API key is already configured', async () => {
    mocks.authenticatedFetch.mockImplementation(async (url: string) => {
      if (url === '/api/config/provider') {
        return configProviderResponse({
          exists: true,
          provider: {
            apiKey: 'existing-key',
            baseUrl: 'https://api.deepseek.com/v1',
            model: 'deepseek-chat',
          },
        });
      }
      return { ok: true, json: async () => ({}) };
    });
    mocks.fetchProviderModels.mockResolvedValue([{ id: 'deepseek-chat', displayName: 'DeepSeek Chat' }]);
    await renderOnboarding();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect([...document.querySelectorAll('.progress-rail li span:last-child')].map((item) => item.textContent)).toEqual(['Language', 'Workspace']);
    fireEvent.click(await screen.findByRole('button', { name: 'Start setup' }));
    expect(screen.getByRole('heading', { name: 'Create your workspace' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Add connection details' })).toBeNull();
  });

  it('does not collapse steps or unmount the connection form when a key is typed', async () => {
    await renderOnboarding();
    await goToConnection();

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.change(screen.getByLabelText(/API key/), { target: { value: 'typed-key' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Add connection details' })).toBeTruthy();
    expect((screen.getByLabelText(/API key/) as HTMLInputElement).value).toBe('typed-key');
  });
});

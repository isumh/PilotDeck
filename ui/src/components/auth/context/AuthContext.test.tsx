// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const mocks = vi.hoisted(() => ({
  onboardingStatus: vi.fn(),
  runtimeStatus: vi.fn(),
}));

vi.mock('../../../constants/config', () => ({
  IS_PLATFORM: true,
  DISABLE_LOCAL_AUTH: false,
}));

vi.mock('../../../utils/api', () => ({
  api: {
    auth: {},
    user: {
      onboardingStatus: mocks.onboardingStatus,
      runtimeStatus: mocks.runtimeStatus,
      retryGateway: vi.fn(),
    },
  },
}));

function StateProbe() {
  const { modelConfiguration } = useAuth();
  return <div>{modelConfiguration.state}</div>;
}

describe('AuthContext model configuration state', () => {
  beforeEach(() => {
    mocks.onboardingStatus.mockReset();
    mocks.runtimeStatus.mockReset();
  });

  afterEach(() => {
    cleanup();
    delete window.eastyundeskDesktop;
  });

  it('reveals desktop readiness from IPC without waiting for the next 500 ms HTTP poll', async () => {
    let notify: (status: { phase: string; message: string }) => void = () => {};
    Object.defineProperty(window, 'eastyundeskDesktop', { configurable: true, value: {
      getRuntimeStatus: () => ({ phase: 'gateway', message: 'Starting' }),
      onRuntimeStatus: (callback: typeof notify) => { notify = callback; return vi.fn(); },
    } });
    mocks.onboardingStatus.mockResolvedValueOnce({ ok: true, json: async () => ({
      configuration: { state: 'ready', modelRef: 'test/model' }, gateway: { state: 'starting' },
    }) });
    function GatewayProbe() { return <div>{useAuth().gatewayRuntime.state}</div>; }
    render(<AuthProvider><GatewayProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText('starting')).toBeTruthy());
    act(() => notify({ phase: 'ready', message: 'Ready' }));
    expect(screen.getByText('ready')).toBeTruthy();
    expect(mocks.runtimeStatus).not.toHaveBeenCalled();
  });

  it('does not fail open when the configuration status request fails', async () => {
    mocks.onboardingStatus.mockRejectedValueOnce(new Error('server unavailable'));

    render(<AuthProvider><StateProbe /></AuthProvider>);

    await waitFor(() => {
      expect(screen.getByText('status_error')).toBeTruthy();
    });
  });

  it('preserves the explicit configuration state returned by the server', async () => {
    mocks.onboardingStatus.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        configuration: {
          state: 'needs_configuration',
          reason: 'missing_config',
          configPath: '/tmp/eastyundesk.yaml',
          revision: 'revision',
        },
      }),
    });

    render(<AuthProvider><StateProbe /></AuthProvider>);

    await waitFor(() => {
      expect(screen.getByText('needs_configuration')).toBeTruthy();
    });
  });

  it('keeps polling while Gateway remains in its starting state', async () => {
    mocks.onboardingStatus.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        configuration: {
          state: 'ready',
          modelRef: 'openai/gpt-5',
          configPath: '/tmp/eastyundesk.yaml',
          revision: 'revision',
        },
        gateway: { state: 'starting' },
      }),
    });
    mocks.runtimeStatus
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          configuration: {
            state: 'ready',
            modelRef: 'openai/gpt-5',
            configPath: '/tmp/eastyundesk.yaml',
            revision: 'revision',
          },
          gateway: { state: 'starting' },
        }),
      })
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          configuration: {
            state: 'ready',
            modelRef: 'openai/gpt-5',
            configPath: '/tmp/eastyundesk.yaml',
            revision: 'revision',
          },
          gateway: { state: 'ready' },
        }),
      });

    render(<AuthProvider><StateProbe /></AuthProvider>);

    await waitFor(() => {
      expect(mocks.runtimeStatus).toHaveBeenCalledTimes(2);
    }, { timeout: 2_000 });
  });

  it('treats a ready configuration without hasCompletedOnboarding as completed (rolling upgrade compatibility)', async () => {
    // Older UI servers return { configuration: { state: 'ready' } } without
    // the hasCompletedOnboarding flag. A ready model means onboarding is done,
    // so ProtectedRoute must not bounce back to the onboarding wizard.
    mocks.onboardingStatus.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        configuration: { state: 'ready', modelRef: 'yna-llm/qwen3.8-27b', configPath: null, revision: '' },
        gateway: { state: 'ready' },
      }),
    });

    function OnboardingProbe() {
      const { hasCompletedOnboarding, modelConfiguration } = useAuth();
      return <div>{hasCompletedOnboarding ? 'completed' : 'pending'}:{modelConfiguration.state}</div>;
    }

    render(<AuthProvider><OnboardingProbe /></AuthProvider>);

    await waitFor(() => {
      expect(screen.getByText('completed:ready')).toBeTruthy();
    });
  });
});

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import RouterSection from './agentRoute/components/RouterSection';
import ToolsSection from './agentSearch/components/ToolsSection';
import AgentMemorySections from './agentMemory';
import type { EastYunDeskConfig } from './modelPool/types';

const mocks = vi.hoisted(() => ({ raw: '', commitRaw: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../hooks/useEastYunDeskConfig', () => ({
  useEastYunDeskConfig: () => ({ raw: mocks.raw, commitRaw: mocks.commitRaw, loading: false, error: null }),
}));
vi.mock('./agentMemory/MemoryDataSection', () => ({ default: () => null }));
afterEach(() => { cleanup(); mocks.commitRaw.mockClear(); });

const base: EastYunDeskConfig = {
  agent: { model: 'test/model' },
  model: { providers: { test: { protocol: 'openai', url: 'https://example.test/v1', apiKey: 'test', models: { model: {} } } } },
};

describe('optional feature switches', () => {
  it.each([
    { name: 'unconfigured', enabled: false, sections: {} },
    { name: 'explicitly disabled', enabled: false, sections: { router: { enabled: false }, memory: { enabled: false }, tools: { webSearch: { enabled: false } } } },
    { name: 'explicitly enabled', enabled: true, sections: { router: { enabled: true }, memory: { enabled: true }, tools: { webSearch: { enabled: true } } } },
    { name: 'legacy configured', enabled: true, sections: { router: {}, memory: {}, tools: { webSearch: {} } } },
  ])('shows consistent defaults for $name features', ({ enabled, sections }) => {
    const config = { ...base, ...sections } as EastYunDeskConfig;
    mocks.raw = JSON.stringify(config);
    render(<>
      <RouterSection config={config} onChange={vi.fn()} />
      <ToolsSection config={config} onChange={vi.fn()} />
      <AgentMemorySections title="Memory" projects={[]} />
    </>);
    for (const name of [
      'eastYunDeskConfig.panels.router.ui.smartRouting',
      'eastYunDeskConfig.panels.tools.enabled.label',
      'eastYunDeskConfig.panels.memory.enabled.label',
    ]) {
      expect(screen.getByRole('switch', { name }).getAttribute('aria-checked')).toBe(String(enabled));
    }
  });

  it('requires a user toggle to opt an unconfigured search into the saved configuration', () => {
    const onChange = vi.fn();
    render(<ToolsSection config={base} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'eastYunDeskConfig.panels.tools.enabled.label' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tools: { webSearch: { enabled: true } } }));
  });
});

it.each([30, 90])('preserves an existing %i minute dream interval when opening and saving its editor', minutes => {
  mocks.raw = JSON.stringify({ ...base, memory: { enabled: true, autoDreamIntervalMinutes: minutes } });
  render(<AgentMemorySections title="Memory" projects={[]} />);
  const name = 'eastYunDeskConfig.panels.memory.autoDreamInterval.label';
  const interval = screen.getByRole<HTMLInputElement>('spinbutton', { name });
  const row = within(interval.closest<HTMLElement>('.general-setting-row')!);
  fireEvent.click(row.getByRole('button', { name: 'settingsPage.actions.edit' }));
  expect(interval.valueAsNumber).toBe(minutes);
  expect(row.getByRole<HTMLSelectElement>('combobox', { name }).value).toBe('minutes');
  fireEvent.click(row.getByRole('button', { name: 'settingsPage.actions.save' }));
  expect(mocks.commitRaw).toHaveBeenCalledOnce();
  expect(parse(mocks.commitRaw.mock.calls[0][0]).memory.autoDreamIntervalMinutes).toBe(minutes);
});

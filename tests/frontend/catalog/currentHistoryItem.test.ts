import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const catalog = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/modules/catalog/data/useCatalog', () => ({
  catalogQueryOptions: (type: string) => ({
    queryKey: ['catalog', type],
    queryFn: () => catalog.load(type),
    staleTime: 1000 * 60 * 60,
  }),
}));

import { findCurrentHistoryItem } from '@/modules/catalog/data/currentHistoryItem';
import type { EnabledSourcesSnapshot } from '@/modules/sources/public/hooks/useEnabledSources';

const sources = {
  availableXtreamSources: [{ id: 'xtream-a' }],
  availableM3uSources: [{ id: 'm3u-b' }],
} as unknown as EnabledSourcesSnapshot;

const entry = {
  id: 'xtream-a:vod:100',
  sourceItemId: '100',
  sourceId: 'xtream-a',
  title: 'Inception',
  posterUrl: '',
  type: 'vod' as const,
};
const item = (providerId: string, title = 'EN - Inception') => ({
  ...entry,
  id: `xtream-a:vod:${providerId}`,
  sourceItemId: providerId,
  title,
});

let client: QueryClient;
beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

describe('findCurrentHistoryItem', () => {
  it('uses the loaded catalogue without asking the provider again', async () => {
    client.setQueryData(['catalog', 'vod'], [item('100')]);
    await expect(findCurrentHistoryItem(client, sources, entry)).resolves.toMatchObject({
      id: 'xtream-a:vod:100',
    });
    expect(catalog.load).not.toHaveBeenCalled();
  });

  it('finds a renumbered title in the loaded catalogue', async () => {
    client.setQueryData(['catalog', 'vod'], [item('555')]);
    await expect(findCurrentHistoryItem(client, sources, entry)).resolves.toMatchObject({
      id: 'xtream-a:vod:555',
    });
    expect(catalog.load).not.toHaveBeenCalled();
  });

  it('reloads an older catalogue once before giving a missing title up', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    client.setQueryData(['catalog', 'vod'], [item('1', 'Other')]);
    vi.setSystemTime(new Date('2026-12-10T10:05:00Z'));
    catalog.load.mockResolvedValue([item('777')]);

    await expect(findCurrentHistoryItem(client, sources, entry)).resolves.toMatchObject({
      id: 'xtream-a:vod:777',
    });
    expect(catalog.load).toHaveBeenCalledTimes(1);
  });

  it('does not reload a catalogue that was just loaded', async () => {
    catalog.load.mockResolvedValue([item('1', 'Other')]);
    await expect(findCurrentHistoryItem(client, sources, entry)).resolves.toBeNull();
    expect(catalog.load).toHaveBeenCalledTimes(1);
  });

  it('gives up quietly when the catalogue cannot load', async () => {
    catalog.load.mockRejectedValue(new Error('Provider request timed out'));
    await expect(findCurrentHistoryItem(client, sources, entry)).resolves.toBeNull();
  });

  it('skips live entries and sources that are not loaded', async () => {
    await expect(
      findCurrentHistoryItem(client, sources, { ...entry, type: 'live' }),
    ).resolves.toBeNull();
    await expect(
      findCurrentHistoryItem(client, sources, { ...entry, sourceId: 'xtream-off' }),
    ).resolves.toBeNull();
    expect(catalog.load).not.toHaveBeenCalled();
  });

  it('checks series and M3U entries against their own catalogue', async () => {
    const series = { ...entry, id: 'm3u-b:series:x', sourceId: 'm3u-b', type: 'series' as const };
    client.setQueryData(
      ['catalog', 'series'],
      [{ ...series, id: 'm3u-b:series:y', sourceItemId: 'y' }],
    );
    await expect(findCurrentHistoryItem(client, sources, series)).resolves.toMatchObject({
      id: 'm3u-b:series:y',
    });
  });
});

import { describe, expect, it } from 'vitest';
import { findCurrentCatalogItem, findRememberedEpisode } from '@/modules/catalog/lib/historyRelink';
import type { MediaItem } from '@/modules/catalog/model/media';

const SOURCE = 'xtream-a';

function vod(providerId: string, title: string, extra: Partial<MediaItem> = {}): MediaItem {
  return {
    id: `${SOURCE}:vod:${providerId}`,
    sourceItemId: providerId,
    sourceId: SOURCE,
    title,
    posterUrl: '',
    type: 'vod',
    ...extra,
  };
}

const entry = {
  id: `${SOURCE}:vod:100`,
  sourceItemId: '100',
  sourceId: SOURCE,
  title: 'Inception',
  type: 'vod' as const,
};

describe('findCurrentCatalogItem', () => {
  it('keeps the remembered id while the source still lists it', () => {
    const listed = vod('100', 'EN - Inception (2010)');
    expect(findCurrentCatalogItem(entry, [vod('555', 'EN - Inception (2010)'), listed])).toBe(
      listed,
    );
  });

  it('finds a renumbered title by its name within the same source and type', () => {
    const moved = vod('555', 'EN - Inception (2010) [4K]');
    const catalog = [
      vod('556', 'EN - Interstellar (2014)'),
      { ...moved, id: 'xtream-b:vod:555', sourceId: 'xtream-b' },
      { ...moved, id: `${SOURCE}:series:555`, type: 'series' as const },
      moved,
    ];
    expect(findCurrentCatalogItem(entry, catalog)).toBe(moved);
  });

  it('tells namesakes apart by the country and tags the entry remembers', () => {
    const german = vod('601', 'DE - Inception', { country: 'DE' });
    const english = vod('602', 'EN - Inception', { country: 'EN', tags: ['4K'] });
    expect(findCurrentCatalogItem({ ...entry, country: 'de' }, [english, german])).toBe(german);
    expect(findCurrentCatalogItem({ ...entry, tags: ['4k'] }, [german, english])).toBe(english);
    // Nothing to go by: the first one stands.
    expect(findCurrentCatalogItem(entry, [german, english])).toBe(german);
  });

  it('gives up when the source no longer has the title or the title is empty', () => {
    expect(findCurrentCatalogItem(entry, [vod('1', 'Something Else')])).toBeNull();
    expect(findCurrentCatalogItem(entry, [])).toBeNull();
    expect(findCurrentCatalogItem({ ...entry, title: '  ' }, [vod('2', '')])).toBeNull();
  });
});

describe('findRememberedEpisode', () => {
  const episodes = {
    '1': [
      { id: 'a1', episode_num: 1 },
      { id: 'a2', episode_num: '02' },
    ],
    '2': [{ id: 'b1', episode_num: 1 }],
  };

  it('finds the episode by its id in any season', () => {
    expect(
      findRememberedEpisode({ episodeId: 'b1', seasonNum: 1, episodeNum: 1 }, episodes),
    ).toEqual({ season: '2', episode: episodes['2'][0] });
  });

  it('falls back to season and episode number after a renumbering', () => {
    expect(
      findRememberedEpisode({ episodeId: 'gone', seasonNum: '01', episodeNum: 2 }, episodes),
    ).toEqual({ season: '1', episode: episodes['1'][1] });
  });

  it('returns null without an entry, episodes, or a match', () => {
    expect(findRememberedEpisode(null, episodes)).toBeNull();
    expect(findRememberedEpisode({ episodeId: 'a1' }, null)).toBeNull();
    expect(findRememberedEpisode({ episodeId: 'gone' }, episodes)).toBeNull();
    expect(findRememberedEpisode({ seasonNum: 3, episodeNum: 1 }, episodes)).toBeNull();
    expect(findRememberedEpisode({ seasonNum: 1, episodeNum: 9 }, episodes)).toBeNull();
    expect(findRememberedEpisode({}, {})).toBeNull();
  });
});

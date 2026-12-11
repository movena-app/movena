import type { MediaItem } from '../model/media';
import { parseMediaDisplayTitle } from './titleParser';

/** What a Continue Watching entry remembers about the title it stands for. */
export type HistoryLookup = Pick<
  MediaItem,
  'id' | 'title' | 'type' | 'sourceId' | 'sourceItemId' | 'country' | 'tags'
>;

function titleKey(title: string): string {
  return parseMediaDisplayTitle(title).cleanTitle.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

function sameCountry(a: string | null | undefined, b: string | null | undefined): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

function sharedTags(a: readonly string[] | undefined, b: readonly string[] | undefined): number {
  if (!a?.length || !b?.length) return 0;
  const known = new Set(a.map((tag) => tag.toLowerCase()));
  return b.filter((tag) => known.has(tag.toLowerCase())).length;
}

/**
 * The catalogue entry a Continue Watching entry stands for now. Providers
 * renumber their catalogues — a re-import gives every title a new stream or
 * series id under the same name — and the remembered id then leads to a 404.
 * The id is checked first; when the source no longer has it, the title is
 * found again by name within the same source. Several titles of that name
 * (one per language, say) are told apart by the country and tags the entry
 * remembers. Null when the source has neither.
 */
export function findCurrentCatalogItem<T extends MediaItem>(
  entry: HistoryLookup,
  catalog: readonly T[],
): T | null {
  const sameSource = catalog.filter(
    (item) => item.type === entry.type && item.sourceId === entry.sourceId,
  );
  const byId = sameSource.find(
    (item) =>
      item.id === entry.id ||
      (entry.sourceItemId !== undefined && item.sourceItemId === entry.sourceItemId),
  );
  if (byId) return byId;

  const key = titleKey(entry.title);
  if (!key) return null;
  let best: T | null = null;
  let bestScore = -1;
  for (const item of sameSource) {
    if (titleKey(item.title) !== key) continue;
    const parsed = parseMediaDisplayTitle(item.title);
    const score =
      (sameCountry(entry.country, item.country ?? parsed.country) ? 2 : 0) +
      sharedTags(entry.tags, [...(item.tags ?? []), ...parsed.tags]);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

/** Where a series' Continue Watching entry left off. */
export interface RememberedEpisode {
  episodeId?: string | number | undefined;
  seasonNum?: string | number | undefined;
  episodeNum?: string | number | undefined;
}

function sameNumber(a: string | number, b: string | number): boolean {
  const left = Number(a);
  const right = Number(b);
  return Number.isFinite(left) && Number.isFinite(right)
    ? left === right
    : String(a).trim() === String(b).trim();
}

/**
 * The episode a series entry left off at. Found by its id while the provider
 * still uses it; after a renumbering, by its season and episode number.
 */
export function findRememberedEpisode<
  E extends { id: string | number; episode_num: string | number },
>(
  entry: RememberedEpisode | null | undefined,
  episodesBySeason: Record<string, readonly E[]> | null | undefined,
): { season: string; episode: E } | null {
  if (!entry || !episodesBySeason) return null;
  if (entry.episodeId !== undefined && entry.episodeId !== null) {
    const id = String(entry.episodeId);
    for (const [season, episodes] of Object.entries(episodesBySeason)) {
      const episode = episodes.find((candidate) => String(candidate.id) === id);
      if (episode) return { season, episode };
    }
  }
  const { seasonNum, episodeNum } = entry;
  if (seasonNum === undefined || episodeNum === undefined) return null;
  const seasonEntry = Object.entries(episodesBySeason).find(([season]) =>
    sameNumber(season, seasonNum),
  );
  const episode = seasonEntry?.[1].find((candidate) =>
    sameNumber(candidate.episode_num, episodeNum),
  );
  return seasonEntry && episode ? { season: seasonEntry[0], episode } : null;
}

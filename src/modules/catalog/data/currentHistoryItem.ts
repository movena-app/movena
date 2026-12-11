import type { QueryClient } from '@tanstack/react-query';
import { resolveXtreamSourceId } from '@/modules/sources/public/store/useAuthStore';
import type { EnabledSourcesSnapshot } from '@/modules/sources/public/hooks/useEnabledSources';
import { debugLog } from '@/modules/diagnostics/public/store/useDebugStore';
import { findCurrentCatalogItem } from '../lib/historyRelink';
import type { MediaItem } from '../model/media';
import { catalogQueryOptions, type CatalogItem } from './useCatalog';

/**
 * A catalogue loaded longer ago than this is loaded again before a title it
 * does not list is given up on: the provider may have renumbered it since.
 */
const RELOAD_AFTER_MS = 60_000;

/**
 * The provider's current catalogue entry for a Continue Watching entry, or
 * null when its source is not loaded, the catalogue cannot be loaded, or the
 * title is gone. Uses the loaded catalogue when it still lists the title.
 */
export async function findCurrentHistoryItem(
  client: QueryClient,
  sources: EnabledSourcesSnapshot,
  entry: MediaItem,
): Promise<CatalogItem | null> {
  if (entry.type !== 'vod' && entry.type !== 'series') return null;
  const sourceId = entry.sourceId?.startsWith('m3u-')
    ? entry.sourceId
    : resolveXtreamSourceId(entry.sourceId);
  const sourceLoaded =
    sources.availableXtreamSources.some((source) => source.id === sourceId) ||
    sources.availableM3uSources.some((source) => source.id === sourceId);
  if (!sourceId || !sourceLoaded) return null;

  const lookup = { ...entry, sourceId };
  const options = catalogQueryOptions(entry.type, sources);
  try {
    const found = findCurrentCatalogItem(lookup, await client.fetchQuery(options));
    if (found) return found;
    const loadedAt = client.getQueryState(options.queryKey)?.dataUpdatedAt ?? 0;
    if (Date.now() - loadedAt < RELOAD_AFTER_MS) return null;
    return findCurrentCatalogItem(lookup, await client.fetchQuery({ ...options, staleTime: 0 }));
  } catch {
    // The provider's error text can carry its address; the type is enough here.
    debugLog.warn('library', 'Could not check a Continue Watching title against the catalogue', {
      type: entry.type,
    });
    return null;
  }
}

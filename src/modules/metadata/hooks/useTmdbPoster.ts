import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/modules/sources/public/model/queryKeys';
import { fetchTmdbTitleMatch } from '../data/tmdbTitleLookup';
import { sanitizeTmdbImageUrl } from '../model/tmdb';
import { tmdbTitleKey } from '../model/tmdbMatch';
import { useTmdbLookupSettings } from './useTmdbLookupSettings';

export interface TmdbPosterLookup {
  mediaType: 'movie' | 'tv';
  /** Display title with provider prefixes, tags and the year already removed. */
  title: string;
  year?: number | null | undefined;
}

const POSTER_STALE_TIME = 1000 * 60 * 60 * 24;

/**
 * TMDB's poster for a title, or null while it loads, when TMDB is off, or
 * when TMDB has no such title. Shares the cached title match with rating
 * checks and details lookups, so a title is searched for once whichever of
 * them asks first.
 */
export function useTmdbPoster(lookup: TmdbPosterLookup, enabled = true): string | null {
  const queryClient = useQueryClient();
  const tmdb = useTmdbLookupSettings();
  const title = lookup.title.trim();
  const year = lookup.year ?? null;
  const active = enabled && tmdb.enabled && title.length > 0;

  const query = useQuery({
    queryKey: queryKeys.tmdbPoster(
      lookup.mediaType,
      tmdbTitleKey(title),
      year,
      tmdb.options.language,
      tmdb.options.includeAdult,
      tmdb.options.imageSize,
    ),
    enabled: active,
    staleTime: POSTER_STALE_TIME,
    gcTime: POSTER_STALE_TIME,
    retry: false,
    queryFn: async () => {
      const match = await fetchTmdbTitleMatch(
        queryClient,
        tmdb.apiKey,
        { mediaType: lookup.mediaType, title, year },
        tmdb.options,
      );
      return match?.posterUrl
        ? sanitizeTmdbImageUrl(match.posterUrl, tmdb.options.imageSize)
        : null;
    },
  });

  return active ? (query.data ?? null) : null;
}

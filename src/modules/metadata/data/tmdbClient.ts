import {
  normalizeTmdbMovie,
  normalizeTmdbSearch,
  normalizeTmdbTv,
  normalizeTmdbExternalIds,
  sanitizeTmdbImageUrl,
  type NormalizedTmdbExternalIds,
  type NormalizedTmdbMovie,
  type NormalizedTmdbSearchResponse,
  type NormalizedTmdbTv,
  type TmdbImageSize,
} from '../model/tmdb';
import type { UiLocale } from '@/shared/i18n/config';

const TMDB_API = 'https://api.themoviedb.org/3';

export interface TmdbRequestOptions {
  language?: UiLocale | undefined;
  includeAdult?: boolean | undefined;
  imageSize?: TmdbImageSize | undefined;
}

/** A TMDB answer other than 2xx. The message never carries the key. */
export class TmdbRequestError extends Error {
  readonly status: number;

  constructor(status: number, statusText: string) {
    super(`TMDB request failed (HTTP ${status}${statusText ? ` ${statusText}` : ''})`);
    this.name = 'TmdbRequestError';
    this.status = status;
  }
}

/**
 * TMDB hands out two credentials on the same settings page: the v3 "API Key"
 * (32 hex characters, sent as `api_key`) and the v4 "API Read Access Token"
 * (a JWT, sent as a bearer token). Both answer v3 endpoints; sent the wrong
 * way, every request comes back 401.
 */
export function isTmdbReadAccessToken(key: string): boolean {
  return /^[\w-]+\.[\w-]+\.[\w-]+$/.test(key.trim());
}

/**
 * Catalogue grids ask for many posters at once; TMDB throttles bursts per IP,
 * so every request waits for one of these slots.
 */
const MAX_CONCURRENT_REQUESTS = 6;
let activeRequests = 0;
const waitingRequests: Array<() => void> = [];

async function withRequestSlot<T>(run: () => Promise<T>): Promise<T> {
  if (activeRequests >= MAX_CONCURRENT_REQUESTS) {
    await new Promise<void>((resolve) => waitingRequests.push(resolve));
  } else {
    activeRequests += 1;
  }
  try {
    return await run();
  } finally {
    const next = waitingRequests.shift();
    // The slot passes straight to the next waiter, so the count stays put.
    if (next) next();
    else activeRequests -= 1;
  }
}

async function tmdbRequest(
  path: string,
  apiKey: string,
  signal?: AbortSignal,
  options: TmdbRequestOptions = {},
): Promise<unknown> {
  const key = apiKey.trim();
  if (!key) return null;
  const url = new URL(`${TMDB_API}${path}`);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (isTmdbReadAccessToken(key)) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set('api_key', key);
  if (options.language) url.searchParams.set('language', options.language);
  if (options.includeAdult !== undefined)
    url.searchParams.set('include_adult', String(options.includeAdult));
  return withRequestSlot(async () => {
    const response = await fetch(url, { ...(signal ? { signal } : {}), headers });
    if (!response.ok) throw new TmdbRequestError(response.status, response.statusText);
    return response.json();
  });
}

/**
 * Asks TMDB whether the key is accepted. `false` means TMDB rejected it;
 * anything else that goes wrong (offline, TMDB down) throws.
 */
export async function verifyTmdbApiKey(apiKey: string, signal?: AbortSignal): Promise<boolean> {
  if (!apiKey.trim()) return false;
  try {
    await tmdbRequest('/authentication', apiKey, signal);
    return true;
  } catch (error) {
    if (error instanceof TmdbRequestError && error.status === 401) return false;
    throw error;
  }
}

export async function searchTmdb(
  apiKey: string,
  query: string,
  signal?: AbortSignal,
  options: TmdbRequestOptions = {},
): Promise<NormalizedTmdbSearchResponse> {
  const encoded = encodeURIComponent(query.trim());
  if (!encoded) return normalizeTmdbSearch(null);
  return normalizeTmdbSearch(
    await tmdbRequest(`/search/multi?query=${encoded}`, apiKey, signal, options),
  );
}

/**
 * Title search within one media type. `year` narrows it to that release year
 * (first air year for series); TMDB then leaves out every other title of the
 * same name, which is what tells remakes and namesakes apart.
 */
export async function searchTmdbTitles(
  apiKey: string,
  mediaType: 'movie' | 'tv',
  query: string,
  year?: number | null,
  signal?: AbortSignal,
  options: TmdbRequestOptions = {},
): Promise<NormalizedTmdbSearchResponse> {
  const encoded = encodeURIComponent(query.trim());
  if (!encoded) return normalizeTmdbSearch(null);
  const yearFilter = year
    ? `&${mediaType === 'movie' ? 'year' : 'first_air_date_year'}=${year}`
    : '';
  const response = normalizeTmdbSearch(
    await tmdbRequest(
      `/search/${mediaType}?query=${encoded}${yearFilter}`,
      apiKey,
      signal,
      options,
    ),
  );
  return {
    ...response,
    results: response.results.filter((result) => result.mediaType === mediaType),
  };
}

export async function getTmdbMovie(
  apiKey: string,
  id: number,
  signal?: AbortSignal,
  options: TmdbRequestOptions = {},
): Promise<NormalizedTmdbMovie | null> {
  const movie = normalizeTmdbMovie(
    await tmdbRequest(`/movie/${id}?append_to_response=credits,videos`, apiKey, signal, options),
  );
  if (!movie || !options.imageSize) return movie;
  return {
    ...movie,
    posterUrl: movie.posterUrl ? sanitizeTmdbImageUrl(movie.posterUrl, options.imageSize) : null,
  };
}

export async function getTmdbTv(
  apiKey: string,
  id: number,
  signal?: AbortSignal,
  options: TmdbRequestOptions = {},
): Promise<NormalizedTmdbTv | null> {
  const tv = normalizeTmdbTv(
    await tmdbRequest(`/tv/${id}?append_to_response=credits,videos`, apiKey, signal, options),
  );
  if (!tv || !options.imageSize) return tv;
  return {
    ...tv,
    posterUrl: tv.posterUrl ? sanitizeTmdbImageUrl(tv.posterUrl, options.imageSize) : null,
  };
}

/** Fetch external identifiers (IMDB, TVDB, etc.) for a TV series. */
export async function getTmdbTvExternalIds(
  apiKey: string,
  tvId: number,
  signal?: AbortSignal,
): Promise<NormalizedTmdbExternalIds> {
  return normalizeTmdbExternalIds(await tmdbRequest(`/tv/${tvId}/external_ids`, apiKey, signal));
}

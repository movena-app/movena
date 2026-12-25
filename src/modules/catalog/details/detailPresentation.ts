import { providerText } from '@/shared/lib/providerText';
import { parseMediaDisplayTitle } from '../lib/titleParser';

interface DetailCredits {
  cast: Array<{ name: string }>;
  crew: Array<{ name: string; job: string | null; jobs: string[] }>;
}

interface EnrichedDetail {
  releaseYear: number | null;
  credits: DetailCredits;
  genres: Array<{ name: string }>;
}

interface DetailPresentationInput {
  enriched: EnrichedDetail | null | undefined;
  // Provider fields are untrusted: panels send strings, lists or nothing.
  providerReleaseDate?: unknown;
  providerCast?: unknown;
  providerDirector?: unknown;
  providerGenres?: unknown;
}

export function buildDetailPresentation(input: DetailPresentationInput) {
  const providerReleaseDate = providerText(input.providerReleaseDate);
  const providerReleaseYear = providerReleaseDate
    ? new Date(providerReleaseDate).getFullYear()
    : NaN;
  const tmdbCast = input.enriched?.credits.cast.map((credit) => credit.name).filter(Boolean) ?? [];
  const providerCast =
    providerText(input.providerCast)
      ?.split(/\s*,\s*/)
      .filter(Boolean) ?? [];
  const director =
    input.enriched?.credits.crew.find(
      (credit) => credit.job === 'Director' || credit.jobs.includes('Director'),
    )?.name || providerText(input.providerDirector);
  const genres =
    input.enriched?.genres
      .map((genre) => genre.name)
      .filter(Boolean)
      .join(' / ') || providerText(input.providerGenres)?.replace(/\s*,\s*/g, ' / ');

  return {
    releaseYear: input.enriched?.releaseYear ?? providerReleaseYear,
    castList: tmdbCast.length > 0 ? tmdbCast : providerCast,
    director,
    genres,
  };
}

/**
 * What TMDB is asked about: the provider's title without its prefixes and
 * tags, and the year the provider dates it to (or the one in the title).
 */
export function tmdbLookupFor(
  rawTitle: string,
  providerReleaseDate: unknown,
): { title: string; year: number | null } {
  const providerYear = providerText(providerReleaseDate)?.match(/\b(?:18|19|20)\d{2}\b/)?.[0];
  const parsed = parseMediaDisplayTitle(rawTitle, providerYear);
  return {
    title: parsed.cleanTitle,
    year: parsed.releaseYear ? Number(parsed.releaseYear) : null,
  };
}

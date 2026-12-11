import { useState, type ReactNode } from 'react';
import { useSettingsStore } from '@/modules/settings/public/store/useSettingsStore';
import { useTmdbPoster } from '@/modules/metadata/public/hooks/useTmdbPoster';

export interface PosterImageProps {
  /** What TMDB knows the title as; null for artwork TMDB has nothing for, such as channels. */
  mediaType: 'movie' | 'tv' | null;
  /** Display title with provider prefixes, tags and the year already removed. */
  title: string;
  year?: number | null | undefined;
  providerUrl?: string | undefined;
  alt: string;
  className?: string | undefined;
  /** Shown when there is no artwork, or none of it loads. */
  placeholder: ReactNode;
}

interface PosterCandidate {
  url: string;
  source: 'tmdb' | 'provider';
}

function PosterCandidates({
  candidates,
  alt,
  className,
  placeholder,
}: {
  candidates: PosterCandidate[];
  alt: string;
  className?: string | undefined;
  placeholder: ReactNode;
}) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const poster = candidates.find((candidate) => !failed.has(candidate.url));
  if (!poster) return <>{placeholder}</>;
  return (
    <img
      key={poster.url}
      src={poster.url}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      data-poster-source={poster.source}
      onError={() => setFailed((known) => new Set(known).add(poster.url))}
    />
  );
}

function TmdbFirstPoster({
  mediaType,
  title,
  year,
  providerUrl,
  ...image
}: PosterImageProps & { mediaType: 'movie' | 'tv' }) {
  const tmdbUrl = useTmdbPoster({ mediaType, title, year });
  const candidates: PosterCandidate[] = [];
  if (tmdbUrl) candidates.push({ url: tmdbUrl, source: 'tmdb' });
  if (providerUrl) candidates.push({ url: providerUrl, source: 'provider' });
  return <PosterCandidates candidates={candidates} {...image} />;
}

/**
 * A movie or series poster. With TMDB set up, TMDB's poster comes first
 * everywhere, so a title looks the same on its card as in its details; the
 * provider's artwork shows while TMDB answers, when TMDB has no poster for
 * the title, or when TMDB's image fails to load.
 */
export function PosterImage(props: PosterImageProps) {
  const tmdbActive = useSettingsStore((s) => s.tmdbEnabled && s.tmdbApiKey.trim().length > 0);
  if (tmdbActive && props.mediaType && props.title.trim()) {
    return <TmdbFirstPoster {...props} mediaType={props.mediaType} />;
  }
  const { providerUrl, alt, className, placeholder } = props;
  return (
    <PosterCandidates
      candidates={providerUrl ? [{ url: providerUrl, source: 'provider' }] : []}
      alt={alt}
      className={className}
      placeholder={placeholder}
    />
  );
}

/** TMDB's media type for a catalogue item type; null for live channels. */
export function tmdbMediaTypeOf(type: string | undefined): 'movie' | 'tv' | null {
  return type === 'vod' ? 'movie' : type === 'series' ? 'tv' : null;
}

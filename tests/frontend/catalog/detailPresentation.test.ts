import { describe, expect, it } from 'vitest';
import {
  buildDetailPresentation,
  tmdbLookupFor,
} from '@/modules/catalog/details/detailPresentation';

describe('shared detail presentation', () => {
  it('prefers normalized metadata and identifies directors across aggregated jobs', () => {
    expect(
      buildDetailPresentation({
        enriched: {
          releaseYear: 2025,
          credits: {
            cast: [{ name: 'Lead' }, { name: 'Support' }],
            crew: [{ name: 'Director', job: null, jobs: ['Writer', 'Director'] }],
          },
          genres: [{ name: 'Drama' }, { name: 'Mystery' }],
        },
        providerReleaseDate: '2020-02-03',
        providerCast: 'Fallback One, Fallback Two',
        providerDirector: 'Fallback Director',
        providerGenres: 'Fallback, Genre',
      }),
    ).toEqual({
      releaseYear: 2025,
      castList: ['Lead', 'Support'],
      director: 'Director',
      genres: 'Drama / Mystery',
    });
  });

  it('normalizes provider-only presentation data', () => {
    expect(
      buildDetailPresentation({
        enriched: null,
        providerReleaseDate: '2021-11-10',
        providerCast: 'One, Two',
        providerDirector: 'Someone',
        providerGenres: 'Comedy, Family',
      }),
    ).toEqual({
      releaseYear: 2021,
      castList: ['One', 'Two'],
      director: 'Someone',
      genres: 'Comedy / Family',
    });
  });

  it.each([
    { providerGenres: [], expected: undefined },
    { providerGenres: [' Comedy ', 'Family'], expected: 'Comedy / Family' },
    { providerGenres: ['Comedy', null, 42, '', ' '], expected: 'Comedy' },
    { providerGenres: null, expected: undefined },
    { providerGenres: undefined, expected: undefined },
    { providerGenres: { name: 'Comedy' }, expected: undefined },
    { providerGenres: 42, expected: undefined },
  ])(
    'handles non-string provider genre metadata: $providerGenres',
    ({ providerGenres, expected }) => {
      expect(buildDetailPresentation({ enriched: null, providerGenres }).genres).toBe(expected);
    },
  );

  it('continues to prefer enriched genres over an empty provider list', () => {
    expect(
      buildDetailPresentation({
        enriched: {
          releaseYear: 2025,
          credits: { cast: [], crew: [] },
          genres: [{ name: 'Drama' }],
        },
        providerGenres: [],
      }).genres,
    ).toBe('Drama');
  });

  it('reads cast, director and release date sent as lists or empty arrays', () => {
    expect(
      buildDetailPresentation({
        enriched: null,
        providerReleaseDate: [],
        providerCast: ['One', ' Two ', 7],
        providerDirector: ['First', 'Second'],
        providerGenres: [],
      }),
    ).toEqual({
      releaseYear: NaN,
      castList: ['One', 'Two'],
      director: 'First, Second',
      genres: undefined,
    });
    expect(
      buildDetailPresentation({
        enriched: null,
        providerReleaseDate: { year: 2020 },
        providerCast: [],
        providerDirector: [],
      }),
    ).toEqual({ releaseYear: NaN, castList: [], director: undefined, genres: undefined });
  });

  it('looks TMDB up without a provider year it cannot read', () => {
    expect(tmdbLookupFor('Some Film', []).year).toBeNull();
    expect(tmdbLookupFor('Some Film', { year: 2020 }).year).toBeNull();
    expect(tmdbLookupFor('Some Film', '2020-05-01').year).toBe(2020);
  });
});

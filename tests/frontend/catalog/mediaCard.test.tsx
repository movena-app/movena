// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaCard } from '@/modules/catalog/components/MediaCard';
import type { MediaItem } from '@/modules/catalog/model/media';
import { useDownloadStore } from '@/modules/downloads/store/useDownloadStore';
import { useSettingsStore } from '@/modules/settings/store/useSettingsStore';
import { useStreamVerificationStore } from '@/modules/sources/store/useStreamVerificationStore';

const movieItem: MediaItem = { id: 'movie-1', title: 'Inception', posterUrl: '', type: 'vod' };

function renderCard(item: MediaItem, viewMode?: 'grid' | 'list') {
  return render(
    <MemoryRouter>
      <MediaCard item={item} viewMode={viewMode} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useDownloadStore.setState({ jobs: [], downloadedByLibraryId: {} });
  useSettingsStore.getState().resetSettings();
  useStreamVerificationStore.getState().clearVerifications();
});

describe('MediaCard downloaded indicator', () => {
  it('shows no downloaded badge for a title that has not been downloaded', () => {
    renderCard(movieItem);
    expect(screen.queryByTitle('Downloaded')).toBeNull();
  });

  it('shows a downloaded badge once the title is in the local download library', () => {
    useDownloadStore.getState().addDownloadedItem({
      id: 'movie-1',
      jobId: 'job-1',
      filePath: 'C:\\Downloads\\Inception.mp4',
      fileName: 'Inception.mp4',
      type: 'vod',
      title: 'Inception',
      sizeBytes: 100,
      downloadedAt: Date.now(),
    });
    renderCard(movieItem);
    expect(screen.getByTitle('Downloaded')).toBeTruthy();
  });

  it('only badges the specific downloaded title, not every card', () => {
    useDownloadStore.getState().addDownloadedItem({
      id: 'some-other-movie',
      jobId: 'job-1',
      filePath: 'C:\\Downloads\\Other.mp4',
      fileName: 'Other.mp4',
      type: 'vod',
      title: 'Other Movie',
      sizeBytes: 100,
      downloadedAt: Date.now(),
    });
    renderCard(movieItem);
    expect(screen.queryByTitle('Downloaded')).toBeNull();
  });

  it('renders the downloaded indicator in list view too', () => {
    useDownloadStore.getState().addDownloadedItem({
      id: 'movie-1',
      jobId: 'job-1',
      filePath: 'C:\\Downloads\\Inception.mp4',
      fileName: 'Inception.mp4',
      type: 'vod',
      title: 'Inception',
      sizeBytes: 100,
      downloadedAt: Date.now(),
    });
    renderCard(movieItem, 'list');
    expect(screen.getByTitle('Downloaded')).toBeTruthy();
  });
});

describe('MediaCard quality badge', () => {
  const channelItem: MediaItem = {
    id: 'channel-1',
    title: 'Sports 4K',
    posterUrl: '',
    type: 'live',
  };

  it('shows the provider-declared quality when nothing has been verified yet', () => {
    renderCard(channelItem);
    expect(screen.getAllByText('4K').length).toBeGreaterThan(0);
  });

  it('shows only the verified resolution once it disagrees with the channel name, not both', () => {
    useStreamVerificationStore.getState().recordVerification('channel-1', {
      width: 1920,
      height: 1080,
      fps: 30,
    });
    renderCard(channelItem);
    expect(screen.getAllByText('FHD').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('4K')).toHaveLength(0);
  });
});

describe('MediaCard TMDB posters', () => {
  const searchResponse = (results: unknown[]) =>
    new Response(
      JSON.stringify({ page: 1, total_pages: 1, total_results: results.length, results }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  const inception = {
    id: 27205,
    media_type: 'movie',
    title: 'Inception',
    release_date: '2010-07-15',
    poster_path: '/inception.jpg',
  };
  let fetchMock: ReturnType<typeof vi.fn>;

  function renderWithQueries(item: MediaItem) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <MediaCard item={item} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(searchResponse([inception]));
    vi.stubGlobal('fetch', fetchMock);
    useSettingsStore.setState({ tmdbEnabled: true, tmdbApiKey: 'key', tmdbImageSize: 'w342' });
  });

  afterEach(() => vi.unstubAllGlobals());

  const TMDB_POSTER = 'https://image.tmdb.org/t/p/w342/inception.jpg';
  const PROVIDER_POSTER = 'https://provider.test/inception.jpg';
  const poster = () => screen.getByRole('img', { name: 'Inception' });

  it('prefers the TMDB poster over the provider artwork', async () => {
    renderWithQueries({ ...movieItem, title: 'EN - Inception (2010)', posterUrl: PROVIDER_POSTER });

    // The provider's artwork stands in while TMDB answers.
    expect(poster().getAttribute('src')).toBe(PROVIDER_POSTER);
    expect(poster().getAttribute('data-poster-source')).toBe('provider');
    await vi.waitFor(() => expect(poster().getAttribute('src')).toBe(TMDB_POSTER));
    expect(poster().getAttribute('data-poster-source')).toBe('tmdb');

    const url = new URL(fetchMock.mock.calls[0]![0].toString());
    expect(url.pathname).toBe('/3/search/movie');
    expect(url.searchParams.get('query')).toBe('Inception');
    expect(url.searchParams.get('year')).toBe('2010');
  });

  it('shows the TMDB poster when the provider has no artwork', async () => {
    renderWithQueries(movieItem);
    expect(screen.queryByRole('img', { name: 'Inception' })).toBeNull();
    await vi.waitFor(() => expect(poster().getAttribute('src')).toBe(TMDB_POSTER));
  });

  it('falls back to the provider artwork when TMDB has no poster or its image fails', async () => {
    fetchMock.mockResolvedValue(searchResponse([]));
    const { unmount } = renderWithQueries({ ...movieItem, posterUrl: PROVIDER_POSTER });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(poster().getAttribute('src')).toBe(PROVIDER_POSTER);
    unmount();

    fetchMock.mockResolvedValue(searchResponse([inception]));
    renderWithQueries({ ...movieItem, posterUrl: PROVIDER_POSTER });
    await vi.waitFor(() => expect(poster().getAttribute('src')).toBe(TMDB_POSTER));
    fireEvent.error(poster());
    expect(poster().getAttribute('src')).toBe(PROVIDER_POSTER);
  });

  it('keeps the placeholder when neither TMDB nor the provider has a working poster', async () => {
    renderWithQueries(movieItem);
    fireEvent.error(await screen.findByRole('img', { name: 'Inception' }));
    expect(screen.queryByRole('img', { name: 'Inception' })).toBeNull();

    fetchMock.mockRejectedValue(new TypeError('offline'));
    renderWithQueries({ ...movieItem, id: 'movie-2', title: 'Offline Movie' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('img', { name: 'Offline Movie' })).toBeNull();
  });

  it('looks up the series of an episode row by its series title', async () => {
    fetchMock.mockResolvedValue(
      searchResponse([
        { id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', poster_path: '/bb.jpg' },
      ]),
    );
    renderWithQueries({
      id: 'episode-1',
      title: 'Breaking Bad - S01E01 - Pilot',
      seriesTitle: 'DE - Breaking Bad',
      posterUrl: '',
      type: 'series',
    });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const url = new URL(fetchMock.mock.calls[0]![0].toString());
    expect(url.pathname).toBe('/3/search/tv');
    expect(url.searchParams.get('query')).toBe('Breaking Bad');
    expect(url.searchParams.has('first_air_date_year')).toBe(false);
  });

  it('shows only the provider artwork when TMDB is off or the item is live', async () => {
    renderWithQueries({ id: 'live-1', title: 'News', posterUrl: '', type: 'live' });
    useSettingsStore.setState({ tmdbEnabled: false });
    renderWithQueries({ ...movieItem, id: 'movie-2', posterUrl: PROVIDER_POSTER });
    useSettingsStore.setState({ tmdbEnabled: true, tmdbApiKey: '   ' });
    renderWithQueries({ ...movieItem, id: 'movie-3' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(poster().getAttribute('src')).toBe(PROVIDER_POSTER);
  });
});

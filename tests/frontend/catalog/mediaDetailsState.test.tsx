import { render, screen, renderHook, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMediaDetailState } from '@/modules/catalog/hooks/useMediaDetailsState';
import { MediaDetailsDialogs } from '@/modules/catalog/details/MediaDetailsDialogs';
import { usePlayerStore } from '@/modules/playback/store/usePlayerStore';
import { useSourceStore } from '@/modules/sources/store/useSourceStore';
import { useAuthStore } from '@/modules/sources/store/useAuthStore';
import { useDownloadStore } from '@/modules/downloads/store/useDownloadStore';
import { useLibraryStore } from '@/modules/library/store/useLibraryStore';
import type { MediaItem } from '@/modules/catalog/model/media';

const current = vi.hoisted(() => ({ findCurrentHistoryItem: vi.fn() }));
vi.mock('@/modules/catalog/data/currentHistoryItem', () => current);

// Mock detail modals to keep tests lightweight and fast
vi.mock('@/modules/catalog/details/MovieDetailsDialog', () => ({
  MovieDetailsDialog: ({ movieTitle, onClose }: { movieTitle: string; onClose: () => void }) => (
    <div data-testid="mock-movie-modal">
      <span>{movieTitle}</span>
      <button onClick={onClose}>Close Movie</button>
    </div>
  ),
}));

vi.mock('@/modules/catalog/details/SeriesDetailsDialog', () => ({
  SeriesDetailsDialog: ({
    seriesTitle,
    initialSeasonNumber,
    initialEpisodeNumber,
    onClose,
  }: {
    seriesTitle: string;
    initialSeasonNumber?: number;
    initialEpisodeNumber?: number;
    onClose: () => void;
  }) => (
    <div data-testid="mock-series-modal">
      <span>{seriesTitle}</span>
      <span data-testid="mock-series-context">{`${initialSeasonNumber ?? ''}:${initialEpisodeNumber ?? ''}`}</span>
      <button onClick={onClose}>Close Series</button>
    </div>
  ),
}));

describe('useMediaDetailState hook', () => {
  beforeEach(() => {
    usePlayerStore.setState({ activeStream: null });
    useAuthStore.setState({ profiles: [], runtimes: {} });
    useSourceStore.setState({ profiles: [], enabledSourceIds: [], runtimes: {} });
    useDownloadStore.setState({ jobs: [], downloadedByLibraryId: {} });
    useLibraryStore.setState({ history: [] });
  });

  it('routes movies to selectedMovie and closes cleanly', () => {
    const { result } = renderHook(() => useMediaDetailState());
    const movieItem: MediaItem = { id: 'm1', title: 'Inception', posterUrl: '', type: 'vod' };

    act(() => {
      result.current.handleItemClick(movieItem);
    });

    expect(result.current.selectedMovie).toEqual(movieItem);
    expect(result.current.selectedSeries).toBeNull();

    act(() => {
      result.current.handleCloseMovie();
    });

    expect(result.current.selectedMovie).toBeNull();
  });

  it('routes series to selectedSeries and closes cleanly', () => {
    const { result } = renderHook(() => useMediaDetailState());
    const seriesItem: MediaItem = {
      id: 's1',
      title: 'Breaking Bad',
      posterUrl: '',
      type: 'series',
    };

    act(() => {
      result.current.handleItemClick(seriesItem);
    });

    expect(result.current.selectedSeries).toEqual(seriesItem);
    expect(result.current.selectedMovie).toBeNull();

    act(() => {
      result.current.handleCloseSeries();
    });

    expect(result.current.selectedSeries).toBeNull();
  });

  it('preserves episode context and keeps detail selections mutually exclusive', () => {
    const { result } = renderHook(() => useMediaDetailState());
    const movieItem: MediaItem = { id: 'm1', title: 'Movie', posterUrl: '', type: 'vod' };
    const seriesItem: MediaItem = { id: 's1', title: 'Series', posterUrl: '', type: 'series' };

    act(() => result.current.handleItemClick(movieItem));
    act(() => result.current.handleItemClick(seriesItem, { seasonNumber: 3, episodeNumber: 7 }));

    expect(result.current.selectedMovie).toBeNull();
    expect(result.current.selectedSeries).toMatchObject({ seasonNum: 3, episodeNum: 7 });

    act(() => result.current.handleItemClick(movieItem));
    expect(result.current.selectedSeries).toBeNull();
    expect(result.current.selectedMovie).toEqual(movieItem);
  });

  it('points the series dialog at the episode watched last once the player closes', () => {
    const { result } = renderHook(() => useMediaDetailState());
    const seriesItem: MediaItem = { id: 's1', title: 'Series', posterUrl: '', type: 'series' };
    act(() => result.current.handleItemClick(seriesItem, { seasonNumber: 1, episodeNumber: 2 }));
    const episode = (seasonNum: string, episodeNum: number, seriesId = 's1') => ({
      id: `${seriesId}-${seasonNum}-${episodeNum}`,
      title: 'Episode',
      type: 'series' as const,
      streamUrl: 'https://stream.test/episode.mkv',
      seriesId,
      seasonNum,
      episodeNum,
    });

    // Started at S1E2, autoplay carried on into the next season.
    act(() => usePlayerStore.setState({ activeStream: episode('1', 2) }));
    act(() => usePlayerStore.setState({ activeStream: episode('2', 1) }));
    expect(result.current.selectedSeries).toMatchObject({ seasonNum: 1, episodeNum: 2 });
    act(() => usePlayerStore.setState({ activeStream: null }));

    expect(result.current.selectedSeries).toMatchObject({
      id: 's1',
      title: 'Series',
      seasonNum: '2',
      episodeNum: 1,
    });
  });

  it('leaves the dialog alone after playing another series or a film', () => {
    const { result } = renderHook(() => useMediaDetailState());
    const seriesItem: MediaItem = { id: 's1', title: 'Series', posterUrl: '', type: 'series' };
    act(() => result.current.handleItemClick(seriesItem, { seasonNumber: 1, episodeNumber: 2 }));
    const opened = result.current.selectedSeries;

    act(() =>
      usePlayerStore.setState({
        activeStream: {
          id: 'other',
          title: 'Other',
          type: 'series',
          streamUrl: 'https://stream.test/other.mkv',
          seriesId: 's2',
          seasonNum: '4',
          episodeNum: 9,
        },
      }),
    );
    act(() => usePlayerStore.setState({ activeStream: null }));
    act(() =>
      usePlayerStore.setState({
        activeStream: {
          id: 'm1',
          title: 'Film',
          type: 'vod',
          streamUrl: 'https://stream.test/m.mp4',
        },
      }),
    );
    act(() => usePlayerStore.setState({ activeStream: null }));

    expect(result.current.selectedSeries).toBe(opened);
  });

  it('plays live streams directly through player store', () => {
    const { result } = renderHook(() => useMediaDetailState());
    const liveItem: MediaItem = {
      id: 'l1',
      title: 'Sky Sports',
      posterUrl: '',
      type: 'live',
      streamUrl: 'https://stream.test/live.m3u8',
    };

    act(() => {
      result.current.handleItemClick(liveItem);
    });

    expect(result.current.selectedMovie).toBeNull();
    expect(result.current.selectedSeries).toBeNull();
    expect(usePlayerStore.getState().activeStream).toMatchObject({
      id: 'l1',
      title: 'Sky Sports',
      type: 'live',
    });
  });

  it('plays a downloaded movie straight from disk instead of opening its detail modal', () => {
    useDownloadStore.getState().addDownloadedItem({
      id: 'm1',
      jobId: 'job-1',
      filePath: 'C:\\Downloads\\Inception.mp4',
      fileName: 'Inception.mp4',
      type: 'vod',
      title: 'Inception',
      sizeBytes: 100,
      downloadedAt: Date.now(),
    });
    const { result } = renderHook(() => useMediaDetailState());
    const movieItem: MediaItem = { id: 'm1', title: 'Inception', posterUrl: '', type: 'vod' };

    act(() => {
      result.current.handleItemClick(movieItem);
    });

    expect(result.current.selectedMovie).toBeNull();
    expect(result.current.selectedSeries).toBeNull();
    expect(usePlayerStore.getState().activeStream).toMatchObject({
      id: 'm1',
      streamUrl: 'C:\\Downloads\\Inception.mp4',
      type: 'vod',
    });
  });

  it('resumes a downloaded movie from its saved watch history position', () => {
    useDownloadStore.getState().addDownloadedItem({
      id: 'm1',
      jobId: 'job-1',
      filePath: 'C:\\Downloads\\Inception.mp4',
      fileName: 'Inception.mp4',
      type: 'vod',
      title: 'Inception',
      sizeBytes: 100,
      downloadedAt: Date.now(),
    });
    useLibraryStore.setState({
      history: [
        {
          id: 'm1',
          title: 'Inception',
          posterUrl: '',
          type: 'vod',
          progressPercentage: 40,
          lastWatchedAt: Date.now(),
          currentTime: 543,
        },
      ],
    });
    const { result } = renderHook(() => useMediaDetailState());

    act(() => {
      result.current.handleItemClick({ id: 'm1', title: 'Inception', posterUrl: '', type: 'vod' });
    });

    expect(usePlayerStore.getState().activeStream).toMatchObject({ startPosition: 543 });
  });

  it('enables source when enableSourceOnOpen is true', () => {
    useSourceStore.setState({
      profiles: [
        {
          id: 'src-1',
          name: 'Provider 1',
          kind: 'm3u',
          locationType: 'remote',
          locationLabel: 'https://example.com',
          refreshIntervalMinutes: 1440,
          lastRefreshAt: Date.now(),
          entryCount: 10,
          liveCount: 5,
          vodCount: 5,
          seriesCount: 0,
          hasEpg: false,
        },
      ],
      enabledSourceIds: [],
    });

    const { result } = renderHook(() => useMediaDetailState({ enableSourceOnOpen: true }));
    const itemWithSource: MediaItem = {
      id: 'm1',
      title: 'Movie',
      posterUrl: '',
      type: 'vod',
      sourceId: 'src-1',
    };

    act(() => {
      result.current.handleItemClick(itemWithSource);
    });

    expect(useSourceStore.getState().enabledSourceIds.includes('src-1')).toBe(true);
  });
});

describe('MediaDetailsDialogs component', () => {
  it('renders movie modal when selectedMovie is provided and handles close', async () => {
    const user = userEvent.setup();
    const handleCloseMovie = vi.fn();
    const movieItem: MediaItem = { id: 'm1', title: 'Interstellar', posterUrl: '', type: 'vod' };

    render(<MediaDetailsDialogs selectedMovie={movieItem} onCloseMovie={handleCloseMovie} />);

    expect(await screen.findByTestId('mock-movie-modal')).toBeTruthy();
    expect(screen.getByText('Interstellar')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Close Movie' }));
    expect(handleCloseMovie).toHaveBeenCalledTimes(1);
  });

  it('renders series modal when selectedSeries is provided and handles close', async () => {
    const user = userEvent.setup();
    const handleCloseSeries = vi.fn();
    const seriesItem: MediaItem = { id: 's1', title: 'Severance', posterUrl: '', type: 'series' };

    render(<MediaDetailsDialogs selectedSeries={seriesItem} onCloseSeries={handleCloseSeries} />);

    expect(await screen.findByTestId('mock-series-modal')).toBeTruthy();
    expect(screen.getByText('Severance')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Close Series' }));
    expect(handleCloseSeries).toHaveBeenCalledTimes(1);
  });

  it('forwards stored season and episode context into the series details', async () => {
    const seriesItem: MediaItem = {
      id: 's1',
      title: 'Severance',
      posterUrl: '',
      type: 'series',
      seasonNum: '2',
      episodeNum: 5,
    };

    render(<MediaDetailsDialogs selectedSeries={seriesItem} />);

    expect((await screen.findByTestId('mock-series-context')).textContent).toBe('2:5');
  });

  describe('opening a Continue Watching entry', () => {
    const entry = {
      id: 'xtream-a:vod:100',
      sourceItemId: '100',
      sourceId: 'xtream-a',
      title: 'Inception',
      posterUrl: 'old',
      type: 'vod' as const,
      progressPercentage: 40,
      lastWatchedAt: 1,
      currentTime: 400,
      duration: 1000,
    };

    beforeEach(() => current.findCurrentHistoryItem.mockReset());

    it('opens the title under its new id and moves the entry there', async () => {
      useLibraryStore.setState({ history: [entry] });
      current.findCurrentHistoryItem.mockResolvedValue({
        ...entry,
        id: 'xtream-a:vod:555',
        sourceItemId: '555',
        posterUrl: 'new',
        containerExtension: 'mkv',
      });
      const { result } = renderHook(() => useMediaDetailState());

      await act(async () => result.current.handleHistoryItemClick(entry));

      expect(result.current.selectedMovie).toMatchObject({
        id: 'xtream-a:vod:555',
        sourceItemId: '555',
        posterUrl: 'new',
        containerExtension: 'mkv',
      });
      expect(useLibraryStore.getState().history).toEqual([
        expect.objectContaining({ id: 'xtream-a:vod:555', sourceItemId: '555', currentTime: 400 }),
      ]);
    });

    it('opens a series under its new id at the episode it left off at', async () => {
      const series = { ...entry, id: 'xtream-a:series:7', type: 'series' as const, seasonNum: 2 };
      current.findCurrentHistoryItem.mockResolvedValue({
        ...series,
        id: 'xtream-a:series:9',
        sourceItemId: '9',
      });
      const { result } = renderHook(() => useMediaDetailState());

      await act(async () =>
        result.current.handleHistoryItemClick(series, { seasonNumber: 2, episodeNumber: 3 }),
      );

      expect(result.current.selectedSeries).toMatchObject({
        id: 'xtream-a:series:9',
        seriesId: 'xtream-a:series:9',
        seriesSourceItemId: '9',
        seasonNum: 2,
        episodeNum: 3,
      });
    });

    it('opens the entry as it is when the title has not moved or cannot be found', async () => {
      useLibraryStore.setState({ history: [entry] });
      const { result } = renderHook(() => useMediaDetailState());

      current.findCurrentHistoryItem.mockResolvedValue({ ...entry });
      await act(async () => result.current.handleHistoryItemClick(entry));
      expect(result.current.selectedMovie).toBe(entry);

      current.findCurrentHistoryItem.mockResolvedValue(null);
      act(() => result.current.handleCloseMovie());
      await act(async () => result.current.handleHistoryItemClick(entry));
      expect(result.current.selectedMovie).toBe(entry);
      expect(useLibraryStore.getState().history).toEqual([entry]);
    });
  });
});

// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  mpvSetProperty: vi.fn(),
  mpvSetVolume: vi.fn(),
  mpvStart: vi.fn(),
  mpvStop: vi.fn(),
}));
const desktop = vi.hoisted(() => ({ isDesktop: vi.fn(() => true), onMpvEvent: vi.fn() }));
const debug = vi.hoisted(() => ({
  debugLog: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const notifications = vi.hoisted(() => ({
  notify: { warning: vi.fn(), info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/platform/desktop', () => ({ desktopApi: desktop }));
vi.mock('@/platform/tauri', () => ({ tauriApi: native }));
vi.mock('@/modules/playback/components/aspect', () => ({
  applyAspectRatio: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/modules/playback/components/imageSettings', () => ({
  applyImageAdjustments: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/modules/playback/components/fullscreen', () => ({
  setPlayerFullscreen: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/modules/diagnostics/store/useDebugStore', () => debug);
vi.mock('@/shared/notifications/useNotificationStore', () => notifications);

import { useMpvSession } from '@/modules/playback/components/useMpvSession';
import { resetPlayerVolume, setPlayerVolume } from '@/modules/playback/components/playerVolume';
import { setPlayerFullscreen } from '@/modules/playback/components/fullscreen';
import { usePlayerStore } from '@/modules/playback/store/usePlayerStore';
import { useSettingsStore } from '@/modules/settings/store/useSettingsStore';

let eventHandler:
  ((event: { type: string; name?: string; data?: unknown; sessionId?: string }) => void) | null =
  null;
const unlisten = vi.fn();

const stream = {
  id: 'movie-1',
  title: 'Movie',
  type: 'vod' as const,
  streamUrl: 'https://primary.test/movie.mp4',
  startPosition: 42,
  fallbacks: [{ streamUrl: 'https://backup.test/movie.mp4' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  native.mpvStart.mockResolvedValue(undefined);
  native.mpvStop.mockResolvedValue(undefined);
  native.mpvSetProperty.mockResolvedValue(undefined);
  desktop.onMpvEvent.mockImplementation(async (handler: typeof eventHandler) => {
    eventHandler = handler;
    return unlisten;
  });
  eventHandler = null;
  usePlayerStore.getState().closePlayer();
  useSettingsStore.getState().resetSettings();
  resetPlayerVolume();
});

describe('native MPV session lifecycle', () => {
  it('starts only after the event listener is installed and passes the session settings', async () => {
    act(() => usePlayerStore.getState().playStream(stream));
    const { unmount } = renderHook(() => useMpvSession());

    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));
    expect(eventHandler).not.toBeNull();
    expect(native.mpvStart).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: usePlayerStore.getState().sessionId,
        url: stream.streamUrl,
        startPosition: 42,
        hwdec: 'auto-safe',
        cacheSecs: 30,
      }),
    );

    act(() =>
      eventHandler?.({
        type: 'property-change',
        name: 'vo-configured',
        data: true,
        sessionId: 'stale',
      }),
    );
    expect(usePlayerStore.getState().isVideoReady).toBe(false);
    act(() =>
      eventHandler?.({
        type: 'property-change',
        name: 'vo-configured',
        data: true,
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );
    expect(usePlayerStore.getState().isVideoReady).toBe(true);

    unmount();
    await waitFor(() => expect(native.mpvStop).toHaveBeenCalledTimes(1));
    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it('switching to a new episode does not exit fullscreen or stop mpv from the frontend', async () => {
    act(() => usePlayerStore.getState().playStream(stream));
    const { unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    const nextEpisode = { ...stream, id: 'episode-2', streamUrl: 'https://primary.test/ep2.mp4' };
    act(() => usePlayerStore.getState().playStream(nextEpisode));

    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(2));
    expect(native.mpvStop).not.toHaveBeenCalled();
    expect(setPlayerFullscreen).not.toHaveBeenCalled();

    unmount();
    await waitFor(() => expect(native.mpvStop).toHaveBeenCalledTimes(1));
    expect(setPlayerFullscreen).toHaveBeenCalledWith(false);
  });

  it('switches to the next fallback after a confirmed end-file error', async () => {
    native.mpvStart.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
    act(() => usePlayerStore.getState().playStream(stream));
    const { unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    act(() =>
      eventHandler?.({
        type: 'end-file',
        data: { reason: 'error', errorCode: -1 },
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(2));
    expect(native.mpvStart.mock.calls[1]![0]).toMatchObject({
      url: 'https://backup.test/movie.mp4',
      startPosition: 42,
    });
    expect(notifications.notify.warning).toHaveBeenCalledWith(
      'Trying Alternate Source',
      expect.any(String),
      undefined,
      undefined,
      'playback',
    );

    unmount();
  });

  it('uses a newly reduced failover budget instead of a stale settings closure', async () => {
    useSettingsStore.getState().updateSetting('maxStreamFailovers', 0);
    act(() => usePlayerStore.getState().playStream(stream));
    const { unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    act(() => useSettingsStore.getState().updateSetting('maxStreamFailovers', 1));
    act(() =>
      eventHandler?.({
        type: 'end-file',
        data: { reason: 'error' },
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(2));

    unmount();
  });

  it('exposes the exact mpv error when no fallback remains', async () => {
    act(() => usePlayerStore.getState().playStream({ ...stream, fallbacks: [] }));
    const { result, unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    act(() =>
      eventHandler?.({
        type: 'end-file',
        data: { reason: 'error', errorCode: -5, errorMessage: 'HTTP 403 Forbidden' },
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );

    expect(result.current.errorMessage).toBe('mpv error -5: HTTP 403 Forbidden');
    unmount();
  });

  it('surfaces an offline YouTube channel instead of mpv format error -17', async () => {
    act(() =>
      usePlayerStore.getState().playStream({
        ...stream,
        streamUrl: 'https://www.youtube.com/user/encuentro/live',
        fallbacks: [],
      }),
    );
    const { result, unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));
    const sessionId = usePlayerStore.getState().sessionId!;

    act(() =>
      eventHandler?.({
        type: 'log-message',
        data: {
          prefix: 'ytdl_hook',
          level: 'error',
          text: 'ERROR: [youtube:tab] encuentro: The channel is not currently live',
        },
        sessionId,
      }),
    );
    act(() =>
      eventHandler?.({
        type: 'log-message',
        data: {
          prefix: 'ytdl_hook',
          level: 'error',
          text: 'youtube-dl failed: unexpected error occurred',
        },
        sessionId,
      }),
    );
    act(() =>
      eventHandler?.({
        type: 'end-file',
        data: { reason: 'error', errorCode: -17, errorMessage: 'unrecognized file format' },
        sessionId,
      }),
    );

    expect(result.current.errorMessage).toBe('This channel is not currently live.');
    unmount();
  });

  it('retains every technical failure when the primary and fallback both fail', async () => {
    act(() => usePlayerStore.getState().playStream(stream));
    const { result, unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    act(() =>
      eventHandler?.({
        type: 'end-file',
        data: { reason: 'error', errorCode: -5, errorMessage: 'Primary returned HTTP 503' },
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(2));

    act(() =>
      eventHandler?.({
        type: 'end-file',
        data: { reason: 'error', errorCode: -6, errorMessage: 'Fallback returned HTTP 404' },
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );

    expect(result.current.errorMessage).toBe(
      'mpv error -5: Primary returned HTTP 503\nmpv error -6: Fallback returned HTTP 404',
    );
    unmount();
  });

  it('reconnects a live channel that mpv reports as ended', async () => {
    const live = {
      id: 'live-1',
      title: 'News',
      type: 'live' as const,
      streamUrl: 'https://provider.test/live/news.m3u8',
    };
    act(() => usePlayerStore.getState().playStream(live));
    const { result, unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    const endStream = () =>
      act(() =>
        eventHandler?.({
          type: 'property-change',
          name: 'eof-reached',
          data: true,
          sessionId: usePlayerStore.getState().sessionId!,
        }),
      );

    endStream();
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(2));
    expect(native.mpvStart.mock.calls[1]![0]).toMatchObject({
      url: 'https://provider.test/live/news.m3u8',
      startPosition: 0,
    });
    expect(result.current.errorMessage).toBeNull();

    endStream();
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(3));
    endStream();
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(4));
    endStream();
    await waitFor(() =>
      expect(result.current.errorMessage).toBe(
        'The live stream ended and did not resume after 3 reconnect attempts.',
      ),
    );
    expect(native.mpvStart).toHaveBeenCalledTimes(4);
    unmount();
  });

  it('leaves an ended movie alone', async () => {
    act(() => usePlayerStore.getState().playStream(stream));
    const { unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));

    act(() =>
      eventHandler?.({
        type: 'property-change',
        name: 'eof-reached',
        data: true,
        sessionId: usePlayerStore.getState().sessionId!,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(native.mpvStart).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('keeps the volume the player moved to while mpv reports earlier steps', async () => {
    const pending: Array<() => void> = [];
    native.mpvSetVolume.mockImplementation(
      () => new Promise<void>((resolve) => pending.push(resolve)),
    );
    act(() => usePlayerStore.getState().playStream(stream));
    const { unmount } = renderHook(() => useMpvSession());
    await waitFor(() => expect(native.mpvStart).toHaveBeenCalledTimes(1));
    const report = (volume: number) =>
      act(() =>
        eventHandler?.({
          type: 'property-change',
          name: 'volume',
          data: volume,
          sessionId: usePlayerStore.getState().sessionId!,
        }),
      );

    act(() => {
      void setPlayerVolume(95);
      void setPlayerVolume(90);
    });
    report(95);
    expect(usePlayerStore.getState().volume).toBe(90);
    expect(useSettingsStore.getState().rememberedVolume).not.toBe(95);

    await act(async () => pending.shift()!());
    await act(async () => pending.shift()!());
    report(90);
    expect(usePlayerStore.getState().volume).toBe(90);
    expect(useSettingsStore.getState().rememberedVolume).toBe(90);

    report(30);
    expect(usePlayerStore.getState().volume).toBe(30);
    unmount();
  });
});

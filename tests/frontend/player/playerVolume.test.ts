import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ mpvSetVolume: vi.fn() }));
vi.mock('@/platform/tauri', () => ({ tauriApi: native }));

import {
  acceptMpvVolume,
  resetPlayerVolume,
  setPlayerVolume,
} from '@/modules/playback/components/playerVolume';
import { usePlayerStore } from '@/modules/playback/store/usePlayerStore';

/** Each mpv_set_volume call waits until the test lets it finish. */
function holdCalls() {
  const pending: Array<{ resolve: () => void; reject: (error: unknown) => void }> = [];
  native.mpvSetVolume.mockImplementation(
    () => new Promise<void>((resolve, reject) => pending.push({ resolve, reject })),
  );
  return pending;
}

const sent = () => native.mpvSetVolume.mock.calls.map((call) => call[0]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  resetPlayerVolume();
  usePlayerStore.getState().closePlayer();
  usePlayerStore.setState({ volume: 100, isMuted: false });
});

afterEach(() => {
  resetPlayerVolume();
  vi.useRealTimers();
});

describe('player volume', () => {
  it('shows a new volume before mpv has taken it', () => {
    holdCalls();
    void setPlayerVolume(95);
    expect(usePlayerStore.getState()).toMatchObject({ volume: 95, isMuted: false });
    void setPlayerVolume(0);
    expect(usePlayerStore.getState()).toMatchObject({ volume: 0, isMuted: true });
  });

  it('clamps to the 0-100 range', () => {
    holdCalls();
    void setPlayerVolume(140);
    expect(usePlayerStore.getState().volume).toBe(100);
    void setPlayerVolume(-5);
    expect(usePlayerStore.getState().volume).toBe(0);
  });

  it('sends one change at a time and collapses the backlog into the newest value', async () => {
    const pending = holdCalls();
    const first = setPlayerVolume(95);
    const second = setPlayerVolume(90);
    const third = setPlayerVolume(85);
    expect(sent()).toEqual([95]);

    pending.shift()!.resolve();
    await first;
    await vi.waitFor(() => expect(sent()).toEqual([95, 85]));

    pending.shift()!.resolve();
    await expect(Promise.all([second, third])).resolves.toEqual([undefined, undefined]);
    expect(sent()).toEqual([95, 85]);
  });

  it('ignores mpv reports of steps the player has moved past', async () => {
    const pending = holdCalls();
    void setPlayerVolume(95);
    void setPlayerVolume(90);

    expect(acceptMpvVolume(100)).toBe(false);
    pending.shift()!.resolve();
    await vi.waitFor(() => expect(sent()).toEqual([95, 90]));
    expect(acceptMpvVolume(95)).toBe(false);
    pending.shift()!.resolve();
    await vi.advanceTimersByTimeAsync(0);

    // mpv catches up: from here on its reports count again.
    expect(acceptMpvVolume(90)).toBe(true);
    expect(acceptMpvVolume(70)).toBe(true);
  });

  it('stops waiting for a report that never comes', async () => {
    native.mpvSetVolume.mockResolvedValue(undefined);
    await setPlayerVolume(50);
    expect(acceptMpvVolume(60)).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(acceptMpvVolume(60)).toBe(true);
  });

  it('accepts every report when nothing is pending', () => {
    expect(acceptMpvVolume(42)).toBe(true);
    expect(acceptMpvVolume(0)).toBe(true);
  });

  it('rejects and falls back to the volume mpv still plays at when mpv refuses', async () => {
    expect(acceptMpvVolume(80)).toBe(true);
    const failure = new Error('MPV not running');
    native.mpvSetVolume.mockRejectedValueOnce(failure);

    await expect(setPlayerVolume(60)).rejects.toBe(failure);
    expect(usePlayerStore.getState()).toMatchObject({ volume: 80, isMuted: false });
    expect(acceptMpvVolume(75)).toBe(true);
  });

  it('keeps a newer value when an older one fails', async () => {
    const pending = holdCalls();
    const older = setPlayerVolume(60);
    const newer = setPlayerVolume(40);
    pending.shift()!.reject(new Error('busy'));
    await expect(older).rejects.toThrow('busy');
    expect(usePlayerStore.getState().volume).toBe(40);
    await vi.waitFor(() => expect(sent()).toEqual([60, 40]));
    pending.shift()!.resolve();
    await expect(newer).resolves.toBeUndefined();
  });
});

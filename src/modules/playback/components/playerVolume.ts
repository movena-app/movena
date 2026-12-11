import { tauriApi } from '@/platform/tauri';
import { usePlayerStore } from '../store/usePlayerStore';

/**
 * How long after the last volume change mpv's reports of earlier steps are
 * still expected to arrive.
 */
const ECHO_GRACE_MS = 1000;

interface Waiter {
  resolve: () => void;
  reject: (error: unknown) => void;
}

let sending = false;
let queued: number | null = null;
let queuedWaiters: Waiter[] = [];
/** The volume the player shows while mpv catches up with it. */
let shown: number | null = null;
/** The last volume mpv reported that the player accepted. */
let confirmed: number | null = null;
let graceTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Sets the player volume. The player shows the new value at once, so the
 * next key press steps from it rather than from whatever mpv last reported.
 * mpv applies one change at a time: `mpv_set_volume` blocks until mpv takes
 * it, and on macOS that can take long enough for held or repeated keys to
 * queue up a backlog of calls. Changes made while one is on its way collapse
 * into the newest value.
 *
 * Resolves once mpv has this value or a newer one; rejects if mpv refused it.
 */
export function setPlayerVolume(volume: number): Promise<void> {
  const value = Math.max(0, Math.min(100, volume));
  shown = value;
  clearTimeout(graceTimer);
  graceTimer = undefined;
  usePlayerStore.setState({ volume: value, isMuted: value === 0 });
  queued = value;
  const done = new Promise<void>((resolve, reject) => queuedWaiters.push({ resolve, reject }));
  if (!sending) void sendQueued();
  return done;
}

async function sendQueued(): Promise<void> {
  sending = true;
  while (queued !== null) {
    const value = queued;
    const waiters = queuedWaiters;
    queued = null;
    queuedWaiters = [];
    try {
      await tauriApi.mpvSetVolume(value);
      waiters.forEach((waiter) => waiter.resolve());
    } catch (error) {
      if (queued === null) {
        // Nothing newer is coming: show what mpv still plays at.
        shown = null;
        if (confirmed !== null) {
          usePlayerStore.setState({ volume: confirmed, isMuted: confirmed === 0 });
        }
      }
      waiters.forEach((waiter) => waiter.reject(error));
    }
  }
  sending = false;
  if (shown !== null) {
    graceTimer = setTimeout(() => {
      shown = null;
      graceTimer = undefined;
    }, ECHO_GRACE_MS);
  }
}

/**
 * Whether a volume mpv reports should reach the player. mpv reports every
 * step it applies, in order, after the player has already moved on; taking
 * those reports would make the volume jump back and let the next key press
 * step from an old value.
 */
export function acceptMpvVolume(value: number): boolean {
  if (shown !== null && value !== shown) return false;
  confirmed = value;
  if (shown !== null && !sending) {
    shown = null;
    clearTimeout(graceTimer);
    graceTimer = undefined;
  }
  return true;
}

/** Forgets pending state; for tests. */
export function resetPlayerVolume(): void {
  sending = false;
  queued = null;
  queuedWaiters = [];
  shown = null;
  confirmed = null;
  clearTimeout(graceTimer);
  graceTimer = undefined;
}

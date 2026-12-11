import { tauriApi } from '@/platform/tauri';
import { useSettingsStore } from '@/modules/settings/public/store/useSettingsStore';

const TMDB_CREDENTIAL_ID = 'tmdb-api-key';
export async function storeTmdbApiKey(apiKey: string): Promise<void> {
  const value = apiKey.trim();
  if (value) await tauriApi.sourceSecretStore(TMDB_CREDENTIAL_ID, value);
  else await tauriApi.sourceSecretDelete(TMDB_CREDENTIAL_ID);
}

export async function loadTmdbApiKey(): Promise<string | null> {
  return tauriApi.sourceSecretLoad(TMDB_CREDENTIAL_ID);
}

export async function deleteTmdbApiKey(): Promise<void> {
  await tauriApi.sourceSecretDelete(TMDB_CREDENTIAL_ID);
  useSettingsStore.getState().updateSetting('tmdbApiKey', '');
}

/**
 * Moves a key written by versions <= 0.1.23 from persisted Zustand state into
 * the OS vault, then rewrites persisted settings through `partialize` so the
 * plaintext copy disappears from localStorage.
 */
export async function initializeTmdbApiKey(): Promise<void> {
  const legacyKey = useSettingsStore.getState().tmdbApiKey.trim();
  let storedKey = await loadTmdbApiKey();
  if (!storedKey && legacyKey) {
    await storeTmdbApiKey(legacyKey);
    storedKey = legacyKey;
  }
  useSettingsStore.getState().updateSetting('tmdbApiKey', storedKey ?? '');
}

const SAVE_DELAY_MS = 400;

/**
 * Writes every change of the key to the OS vault, shortly after typing stops.
 * The key is never in persisted settings, so a change that only lived in the
 * store was gone after the next restart; saving on blur missed every way of
 * leaving the field that does not blur it, such as closing settings with a
 * key still focused. Writes run one after another so an older value can never
 * land after a newer one. Call once the stored key is loaded.
 */
export function persistTmdbApiKeyChanges(onError: (error: unknown) => void): () => void {
  let saved = useSettingsStore.getState().tmdbApiKey.trim();
  let pending: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writes: Promise<void> = Promise.resolve();

  const save = () => {
    timer = undefined;
    if (pending === null) return;
    const value = pending;
    pending = null;
    saved = value;
    writes = writes.then(() => storeTmdbApiKey(value)).catch(onError);
  };

  const unsubscribe = useSettingsStore.subscribe((state, previous) => {
    if (state.tmdbApiKey === previous.tmdbApiKey) return;
    const value = state.tmdbApiKey.trim();
    clearTimeout(timer);
    timer = undefined;
    pending = value === saved ? null : value;
    if (pending !== null) timer = setTimeout(save, SAVE_DELAY_MS);
  });

  return () => {
    unsubscribe();
    clearTimeout(timer);
    save();
  };
}

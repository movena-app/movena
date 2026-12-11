// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotificationStore } from '@/shared/notifications/useNotificationStore';
import { LibraryMetadataSettingsSection } from '@/modules/settings/components/LibraryMetadataSettingsSection';
import { useSettingsStore } from '@/modules/settings/store/useSettingsStore';

beforeEach(() => {
  localStorage.clear();
  useSettingsStore.getState().resetSettings();
  useSettingsStore.setState({
    tmdbApiKey: 'test-key',
    tmdbEnabled: true,
    streamFoldingEnabled: true,
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('library and metadata settings', () => {
  it('toggles stream folding and tmdb enrichment', () => {
    render(<LibraryMetadataSettingsSection />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Enable live stream folding' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Enable TMDB enrichment' }));

    expect(useSettingsStore.getState().streamFoldingEnabled).toBe(false);
    expect(useSettingsStore.getState().tmdbEnabled).toBe(false);
  });

  it('toggles quality and format badges', () => {
    render(<LibraryMetadataSettingsSection />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show quality and format badges' }));

    expect(useSettingsStore.getState().badgeVisibility.resolution).toBe(false);
    expect(useSettingsStore.getState().badgeVisibility.fps).toBe(false);
    expect(useSettingsStore.getState().badgeVisibility.audio).toBe(false);
    expect(useSettingsStore.getState().badgeVisibility.edition).toBe(false);
  });

  it('disables subordinate controls when TMDB is turned off', () => {
    useSettingsStore.setState({ tmdbEnabled: false });
    render(<LibraryMetadataSettingsSection />);

    expect(
      screen.getByRole('checkbox', { name: 'Include adult TMDB results' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'TMDB metadata language' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'TMDB poster quality' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('tests the TMDB key and reports what TMDB answered', async () => {
    useNotificationStore.setState({ notifications: [] });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<LibraryMetadataSettingsSection />);
    const button = screen.getByRole('button', { name: 'Test Key' });

    await user.click(button);
    await waitFor(() =>
      expect(useNotificationStore.getState().notifications[0]).toMatchObject({
        type: 'success',
        title: 'TMDB Key Works',
      }),
    );
    expect(new URL(fetchMock.mock.calls[0]![0].toString()).searchParams.get('api_key')).toBe(
      'test-key',
    );

    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    await user.click(button);
    await waitFor(() =>
      expect(
        useNotificationStore
          .getState()
          .notifications.some(
            (notification) =>
              notification.type === 'error' && notification.title === 'TMDB Key Rejected',
          ),
      ).toBe(true),
    );
  });

  it('disables the key test without a key or with TMDB off', () => {
    useSettingsStore.setState({ tmdbApiKey: '  ' });
    const { unmount } = render(<LibraryMetadataSettingsSection />);
    expect(screen.getByRole('button', { name: 'Test Key' }).hasAttribute('disabled')).toBe(true);
    unmount();

    useSettingsStore.setState({ tmdbApiKey: 'test-key', tmdbEnabled: false });
    render(<LibraryMetadataSettingsSection />);
    expect(screen.getByRole('button', { name: 'Test Key' }).hasAttribute('disabled')).toBe(true);
  });
});

import { useState } from 'react';
import { VirtualizedGrid } from '@/modules/catalog/public/components/VirtualizedGrid';
import { useLibraryStore } from '../store/useLibraryStore';
import { historyCardSubtitle } from '@/shared/lib/time';
import { CatalogViewToggle } from '@/modules/catalog/public/components/CatalogViewToggle';
import { History, Trash2 } from 'lucide-react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { HeaderSearch } from '@/modules/search/public/components/HeaderSearch';
import styles from '@/app/shell/AppLayout.module.css';
import pageStyles from './ContinueWatchingPage.module.css';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { CatalogPageHeader } from '@/modules/catalog/public/components/CatalogPageHeader';
import { MediaDetailsDialogs } from '@/modules/catalog/public/details/MediaDetailsDialogs';
import { useMediaDetailState } from '@/modules/catalog/public/hooks/useMediaDetailsState';
import { useI18n } from '@/shared/i18n/i18n';
import { useSeriesList, useVodStreams } from '@/modules/catalog/public/data/useCatalog';

export function ContinueWatchingPage() {
  const { t, tn, number, language } = useI18n();
  const history = useLibraryStore((state) => state.history);
  const clearHistory = useLibraryStore((state) => state.clearHistory);

  const [isClearDialogOpen, setIsClearDialogOpen] = useState(false);

  const {
    selectedMovie,
    selectedSeries,
    handleCloseMovie,
    handleCloseSeries,
    handleItemClick,
    handleHistoryItemClick,
  } = useMediaDetailState({ enableSourceOnOpen: true });

  // Loaded ahead of a click so opening an entry can check it against the
  // provider's current catalogue without waiting for it.
  useVodStreams({ enabled: history.some((entry) => entry.type === 'vod') });
  useSeriesList({ enabled: history.some((entry) => entry.type === 'series') });

  // Sort by most recently watched
  const sortedHistory = [...history].sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);

  return (
    <>
      <div className={styles.page}>
        <CatalogPageHeader
          title="Continue Watching"
          meta={tn('{count} item to resume', '{count} items to resume', sortedHistory.length, {
            count: number(sortedHistory.length),
          })}
          actions={
            <>
              <HeaderSearch onItemClick={handleItemClick} />
              {sortedHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsClearDialogOpen(true)}
                  className={pageStyles.clearButton}
                  aria-label={t('Clear all watch history')}
                >
                  <Trash2 size={14} />
                  <span>{t('Clear History')}</span>
                </button>
              )}
              <CatalogViewToggle />
            </>
          }
        />

        {sortedHistory.length === 0 ? (
          <EmptyState
            icon={History}
            title="No Watch History"
            description="Streams you start watching will automatically show up here so you can pick up right where you left off."
          />
        ) : (
          <div className={styles.catalogContent}>
            <VirtualizedGrid
              items={sortedHistory.map((h) => ({
                ...h,
                progress: h.progressPercentage ? h.progressPercentage / 100 : undefined,
                // Time left rather than a percentage: it answers the question
                // you actually have before pressing play.
                subtitle: historyCardSubtitle(h, language),
              }))}
              showTypeInList={false}
              onItemClick={(item) => void handleHistoryItemClick(item)}
            />
          </div>
        )}
      </div>

      <MediaDetailsDialogs
        selectedMovie={selectedMovie}
        selectedSeries={selectedSeries}
        onCloseMovie={handleCloseMovie}
        onCloseSeries={handleCloseSeries}
      />

      {isClearDialogOpen && (
        <ConfirmDialog
          title="Clear Watch History?"
          description="This removes every Continue Watching entry. Favorites and collections are not affected."
          confirmLabel="Clear History"
          danger
          onCancel={() => setIsClearDialogOpen(false)}
          onConfirm={() => {
            clearHistory();
            setIsClearDialogOpen(false);
          }}
        />
      )}
    </>
  );
}

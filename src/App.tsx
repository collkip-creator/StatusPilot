import { useEffect, useMemo, useState } from 'react';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { MediaLibraryView } from './components/MediaLibraryView';
import { MediaUploadModal } from './components/MediaUploadModal';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PublishingQueueView } from './components/PublishingQueueView';
import { ReportsView } from './components/ReportsView';
import { ScheduleAndRulesView } from './components/ScheduleAndRulesView';
import { SettingsView } from './components/SettingsView';
import { WhatsAppShareModal } from './components/WhatsAppShareModal';
import { useStatusPilotStore } from './hooks/useStatusPilotStore';
import { NavSection, PublishingQueueItem } from './types/statuspilot';

export default function App() {
  const store = useStatusPilotStore();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadDefaultFolderId, setUploadDefaultFolderId] = useState<string | null>(null);
  const [triggerCreateFolder, setTriggerCreateFolder] = useState(false);
  const [shareTargetQueueItem, setShareTargetQueueItem] =
    useState<PublishingQueueItem | null>(null);
  const [forceWizard, setForceWizard] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const handleDirectLaunchEvent = (event: Event) => {
      const custom = event as CustomEvent<{ queueItemId?: string }>;
      const qId = custom.detail?.queueItemId;
      if (!qId || !store.snapshot) return;
      const match = store.snapshot.queue.find((q) => q.id === qId);
      if (match) {
        setActiveSection('queue');
        setShareTargetQueueItem(match);
      }
    };
    window.addEventListener('statuspilot:direct-launch', handleDirectLaunchEvent);
    return () => {
      window.removeEventListener('statuspilot:direct-launch', handleDirectLaunchEvent);
    };
  }, [store.snapshot]);

  const todayQueue = useMemo(() => {
    if (!store.snapshot) return [];
    return store.snapshot.queue
      .filter((q) => q.scheduledDateKey === store.currentDateKey)
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  }, [store.snapshot, store.currentDateKey]);

  const pendingQueueCount = useMemo(
    () =>
      todayQueue.filter(
        (q) =>
          q.status === 'ready' ||
          q.status === 'scheduled' ||
          q.status === 'waiting' ||
          q.status === 'opened_in_whatsapp',
      ).length,
    [todayQueue],
  );

  if (store.loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="h-5 w-36 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-4 w-2/3 bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (store.error || !store.snapshot) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md bg-white border border-red-200 rounded-2xl p-6 space-y-3">
          <h1 className="font-display text-base font-semibold text-slate-900">
            Local Database Error
          </h1>
          <p className="text-sm text-red-700">
            {store.error || 'Unable to initialize StatusPilot local storage.'}
          </p>
          <button
            onClick={store.refreshFromDB}
            className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-medium"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { snapshot } = store;

  if (!snapshot.userProfile.onboardingComplete || forceWizard) {
    return (
      <OnboardingWizard
        onComplete={async (params) => {
          await store.completeOnboarding(params);
          setForceWizard(false);
          setActiveSection('dashboard');
        }}
        onSkip={async () => {
          await store.updateUserProfile((u) => ({ ...u, onboardingComplete: true }));
          setForceWizard(false);
        }}
      />
    );
  }

  const openUploadModal = (folderId: string | null = null) => {
    setUploadDefaultFolderId(folderId);
    setUploadModalOpen(true);
  };

  const activeShareQueueItem = shareTargetQueueItem
    ? todayQueue.find((q) => q.id === shareTargetQueueItem.id) ?? shareTargetQueueItem
    : null;

  const activeShareMediaItem = activeShareQueueItem
    ? snapshot.mediaItems.find((m) => m.id === activeShareQueueItem.mediaItemId) ?? null
    : null;

  const activeShareFolder = activeShareQueueItem
    ? snapshot.folders.find((f) => f.id === activeShareQueueItem.folderId) ?? null
    : null;

  const sampleCount = snapshot.mediaItems.filter((m) => m.isSample).length;

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        businessName={snapshot.userProfile.businessName}
        pendingCount={pendingQueueCount}
        isOffline={isOffline}
        onQuickUpload={() => openUploadModal(null)}
      >
        {activeSection === 'dashboard' && (
          <DashboardView
            userProfile={snapshot.userProfile}
            folders={snapshot.folders}
            mediaItems={snapshot.mediaItems}
            associations={snapshot.associations}
            schedule={snapshot.schedule}
            todayQueue={todayQueue}
            thumbnails={store.thumbnails}
            effectiveNow={store.effectiveNow}
            currentDateKey={store.currentDateKey}
            queueWarnings={store.queueMeta.warnings}
            onNavigate={setActiveSection}
            onOpenUpload={() => openUploadModal(null)}
            onOpenCreateFolder={() => {
              setActiveSection('library');
              setTriggerCreateFolder(true);
            }}
            onStartTodaySchedule={async () => {
              const res = await store.regenerateTodayQueue();
              if (res) {
                store.notifyToast(`Generated ${res.items.length} scheduled item(s) for today.`);
              }
            }}
            onOpenShareModal={(qItem) => setShareTargetQueueItem(qItem)}
            onLoadSampleCatalog={store.importSampleData}
          />
        )}

        {activeSection === 'library' && (
          <MediaLibraryView
            folders={snapshot.folders}
            mediaItems={snapshot.mediaItems}
            associations={snapshot.associations}
            thumbnails={store.thumbnails}
            onOpenUpload={(folderId) => openUploadModal(folderId ?? null)}
            onCreateFolder={store.createFolder}
            onUpdateFolder={store.updateFolder}
            onReorderFolders={store.reorderFolders}
            onDeleteFolder={store.deleteFolder}
            onUpdateMediaItem={store.updateMediaItem}
            onRemoveMediaFromFolder={store.removeMediaFromFolder}
            onDeleteMediaPermanently={store.deleteMediaItemPermanently}
            onAnalyzeWithAI={store.analyzeMediaWithAI}
            showCreateFolderInitial={triggerCreateFolder}
            onDismissCreateFolderInitial={() => setTriggerCreateFolder(false)}
          />
        )}

        {activeSection === 'queue' && (
          <PublishingQueueView
            schedule={snapshot.schedule}
            todayQueue={todayQueue}
            mediaItems={snapshot.mediaItems}
            folders={snapshot.folders}
            thumbnails={store.thumbnails}
            effectiveNow={store.effectiveNow}
            currentDateKey={store.currentDateKey}
            queueWarnings={store.queueMeta.warnings}
            whatsappPreference={snapshot.userProfile.whatsappPreference}
            notificationPrefs={snapshot.userProfile.notificationPrefs}
            onRegenerateQueue={async () => {
              const res = await store.regenerateTodayQueue();
              if (res) {
                store.notifyToast(`Queue updated (${res.items.length} items today).`);
              }
            }}
            onUpdateSchedule={store.updateSchedule}
            onOpenShareModal={(item) => setShareTargetQueueItem(item)}
            onUpdateItemStatus={async (id, status, notes) => {
              await store.markQueueItemStatus(id, status, { notes });
            }}
            onReplaceItem={store.replaceQueueItem}
            onSimulateNextDay={store.advanceSimulatedDay}
          />
        )}

        {activeSection === 'schedule' && (
          <ScheduleAndRulesView
            userProfile={snapshot.userProfile}
            schedule={snapshot.schedule}
            folders={snapshot.folders}
            mediaItems={snapshot.mediaItems}
            campaigns={snapshot.campaigns}
            currentDateKey={store.currentDateKey}
            onUpdateUserProfile={store.updateUserProfile}
            onUpdateSchedule={store.updateSchedule}
            onUpdateFolder={store.updateFolder}
            onReorderFolders={store.reorderFolders}
            onUpsertCampaign={store.upsertCampaign}
            onDeleteCampaign={store.deleteCampaign}
            onRegenerateQueue={async () => {
              const res = await store.regenerateTodayQueue();
              if (res) {
                store.notifyToast(`Schedule applied. ${res.items.length} items queued today.`);
              }
            }}
          />
        )}

        {activeSection === 'reports' && (
          <ReportsView
            mediaItems={snapshot.mediaItems}
            folders={snapshot.folders}
            history={snapshot.history}
            todayQueue={todayQueue}
            effectiveNow={store.effectiveNow}
            onCorrectHistoryRecord={store.correctHistoryRecord}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsView
            userProfile={snapshot.userProfile}
            sampleCount={sampleCount}
            onUpdateUserProfile={store.updateUserProfile}
            onDeleteSampleData={store.deleteAllSampleItems}
            onResetAllData={store.resetAllData}
            onRestoreBackupJson={store.restoreBackupJson}
            onRunOnboardingAgain={() => setForceWizard(true)}
          />
        )}
      </AppShell>

      <MediaUploadModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        folders={snapshot.folders}
        defaultFolderId={uploadDefaultFolderId}
        onUploadFiles={store.uploadMediaFiles}
        onRetainDuplicate={store.retainDuplicateCandidate}
        onCompleteUpload={(addedCount) => {
          if (addedCount > 0) {
            store.notifyToast(`Added ${addedCount} media item(s) to your library.`);
            store.regenerateTodayQueue();
          }
        }}
      />

      <WhatsAppShareModal
        queueItem={activeShareQueueItem}
        mediaItem={activeShareMediaItem}
        folder={activeShareFolder}
        thumbnail={activeShareMediaItem ? store.thumbnails[activeShareMediaItem.id] : undefined}
        whatsappPreference={snapshot.userProfile.whatsappPreference}
        onClose={() => setShareTargetQueueItem(null)}
        onUpdateStatus={async (id, status, notes) => {
          await store.markQueueItemStatus(id, status, { notes });
          if (status === 'confirmed_published') {
            store.notifyToast('Publication confirmed and 24-hour expiry scheduled.');
          }
        }}
      />

      {/* Non-blocking Toast */}
      {store.toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 bg-[#0B192C] text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg border border-white/10 max-w-sm"
        >
          {store.toastMessage}
        </div>
      )}
    </>
  );
}

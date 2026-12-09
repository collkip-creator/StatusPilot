import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearAllBusinessData,
  createDefaultFolders,
  deleteCampaignRecord,
  deleteFolderRecord,
  deleteMediaItemRecord,
  getAllMediaBlobs,
  getMediaBlob,
  importMetadataBackup,
  loadAppSnapshot,
  saveAllHistory,
  saveAssociations,
  saveCampaign,
  saveFolder,
  saveFolders,
  saveHistoryRecord,
  saveMediaBlob,
  saveMediaItem,
  saveQueue,
  saveSchedule,
  saveUserProfile,
} from '../db/database';
import {
  generateDailyQueue,
  getDateKey,
  getEffectiveNow,
} from '../engine/rotationEngine';
import {
  AIAnalysisSuggestion,
  AppSnapshot,
  Campaign,
  Folder,
  MediaFolderAssociation,
  MediaItem,
  PublicationHistory,
  PublishingQueueItem,
  PublishingSchedule,
  QueueGenerationResult,
  QueueStatus,
  UserProfile,
} from '../types/statuspilot';
import { computeFileHash, generateThumbnail } from '../utils/media';
import {
  consumePendingAndroidLaunches,
  syncDirectLaunchNotifications,
  triggerStatusPilotNotification,
} from '../utils/notifications';
import { loadSampleCatalog } from '../utils/sampleCatalog';

export interface DuplicateCandidate {
  file: File;
  fileHash: string;
  thumbnailDataUrl: string;
  existingItem: MediaItem;
  targetFolderIds: string[];
}

export interface UploadResult {
  addedItems: MediaItem[];
  duplicates: DuplicateCandidate[];
}

export function useStatusPilotStore() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queueMeta, setQueueMeta] = useState<{
    warnings: string[];
    shortfallCount: number;
    redistributedSlots: number;
  }>({ warnings: [], shortfallCount: 0, redistributedSlots: 0 });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const notifyToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 4200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const refreshFromDB = useCallback(async () => {
    try {
      setLoading(true);
      const loaded = await loadAppSnapshot();
      const blobs = await getAllMediaBlobs();
      const thumbMap: Record<string, string> = {};
      for (const b of blobs) {
        if (b.thumbnailDataUrl) thumbMap[b.id] = b.thumbnailDataUrl;
      }
      setThumbnails(thumbMap);
      setSnapshot(loaded);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open local StatusPilot database.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshFromDB();
  }, [refreshFromDB]);

  // Keep native Android direct-launch notification alarms synced with today's queue
  useEffect(() => {
    if (!snapshot) return;
    const todayItems = snapshot.queue.filter(
      (q) => q.scheduledDateKey === getDateKey(getEffectiveNow(snapshot.schedule.simulatedDateOffsetDays)),
    );
    syncDirectLaunchNotifications({
      queue: todayItems,
      mediaItems: snapshot.mediaItems,
      preference: snapshot.userProfile.whatsappPreference,
      prefs: snapshot.userProfile.notificationPrefs,
    }).catch(() => {});
  }, [
    snapshot?.queue,
    snapshot?.mediaItems,
    snapshot?.userProfile.whatsappPreference,
    snapshot?.userProfile.notificationPrefs,
    snapshot?.schedule.simulatedDateOffsetDays,
  ]);

  const effectiveNow = useMemo(() => {
    return getEffectiveNow(snapshot?.schedule.simulatedDateOffsetDays ?? 0);
  }, [snapshot?.schedule.simulatedDateOffsetDays]);

  const currentDateKey = useMemo(() => getDateKey(effectiveNow), [effectiveNow]);

  const updateUserProfile = useCallback(
    async (updater: (prev: UserProfile) => UserProfile) => {
      if (!snapshot) return;
      const next = updater(snapshot.userProfile);
      await saveUserProfile(next);
      setSnapshot((prev) => (prev ? { ...prev, userProfile: next } : prev));
    },
    [snapshot],
  );

  const updateSchedule = useCallback(
    async (updater: (prev: PublishingSchedule) => PublishingSchedule) => {
      if (!snapshot) return;
      const next = updater(snapshot.schedule);
      await saveSchedule(next);
      setSnapshot((prev) => (prev ? { ...prev, schedule: next } : prev));
    },
    [snapshot],
  );

  const regenerateTodayQueue = useCallback(
    async (overrideSnapshot?: AppSnapshot): Promise<QueueGenerationResult | null> => {
      const target = overrideSnapshot ?? snapshot;
      if (!target) return null;

      const result = generateDailyQueue({
        userProfile: target.userProfile,
        folders: target.folders,
        mediaItems: target.mediaItems,
        associations: target.associations,
        schedule: target.schedule,
        campaigns: target.campaigns,
        existingQueue: target.queue,
      });

      const dateKey = getDateKey(getEffectiveNow(target.schedule.simulatedDateOffsetDays));
      const otherDaysQueue = target.queue.filter((q) => q.scheduledDateKey !== dateKey);
      const nextQueue = [...otherDaysQueue, ...result.items];

      await saveQueue(nextQueue);
      setSnapshot((prev) => (prev ? { ...prev, queue: nextQueue } : prev));
      setQueueMeta({
        warnings: result.warnings,
        shortfallCount: result.shortfallCount,
        redistributedSlots: result.redistributedSlots,
      });

      if (result.warnings.length > 0) {
        triggerStatusPilotNotification(
          'StatusPilot Queue Notice',
          result.warnings[0],
          target.userProfile.notificationPrefs,
          'emptyFolderAlert',
        );
      }

      return result;
    },
    [snapshot],
  );

  // Folder operations
  const createFolder = useCallback(
    async (params: {
      name: string;
      parentFolderId?: string | null;
      dailyAllocation?: number;
      alwaysEligible?: boolean;
    }): Promise<Folder | null> => {
      if (!snapshot) return null;
      const maxPriority = snapshot.folders.reduce((m, f) => Math.max(m, f.priority), 0);
      const folder: Folder = {
        id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: params.name.trim(),
        parentFolderId: params.parentFolderId ?? null,
        priority: maxPriority + 1,
        dailyAllocation: params.dailyAllocation ?? 2,
        isActive: true,
        alwaysEligible: params.alwaysEligible ?? false,
        createdAt: Date.now(),
      };
      await saveFolder(folder);
      const nextFolders = [...snapshot.folders, folder].sort((a, b) => a.priority - b.priority);
      setSnapshot((prev) => (prev ? { ...prev, folders: nextFolders } : prev));
      notifyToast(`Folder "${folder.name}" created.`);
      return folder;
    },
    [snapshot, notifyToast],
  );

  const updateFolder = useCallback(
    async (folder: Folder) => {
      if (!snapshot) return;
      await saveFolder(folder);
      const nextFolders = snapshot.folders
        .map((f) => (f.id === folder.id ? folder : f))
        .sort((a, b) => a.priority - b.priority);
      setSnapshot((prev) => (prev ? { ...prev, folders: nextFolders } : prev));
    },
    [snapshot],
  );

  const reorderFolders = useCallback(
    async (orderedFolderIds: string[]) => {
      if (!snapshot) return;
      const byId = new Map(snapshot.folders.map((f) => [f.id, f]));
      const updated: Folder[] = [];
      orderedFolderIds.forEach((id, idx) => {
        const f = byId.get(id);
        if (f) {
          updated.push({ ...f, priority: idx + 1 });
        }
      });
      // Append any remaining folders not in ordered list
      for (const f of snapshot.folders) {
        if (!orderedFolderIds.includes(f.id)) {
          updated.push({ ...f, priority: updated.length + 1 });
        }
      }
      await saveFolders(updated);
      setSnapshot((prev) => (prev ? { ...prev, folders: updated } : prev));
    },
    [snapshot],
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      if (!snapshot) return;
      await deleteFolderRecord(folderId);
      // Reparent child folders to null
      const nextFolders = snapshot.folders
        .filter((f) => f.id !== folderId)
        .map((f) => (f.parentFolderId === folderId ? { ...f, parentFolderId: null } : f))
        .map((f, idx) => ({ ...f, priority: idx + 1 }));
      await saveFolders(nextFolders);

      // Remove folder associations (never physically deletes media items!)
      const nextAssocs = snapshot.associations.filter((a) => a.folderId !== folderId);
      await saveAssociations(nextAssocs);

      setSnapshot((prev) =>
        prev ? { ...prev, folders: nextFolders, associations: nextAssocs } : prev,
      );
      notifyToast('Folder deleted. Media files remain safely in your library.');
    },
    [snapshot, notifyToast],
  );

  // Media upload & duplicate detection
  const uploadMediaFiles = useCallback(
    async (
      files: File[],
      targetFolderIds: string[],
      skipDuplicateCheck = false,
    ): Promise<UploadResult> => {
      if (!snapshot) return { addedItems: [], duplicates: [] };

      const existingHashes = new Map(snapshot.mediaItems.map((m) => [m.fileHash, m]));
      const addedItems: MediaItem[] = [];
      const duplicates: DuplicateCandidate[] = [];
      const nextAssociations = [...snapshot.associations];
      const nextThumbs: Record<string, string> = {};

      for (const file of files) {
        const isVideo = file.type.startsWith('video/');
        const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image';
        const fileHash = await computeFileHash(file);
        const thumbnailDataUrl = await generateThumbnail(file, mediaType);

        if (!skipDuplicateCheck && existingHashes.has(fileHash)) {
          duplicates.push({
            file,
            fileHash,
            thumbnailDataUrl,
            existingItem: existingHashes.get(fileHash)!,
            targetFolderIds,
          });
          continue;
        }

        const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const cleanBaseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();

        const item: MediaItem = {
          id,
          fileName: file.name,
          mimeType: file.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
          fileSize: file.size,
          fileHash,
          mediaType,
          name: cleanBaseName || 'Untitled Product',
          description: '',
          price: '',
          caption: '',
          tags: [],
          priority: 'normal',
          temporaryPriorityUntil: null,
          availabilityStatus: 'available',
          lastPublishedAt: null,
          publicationCount: 0,
          cooldownDays: snapshot.schedule.defaultCooldownDays,
          createdAt: Date.now(),
        };

        await saveMediaItem(item);
        await saveMediaBlob({ id, blob: file, thumbnailDataUrl });
        existingHashes.set(fileHash, item);
        addedItems.push(item);
        if (thumbnailDataUrl) nextThumbs[id] = thumbnailDataUrl;

        for (const folderId of targetFolderIds) {
          nextAssociations.push({
            id: `assoc-${id}-${folderId}`,
            mediaItemId: id,
            folderId,
          });
        }
      }

      if (addedItems.length > 0) {
        await saveAssociations(nextAssociations);
        setThumbnails((prev) => ({ ...prev, ...nextThumbs }));
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                mediaItems: [...addedItems, ...prev.mediaItems],
                associations: nextAssociations,
              }
            : prev,
        );
      }

      return { addedItems, duplicates };
    },
    [snapshot],
  );

  const retainDuplicateCandidate = useCallback(
    async (cand: DuplicateCandidate) => {
      return uploadMediaFiles([cand.file], cand.targetFolderIds, true);
    },
    [uploadMediaFiles],
  );

  const updateMediaItem = useCallback(
    async (item: MediaItem, folderIds?: string[]) => {
      if (!snapshot) return;
      await saveMediaItem(item);

      let nextAssocs = snapshot.associations;
      if (folderIds) {
        const others = snapshot.associations.filter((a) => a.mediaItemId !== item.id);
        const added = folderIds.map((folderId) => ({
          id: `assoc-${item.id}-${folderId}`,
          mediaItemId: item.id,
          folderId,
        }));
        nextAssocs = [...others, ...added];
        await saveAssociations(nextAssocs);
      }

      const nextItems = snapshot.mediaItems.map((m) => (m.id === item.id ? item : m));
      setSnapshot((prev) =>
        prev ? { ...prev, mediaItems: nextItems, associations: nextAssocs } : prev,
      );
    },
    [snapshot],
  );

  const removeMediaFromFolder = useCallback(
    async (mediaItemId: string, folderId: string) => {
      if (!snapshot) return;
      const nextAssocs = snapshot.associations.filter(
        (a) => !(a.mediaItemId === mediaItemId && a.folderId === folderId),
      );
      await saveAssociations(nextAssocs);
      setSnapshot((prev) => (prev ? { ...prev, associations: nextAssocs } : prev));
      notifyToast('Removed from folder. File remains in Media Library.');
    },
    [snapshot, notifyToast],
  );

  const deleteMediaItemPermanently = useCallback(
    async (mediaItemId: string) => {
      if (!snapshot) return;
      await deleteMediaItemRecord(mediaItemId);
      const nextItems = snapshot.mediaItems.filter((m) => m.id !== mediaItemId);
      const nextAssocs = snapshot.associations.filter((a) => a.mediaItemId !== mediaItemId);
      const nextQueue = snapshot.queue.filter((q) => q.mediaItemId !== mediaItemId);
      await Promise.all([saveAssociations(nextAssocs), saveQueue(nextQueue)]);

      setThumbnails((prev) => {
        const copy = { ...prev };
        delete copy[mediaItemId];
        return copy;
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              mediaItems: nextItems,
              associations: nextAssocs,
              queue: nextQueue,
            }
          : prev,
      );
      notifyToast('Media item permanently deleted from local storage.');
    },
    [snapshot, notifyToast],
  );

  const deleteAllSampleItems = useCallback(async () => {
    if (!snapshot) return;
    const sampleIds = new Set(snapshot.mediaItems.filter((m) => m.isSample).map((m) => m.id));
    if (sampleIds.size === 0) return;

    for (const id of sampleIds) {
      await deleteMediaItemRecord(id);
    }
    const nextItems = snapshot.mediaItems.filter((m) => !sampleIds.has(m.id));
    const nextAssocs = snapshot.associations.filter((a) => !sampleIds.has(a.mediaItemId));
    const nextQueue = snapshot.queue.filter((q) => !sampleIds.has(q.mediaItemId));
    await Promise.all([saveAssociations(nextAssocs), saveQueue(nextQueue)]);

    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            mediaItems: nextItems,
            associations: nextAssocs,
            queue: nextQueue,
          }
        : prev,
    );
    notifyToast(`Removed ${sampleIds.size} sample items.`);
  }, [snapshot, notifyToast]);

  // Queue & Publishing actions
  const markQueueItemStatus = useCallback(
    async (
      queueItemId: string,
      newStatus: QueueStatus,
      options?: { notes?: string },
    ) => {
      if (!snapshot) return;
      const target = snapshot.queue.find((q) => q.id === queueItemId);
      if (!target) return;

      const now = getEffectiveNow(snapshot.schedule.simulatedDateOffsetDays);

      // Update queue item
      let nextQueue = snapshot.queue.map((q) =>
        q.id === queueItemId ? { ...q, status: newStatus } : q,
      );

      // If current ready item moved to terminal state, promote next scheduled item for today to 'ready'
      if (
        newStatus === 'confirmed_published' ||
        newStatus === 'skipped' ||
        newStatus === 'failed_to_launch' ||
        newStatus === 'cancelled'
      ) {
        const hasActiveReady = nextQueue.some(
          (q) =>
            q.scheduledDateKey === target.scheduledDateKey &&
            (q.status === 'ready' || q.status === 'opened_in_whatsapp'),
        );
        if (!hasActiveReady) {
          const nextScheduled = nextQueue.find(
            (q) =>
              q.scheduledDateKey === target.scheduledDateKey &&
              q.status === 'scheduled',
          );
          if (nextScheduled) {
            nextQueue = nextQueue.map((q) =>
              q.id === nextScheduled.id ? { ...q, status: 'ready' } : q,
            );
          }
        }
      }

      await saveQueue(nextQueue);

      // Update media item & history
      let nextMediaItems = snapshot.mediaItems;
      let nextHistory = [...snapshot.history];
      const existingHistory = nextHistory.find(
        (h) => h.mediaItemId === target.mediaItemId && h.scheduledAt === target.scheduledAt,
      );

      if (newStatus === 'opened_in_whatsapp') {
        const record: PublicationHistory = existingHistory
          ? { ...existingHistory, openedAt: now, publicationStatus: 'opened_in_whatsapp' }
          : {
              id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              mediaItemId: target.mediaItemId,
              folderId: target.folderId,
              campaignId: target.campaignId,
              scheduledAt: target.scheduledAt,
              openedAt: now,
              publishedAt: null,
              estimatedExpiryAt: null,
              publicationStatus: 'opened_in_whatsapp',
              userConfirmed: false,
            };
        await saveHistoryRecord(record);
        nextHistory = existingHistory
          ? nextHistory.map((h) => (h.id === record.id ? record : h))
          : [record, ...nextHistory];
      } else if (newStatus === 'confirmed_published') {
        const expiryAt = now + 24 * 60 * 60 * 1000;
        const record: PublicationHistory = existingHistory
          ? {
              ...existingHistory,
              publishedAt: now,
              estimatedExpiryAt: expiryAt,
              publicationStatus: 'confirmed_published',
              userConfirmed: true,
              notes: options?.notes,
            }
          : {
              id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              mediaItemId: target.mediaItemId,
              folderId: target.folderId,
              campaignId: target.campaignId,
              scheduledAt: target.scheduledAt,
              openedAt: now,
              publishedAt: now,
              estimatedExpiryAt: expiryAt,
              publicationStatus: 'confirmed_published',
              userConfirmed: true,
              notes: options?.notes,
            };
        await saveHistoryRecord(record);
        nextHistory = existingHistory
          ? nextHistory.map((h) => (h.id === record.id ? record : h))
          : [record, ...nextHistory];

        const mediaItem = snapshot.mediaItems.find((m) => m.id === target.mediaItemId);
        if (mediaItem) {
          const updatedMedia: MediaItem = {
            ...mediaItem,
            lastPublishedAt: now,
            publicationCount: mediaItem.publicationCount + 1,
          };
          await saveMediaItem(updatedMedia);
          nextMediaItems = snapshot.mediaItems.map((m) =>
            m.id === updatedMedia.id ? updatedMedia : m,
          );
        }

        // Check if daily target reached
        const todayConfirmedCount = nextQueue.filter(
          (q) =>
            q.scheduledDateKey === target.scheduledDateKey &&
            q.status === 'confirmed_published',
        ).length;
        if (todayConfirmedCount >= snapshot.schedule.dailyLimit) {
          triggerStatusPilotNotification(
            'Daily Target Reached',
            `You confirmed ${todayConfirmedCount} WhatsApp Status publications today.`,
            snapshot.userProfile.notificationPrefs,
            'dailyTargetReached',
          );
        }
      } else if (newStatus === 'skipped' || newStatus === 'failed_to_launch') {
        const record: PublicationHistory = existingHistory
          ? { ...existingHistory, publicationStatus: newStatus, notes: options?.notes }
          : {
              id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              mediaItemId: target.mediaItemId,
              folderId: target.folderId,
              campaignId: target.campaignId,
              scheduledAt: target.scheduledAt,
              openedAt: null,
              publishedAt: null,
              estimatedExpiryAt: null,
              publicationStatus: newStatus,
              userConfirmed: false,
              notes: options?.notes,
            };
        await saveHistoryRecord(record);
        nextHistory = existingHistory
          ? nextHistory.map((h) => (h.id === record.id ? record : h))
          : [record, ...nextHistory];
      }

      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              queue: nextQueue,
              mediaItems: nextMediaItems,
              history: nextHistory,
            }
          : prev,
      );
    },
    [snapshot],
  );

  // Reconcile queue items launched directly from an Android lock-screen notification
  useEffect(() => {
    if (!snapshot) return;
    let active = true;

    const reconcileLaunches = async () => {
      if (!active) return;
      const launchedIds = await consumePendingAndroidLaunches();
      if (!active || launchedIds.length === 0) return;

      for (const qId of launchedIds) {
        const exists = snapshot.queue.find(
          (q) =>
            q.id === qId &&
            (q.status === 'ready' || q.status === 'scheduled' || q.status === 'waiting'),
        );
        if (exists) {
          await markQueueItemStatus(qId, 'opened_in_whatsapp', {
            notes: 'Launched directly from Android quick-launch notification',
          });
        }
      }
      notifyToast(
        `Returned from WhatsApp (${launchedIds.length} notification launch). Tap Confirm Published to record.`,
      );
    };

    reconcileLaunches();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        reconcileLaunches();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', reconcileLaunches);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', reconcileLaunches);
    };
  }, [snapshot?.queue, markQueueItemStatus, notifyToast]);

  const replaceQueueItem = useCallback(
    async (queueItemId: string, newMediaItemId: string) => {
      if (!snapshot) return;
      const assoc = snapshot.associations.find((a) => a.mediaItemId === newMediaItemId);
      const nextQueue = snapshot.queue.map((q) =>
        q.id === queueItemId
          ? {
              ...q,
              mediaItemId: newMediaItemId,
              folderId: assoc?.folderId ?? q.folderId,
              reason: 'Manual queue override',
              status: q.status === 'opened_in_whatsapp' ? 'ready' : q.status,
            }
          : q,
      );
      await saveQueue(nextQueue);
      setSnapshot((prev) => (prev ? { ...prev, queue: nextQueue } : prev));
      notifyToast('Queue item replaced.');
    },
    [snapshot, notifyToast],
  );

  const correctHistoryRecord = useCallback(
    async (historyId: string, status: QueueStatus, userConfirmed: boolean) => {
      if (!snapshot) return;
      const nextHistory = snapshot.history.map((h) => {
        if (h.id !== historyId) return h;
        const pubTime =
          userConfirmed && !h.publishedAt
            ? getEffectiveNow(snapshot.schedule.simulatedDateOffsetDays)
            : h.publishedAt;
        return {
          ...h,
          publicationStatus: status,
          userConfirmed,
          publishedAt: userConfirmed ? pubTime : null,
          estimatedExpiryAt:
            userConfirmed && pubTime ? pubTime + 24 * 60 * 60 * 1000 : null,
        };
      });
      await saveAllHistory(nextHistory);
      setSnapshot((prev) => (prev ? { ...prev, history: nextHistory } : prev));
      notifyToast('Publication record updated.');
    },
    [snapshot, notifyToast],
  );

  // Campaign actions
  const upsertCampaign = useCallback(
    async (campaign: Campaign) => {
      if (!snapshot) return;
      await saveCampaign(campaign);
      const exists = snapshot.campaigns.some((c) => c.id === campaign.id);
      const nextCampaigns = exists
        ? snapshot.campaigns.map((c) => (c.id === campaign.id ? campaign : c))
        : [...snapshot.campaigns, campaign];
      nextCampaigns.sort((a, b) => a.priority - b.priority);
      setSnapshot((prev) => (prev ? { ...prev, campaigns: nextCampaigns } : prev));
      notifyToast(`Campaign "${campaign.name}" saved.`);
    },
    [snapshot, notifyToast],
  );

  const deleteCampaign = useCallback(
    async (campaignId: string) => {
      if (!snapshot) return;
      await deleteCampaignRecord(campaignId);
      const nextCampaigns = snapshot.campaigns.filter((c) => c.id !== campaignId);
      setSnapshot((prev) => (prev ? { ...prev, campaigns: nextCampaigns } : prev));
      notifyToast('Campaign deleted.');
    },
    [snapshot, notifyToast],
  );

  // Sample catalog loader
  const importSampleData = useCallback(async () => {
    if (!snapshot) return;
    const result = await loadSampleCatalog(snapshot.folders, snapshot.associations);
    const updatedSnapshot: AppSnapshot = {
      ...snapshot,
      folders: result.folders,
      mediaItems: [...result.items, ...snapshot.mediaItems],
      associations: result.associations,
    };
    setSnapshot(updatedSnapshot);
    const blobs = await getAllMediaBlobs();
    const thumbMap: Record<string, string> = {};
    for (const b of blobs) {
      if (b.thumbnailDataUrl) thumbMap[b.id] = b.thumbnailDataUrl;
    }
    setThumbnails(thumbMap);
    await regenerateTodayQueue(updatedSnapshot);
    notifyToast(`Loaded ${result.items.length} sample products and generated queue.`);
  }, [snapshot, regenerateTodayQueue, notifyToast]);

  // Simulate Day Rollover (Test 10)
  const advanceSimulatedDay = useCallback(
    async (deltaDays: number) => {
      if (!snapshot) return;
      const nextOffset =
        deltaDays === 0 ? 0 : snapshot.schedule.simulatedDateOffsetDays + deltaDays;
      const nextSchedule: PublishingSchedule = {
        ...snapshot.schedule,
        simulatedDateOffsetDays: nextOffset,
        pausedUntil: null,
        stoppedDate: null,
      };
      await saveSchedule(nextSchedule);
      const nextSnap: AppSnapshot = { ...snapshot, schedule: nextSchedule };
      setSnapshot(nextSnap);
      await regenerateTodayQueue(nextSnap);
      notifyToast(
        nextOffset === 0
          ? 'Returned to live system date.'
          : `Simulated date advanced (${nextOffset >= 0 ? `+${nextOffset}` : nextOffset} day${Math.abs(nextOffset) === 1 ? '' : 's'}). Queue rolled over.`,
      );
    },
    [snapshot, regenerateTodayQueue, notifyToast],
  );

  // AI Media Analysis (Server-side Gemini)
  const analyzeMediaWithAI = useCallback(
    async (mediaItem: MediaItem): Promise<AIAnalysisSuggestion> => {
      const blobRecord = await getMediaBlob(mediaItem.id);
      const thumb = thumbnails[mediaItem.id] || blobRecord?.thumbnailDataUrl;
      if (!thumb) {
        throw new Error('Preview thumbnail unavailable for AI visual analysis.');
      }

      const res = await fetch('/api/ai/analyze-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: thumb,
          mimeType: 'image/jpeg',
          fileName: mediaItem.fileName,
          availableFolders: snapshot?.folders.map((f) => f.name) ?? [],
          businessName: snapshot?.userProfile.businessName,
          businessCategory: snapshot?.userProfile.businessCategory,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI media analysis failed.');
      }
      return data as AIAnalysisSuggestion;
    },
    [snapshot, thumbnails],
  );

  const resetAllData = useCallback(async () => {
    const fresh = await clearAllBusinessData();
    setThumbnails({});
    setSnapshot(fresh);
    notifyToast('All business data has been erased.');
  }, [notifyToast]);

  const restoreBackupJson = useCallback(
    async (jsonString: string) => {
      const restored = await importMetadataBackup(jsonString);
      setSnapshot(restored);
      notifyToast('Backup restored successfully.');
    },
    [notifyToast],
  );

  const completeOnboarding = useCallback(
    async (params: {
      businessName: string;
      businessCategory: string;
      whatsappPreference: 'messenger' | 'business';
      dailyLimit: number;
      startTime: string;
      endTime: string;
      folderNames: string[];
      loadSamples: boolean;
    }) => {
      if (!snapshot) return;

      const updatedProfile: UserProfile = {
        ...snapshot.userProfile,
        businessName: params.businessName.trim() || 'My Business',
        businessCategory: params.businessCategory,
        whatsappPreference: params.whatsappPreference,
        onboardingComplete: true,
      };
      await saveUserProfile(updatedProfile);

      const updatedSchedule: PublishingSchedule = {
        ...snapshot.schedule,
        dailyLimit: params.dailyLimit,
        startTime: params.startTime,
        endTime: params.endTime,
      };
      await saveSchedule(updatedSchedule);

      let nextFolders: Folder[] = [];
      if (params.folderNames.length > 0) {
        nextFolders = params.folderNames.map((name, idx) => ({
          id: `folder-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          name,
          parentFolderId: null,
          priority: idx + 1,
          dailyAllocation: idx < 2 ? 3 : idx === 2 ? 2 : 1,
          isActive: true,
          alwaysEligible: idx === 0,
          createdAt: Date.now() + idx,
        }));
        await saveFolders(nextFolders);
      } else {
        nextFolders = createDefaultFolders();
        await saveFolders(nextFolders);
      }

      let nextSnap: AppSnapshot = {
        ...snapshot,
        userProfile: updatedProfile,
        schedule: updatedSchedule,
        folders: nextFolders,
      };

      if (params.loadSamples) {
        const sampleRes = await loadSampleCatalog(nextFolders, nextSnap.associations);
        nextSnap = {
          ...nextSnap,
          folders: sampleRes.folders,
          mediaItems: [...sampleRes.items, ...nextSnap.mediaItems],
          associations: sampleRes.associations,
        };
        const blobs = await getAllMediaBlobs();
        const thumbMap: Record<string, string> = {};
        for (const b of blobs) {
          if (b.thumbnailDataUrl) thumbMap[b.id] = b.thumbnailDataUrl;
        }
        setThumbnails(thumbMap);
      }

      setSnapshot(nextSnap);
      await regenerateTodayQueue(nextSnap);
      notifyToast('Workspace ready. Welcome to StatusPilot!');
    },
    [snapshot, regenerateTodayQueue, notifyToast],
  );

  return {
    snapshot,
    thumbnails,
    loading,
    error,
    effectiveNow,
    currentDateKey,
    queueMeta,
    toastMessage,
    notifyToast,
    refreshFromDB,
    updateUserProfile,
    updateSchedule,
    regenerateTodayQueue,
    createFolder,
    updateFolder,
    reorderFolders,
    deleteFolder,
    uploadMediaFiles,
    retainDuplicateCandidate,
    updateMediaItem,
    removeMediaFromFolder,
    deleteMediaItemPermanently,
    deleteAllSampleItems,
    markQueueItemStatus,
    replaceQueueItem,
    correctHistoryRecord,
    upsertCampaign,
    deleteCampaign,
    importSampleData,
    advanceSimulatedDay,
    analyzeMediaWithAI,
    resetAllData,
    restoreBackupJson,
    completeOnboarding,
  };
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  FastForward,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Timer,
  X,
  Zap,
} from 'lucide-react';
import { getMediaBlob } from '../db/database';
import {
  MediaItem,
  NotificationPreferences,
  PublishingQueueItem,
  QueueStatus,
  WhatsAppAppPreference,
} from '../types/statuspilot';
import { buildStatusCaption } from '../utils/media';
import {
  DirectLaunchNotificationStatus,
  getDirectLaunchNotificationStatus,
  sendDirectLaunchNotificationNow,
  triggerStatusPilotNotification,
} from '../utils/notifications';
import {
  shareMultipleToWhatsAppWorkflow,
  shareToWhatsAppWorkflow,
} from '../utils/whatsappShare';

interface AutopilotBarProps {
  todayQueue: PublishingQueueItem[];
  mediaItems: MediaItem[];
  thumbnails: Record<string, string>;
  whatsappPreference: WhatsAppAppPreference;
  notificationPrefs: NotificationPreferences;
  simulatedOffsetDays: number;
  onUpdateItemStatus: (id: string, status: QueueStatus, notes?: string) => Promise<void>;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export const AutopilotBar: React.FC<AutopilotBarProps> = ({
  todayQueue,
  mediaItems,
  thumbnails,
  whatsappPreference,
  notificationPrefs,
  simulatedOffsetDays,
  onUpdateItemStatus,
}) => {
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [autoLaunchWhenDue, setAutoLaunchWhenDue] = useState(true);
  const [rapidFireActive, setRapidFireActive] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now() + simulatedOffsetDays * 86400000);
  const [dueCountdownSec, setDueCountdownSec] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [batchLaunchedIds, setBatchLaunchedIds] = useState<string[]>([]);
  const [awaitingReturnItem, setAwaitingReturnItem] = useState<PublishingQueueItem | null>(
    null,
  );
  const [returnedFromWhatsApp, setReturnedFromWhatsApp] = useState(false);
  const [notifEnv, setNotifEnv] = useState<DirectLaunchNotificationStatus | null>(null);

  const triggeredDueIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    getDirectLaunchNotificationStatus().then(setNotifEnv).catch(() => {});
  }, []);
  const mediaById = useMemo(
    () => new Map(mediaItems.map((m) => [m.id, m])),
    [mediaItems],
  );

  const pendingQueue = useMemo(
    () =>
      todayQueue.filter(
        (q) =>
          q.status === 'ready' ||
          q.status === 'scheduled' ||
          q.status === 'waiting',
      ),
    [todayQueue],
  );

  const openedQueue = useMemo(
    () => todayQueue.filter((q) => q.status === 'opened_in_whatsapp'),
    [todayQueue],
  );

  const nextDueItem = pendingQueue[0] ?? null;

  // Live 1-second clock tick for Autopilot countdown
  useEffect(() => {
    const id = setInterval(() => {
      setNowTick(Date.now() + simulatedOffsetDays * 86400000);
    }, 1000);
    return () => clearInterval(id);
  }, [simulatedOffsetDays]);

  // Detect when user returns from WhatsApp back into StatusPilot
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        if (awaitingReturnItem || openedQueue.length > 0 || batchLaunchedIds.length > 0) {
          setReturnedFromWhatsApp(true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [awaitingReturnItem, openedQueue.length, batchLaunchedIds.length]);

  const launchSingleQueueItem = useCallback(
    async (item: PublishingQueueItem) => {
      const media = mediaById.get(item.mediaItemId);
      if (!media) return;
      const blobRec = await getMediaBlob(media.id);
      const res = await shareToWhatsAppWorkflow({
        item: media,
        blob: blobRec?.blob ?? null,
        preference: whatsappPreference,
      });
      setStatusNotice(res.message);
      if (res.launched) {
        setAwaitingReturnItem(item);
        setReturnedFromWhatsApp(false);
        await onUpdateItemStatus(item.id, 'opened_in_whatsapp');
      } else {
        await onUpdateItemStatus(item.id, 'failed_to_launch', res.message);
      }
    },
    [mediaById, whatsappPreference, onUpdateItemStatus],
  );

  // Watch scheduled timestamps when Autopilot is running
  useEffect(() => {
    if (!autopilotRunning || !nextDueItem) {
      setDueCountdownSec(null);
      return;
    }

    const msUntilDue = nextDueItem.scheduledAt - nowTick;
    if (msUntilDue <= 0 && !triggeredDueIdsRef.current.has(nextDueItem.id)) {
      triggeredDueIdsRef.current.add(nextDueItem.id);
      const media = mediaById.get(nextDueItem.mediaItemId);
      triggerStatusPilotNotification(
        'StatusPilot Autopilot',
        `Scheduled post ready: ${media?.name ?? 'Product'}`,
        notificationPrefs,
        'nextItemReady',
        nextDueItem.id,
      );
      if (autoLaunchWhenDue) {
        setDueCountdownSec(5);
      } else {
        setStatusNotice(`Scheduled slot due now: "${media?.name ?? 'Item'}".`);
      }
    }
  }, [
    autopilotRunning,
    nextDueItem,
    nowTick,
    autoLaunchWhenDue,
    mediaById,
    notificationPrefs,
  ]);

  // 5-second cancellable auto-launch countdown when scheduled item hits due time
  useEffect(() => {
    if (dueCountdownSec === null) return;
    if (dueCountdownSec <= 0) {
      setDueCountdownSec(null);
      if (nextDueItem) {
        launchSingleQueueItem(nextDueItem);
      }
      return;
    }
    const timer = setTimeout(() => {
      setDueCountdownSec((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [dueCountdownSec, nextDueItem, launchSingleQueueItem]);

  // Mode 1: 1-Tap Whole-Day Multi-Slide Batch Push
  const handlePushFullDayBatch = async () => {
    const batchTargets = pendingQueue.slice(0, 10);
    if (batchTargets.length === 0) {
      setStatusNotice('No pending items remaining to batch-push today.');
      return;
    }

    const entries: Array<{ item: MediaItem; blob: Blob }> = [];
    const captions: string[] = [];

    for (const q of batchTargets) {
      const media = mediaById.get(q.mediaItemId);
      if (!media) continue;
      const rec = await getMediaBlob(media.id);
      if (rec?.blob) {
        entries.push({ item: media, blob: rec.blob });
        captions.push(buildStatusCaption(media));
      }
    }

    const res = await shareMultipleToWhatsAppWorkflow({
      entries,
      caption: captions.join('\n\n'),
      preference: whatsappPreference,
    });
    setStatusNotice(res.message);

    if (res.launched) {
      const ids = batchTargets.map((q) => q.id);
      setBatchLaunchedIds(ids);
      setReturnedFromWhatsApp(false);
      for (const id of ids) {
        await onUpdateItemStatus(id, 'opened_in_whatsapp');
      }
    }
  };

  // Mode 2: Start Rapid-Fire Auto-Advance Sequence
  const handleStartRapidFire = async () => {
    if (!nextDueItem) {
      setStatusNotice('No pending items remaining in today’s queue.');
      return;
    }
    setRapidFireActive(true);
    await launchSingleQueueItem(nextDueItem);
  };

  const handleConfirmAndAdvanceNext = async (confirmTarget: PublishingQueueItem) => {
    await onUpdateItemStatus(confirmTarget.id, 'confirmed_published');
    setAwaitingReturnItem(null);
    setReturnedFromWhatsApp(false);

    if (rapidFireActive) {
      const remaining = todayQueue.filter(
        (q) =>
          q.id !== confirmTarget.id &&
          (q.status === 'ready' || q.status === 'scheduled' || q.status === 'waiting'),
      );
      if (remaining[0]) {
        await launchSingleQueueItem(remaining[0]);
      } else {
        setRapidFireActive(false);
        setStatusNotice('All queued statuses for today have been confirmed.');
      }
    }
  };

  const handleConfirmBatchAll = async () => {
    const targets = batchLaunchedIds.length > 0 ? batchLaunchedIds : openedQueue.map((q) => q.id);
    for (const id of targets) {
      await onUpdateItemStatus(id, 'confirmed_published');
    }
    setBatchLaunchedIds([]);
    setReturnedFromWhatsApp(false);
    setStatusNotice(`Confirmed ${targets.length} batch status publication(s).`);
  };

  const handleSendQuickLaunchAlert = async () => {
    const target = nextDueItem ?? openedQueue[0] ?? null;
    if (!target) {
      setStatusNotice('No pending item in today’s queue to stage for quick-launch alert.');
      return;
    }
    const media = mediaById.get(target.mediaItemId);
    if (!media) return;
    const rec = await getMediaBlob(media.id);
    const res = await sendDirectLaunchNotificationNow({
      queueItem: target,
      mediaItem: media,
      blob: rec?.blob ?? null,
      preference: whatsappPreference,
    });
    setStatusNotice(res.message);
    getDirectLaunchNotificationStatus().then(setNotifEnv).catch(() => {});
  };

  const activeConfirmItem = awaitingReturnItem ?? openedQueue[0] ?? null;
  const activeConfirmMedia = activeConfirmItem
    ? mediaById.get(activeConfirmItem.mediaItemId) ?? null
    : null;

  const msRemaining = nextDueItem ? nextDueItem.scheduledAt - nowTick : 0;

  return (
    <section className="bg-[#0B192C] text-white rounded-2xl p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-teal-300">
            <Zap className="w-3.5 h-3.5" />
            <span>AUTOPILOT WORKFLOW ENGINE</span>
          </div>
          <h3 className="font-display text-base sm:text-lg font-semibold text-white">
            Hands-Free Queue Launcher &amp; Batch Status Push
          </h3>
          <p className="text-xs text-slate-300 max-w-2xl">
            WhatsApp does not expose a silent background Status API, so Autopilot eliminates manual hunting by either pushing your entire day&apos;s slides in one multi-media batch or running a timed auto-launch &amp; return-to-confirm loop.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePushFullDayBatch}
            disabled={pendingQueue.length === 0}
            className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium flex items-center gap-2 min-h-[42px] disabled:opacity-40 whitespace-nowrap"
          >
            <Layers className="w-4 h-4" />
            <span>Push Today&apos;s Batch ({Math.min(10, pendingQueue.length)} slides)</span>
          </button>

          <button
            type="button"
            onClick={handleStartRapidFire}
            disabled={pendingQueue.length === 0}
            className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium flex items-center gap-2 min-h-[42px] disabled:opacity-40 whitespace-nowrap"
          >
            <FastForward className="w-4 h-4 text-teal-300" />
            <span>Start Rapid-Fire Loop</span>
          </button>

          <button
            type="button"
            onClick={handleSendQuickLaunchAlert}
            disabled={pendingQueue.length === 0 && openedQueue.length === 0}
            className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium flex items-center gap-2 min-h-[42px] disabled:opacity-40 whitespace-nowrap"
            title="Post a lock-screen / shade quick-launch alert for the next product"
          >
            <BellRing className="w-4 h-4 text-amber-300" />
            <span>Quick-Launch Alert</span>
          </button>

          <button
            type="button"
            onClick={() => setAutopilotRunning((r) => !r)}
            className={`px-4 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2 min-h-[42px] whitespace-nowrap border ${
              autopilotRunning
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'bg-transparent border-white/25 text-slate-200 hover:bg-white/10'
            }`}
          >
            {autopilotRunning ? (
              <>
                <Pause className="w-4 h-4" />
                <span>Schedule Watcher On</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Watch Schedule</span>
              </>
            )}
          </button>
        </div>
      </div>

      {notifEnv && pendingQueue.length > 0 && (
        <div className="text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <span>
            {notifEnv.isNativeAndroid
              ? notifEnv.permissionGranted
                ? `Android direct-launch alarms synced for ${Math.min(12, pendingQueue.length)} upcoming status slot(s) — tap "Post Next Status" from your lock screen or shade.`
                : 'Grant Android notification permission in Settings or tap Quick-Launch Alert to receive lock-screen direct-launch buttons.'
              : 'Tap Quick-Launch Alert to test click-to-launch notifications in your browser, or install the Android APK for lock-screen direct-launch actions.'}
          </span>
        </div>
      )}

      {/* Live Schedule Countdown Row */}
      {autopilotRunning && nextDueItem && (
        <div className="bg-white/10 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Timer className="w-4 h-4 text-teal-300 shrink-0" />
            <span>
              Next slot:{' '}
              <strong className="text-white">
                {mediaById.get(nextDueItem.mediaItemId)?.name ?? 'Product'}
              </strong>{' '}
              ·{' '}
              <span className="font-mono text-teal-300 tabular-nums">
                {msRemaining > 0
                  ? `launches in ${formatDuration(msRemaining)}`
                  : 'Due now'}
              </span>
            </span>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-slate-200">
            <input
              type="checkbox"
              checked={autoLaunchWhenDue}
              onChange={(e) => setAutoLaunchWhenDue(e.target.checked)}
              className="h-3.5 w-3.5 accent-teal-400"
            />
            <span>Auto-open WhatsApp when timer hits 0</span>
          </label>
        </div>
      )}

      {/* 5-second Cancellable Auto-Launch Banner */}
      {dueCountdownSec !== null && nextDueItem && (
        <div className="bg-teal-600 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs">
          <span>
            Opening WhatsApp for{' '}
            <strong>{mediaById.get(nextDueItem.mediaItemId)?.name}</strong> in{' '}
            <strong className="font-mono">{dueCountdownSec}s</strong>...
          </span>
          <button
            type="button"
            onClick={() => setDueCountdownSec(null)}
            className="px-3 py-1.5 rounded-lg bg-white text-slate-900 font-semibold"
          >
            Cancel Auto-Open
          </button>
        </div>
      )}

      {/* Return-from-WhatsApp Quick Confirmation Banner */}
      {(batchLaunchedIds.length > 0 || activeConfirmItem) && (
        <div
          className={`rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
            returnedFromWhatsApp
              ? 'bg-emerald-950/90 border-emerald-400'
              : 'bg-white/10 border-white/15'
          }`}
        >
          {batchLaunchedIds.length > 0 ? (
            <>
              <div className="text-xs space-y-0.5">
                <div className="font-semibold text-white">
                  {returnedFromWhatsApp
                    ? 'Welcome back from WhatsApp — Ready to confirm batch'
                    : `Batch of ${batchLaunchedIds.length} slides opened in WhatsApp`}
                </div>
                <div className="text-slate-300">
                  Tap Confirm All once you hit Send inside WhatsApp Status.
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleConfirmBatchAll}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm All ({batchLaunchedIds.length}) Published</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBatchLaunchedIds([])}
                  className="p-2 rounded-lg text-slate-300 hover:bg-white/10"
                  aria-label="Dismiss batch banner"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            activeConfirmItem &&
            activeConfirmMedia && (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  {thumbnails[activeConfirmMedia.id] && (
                    <img
                      src={thumbnails[activeConfirmMedia.id]}
                      alt={activeConfirmMedia.name}
                      className="w-10 h-10 rounded-lg object-cover border border-white/20 shrink-0"
                    />
                  )}
                  <div className="text-xs min-w-0">
                    <div className="font-semibold text-white truncate">
                      {returnedFromWhatsApp
                        ? `Did you publish "${activeConfirmMedia.name}"?`
                        : `Awaiting confirmation: "${activeConfirmMedia.name}"`}
                    </div>
                    <div className="text-slate-300">
                      {rapidFireActive
                        ? 'Confirming immediately launches the next product in your queue.'
                        : 'Confirm after tapping Send in WhatsApp Status.'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleConfirmAndAdvanceNext(activeConfirmItem)}
                    className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {rapidFireActive && pendingQueue.length > 0
                        ? 'Confirm & Launch Next'
                        : 'Confirm Published'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchSingleQueueItem(activeConfirmItem)}
                    className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Re-open</span>
                  </button>
                  {rapidFireActive && (
                    <button
                      type="button"
                      onClick={() => setRapidFireActive(false)}
                      className="px-3 py-2 rounded-lg border border-white/20 text-xs text-slate-200"
                    >
                      Stop Loop
                    </button>
                  )}
                </div>
              </>
            )
          )}
        </div>
      )}

      {statusNotice && (
        <div className="text-xs text-slate-200 bg-white/5 border border-white/10 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Share2 className="w-3.5 h-3.5 text-teal-300 shrink-0" />
            <span>{statusNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );
};

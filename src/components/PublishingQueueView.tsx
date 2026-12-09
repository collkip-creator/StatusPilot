import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Share2,
  SkipForward,
  Square,
  X,
} from 'lucide-react';
import { getMediaBlob } from '../db/database';
import {
  Folder,
  MediaItem,
  NotificationPreferences,
  PublishingQueueItem,
  PublishingSchedule,
  QueueStatus,
  WhatsAppAppPreference,
} from '../types/statuspilot';
import { buildStatusCaption } from '../utils/media';
import { shareMultipleToWhatsAppWorkflow } from '../utils/whatsappShare';
import { AutopilotBar } from './AutopilotBar';

interface PublishingQueueViewProps {
  schedule: PublishingSchedule;
  todayQueue: PublishingQueueItem[];
  mediaItems: MediaItem[];
  folders: Folder[];
  thumbnails: Record<string, string>;
  effectiveNow: number;
  currentDateKey: string;
  queueWarnings: string[];
  whatsappPreference: WhatsAppAppPreference;
  notificationPrefs: NotificationPreferences;
  onRegenerateQueue: () => Promise<void>;
  onUpdateSchedule: (updater: (prev: PublishingSchedule) => PublishingSchedule) => Promise<void>;
  onOpenShareModal: (item: PublishingQueueItem) => void;
  onUpdateItemStatus: (id: string, status: QueueStatus, notes?: string) => Promise<void>;
  onReplaceItem: (queueItemId: string, newMediaItemId: string) => Promise<void>;
  onSimulateNextDay: (deltaDays: number) => Promise<void>;
}

const STATUS_DISPLAY: Record<QueueStatus, { label: string; tone: string }> = {
  waiting: { label: 'Waiting', tone: 'text-slate-600' },
  scheduled: { label: 'Scheduled', tone: 'text-slate-700' },
  ready: { label: 'Ready to Publish', tone: 'text-teal-700 font-semibold' },
  opened_in_whatsapp: { label: 'Opened in WhatsApp', tone: 'text-amber-700 font-semibold' },
  confirmed_published: { label: 'Confirmed Published', tone: 'text-emerald-700 font-semibold' },
  skipped: { label: 'Skipped', tone: 'text-slate-400' },
  failed_to_launch: { label: 'Failed to Launch', tone: 'text-red-700 font-medium' },
  expired: { label: 'Expired', tone: 'text-slate-400' },
  cancelled: { label: 'Cancelled', tone: 'text-slate-400' },
};

export const PublishingQueueView: React.FC<PublishingQueueViewProps> = ({
  schedule,
  todayQueue,
  mediaItems,
  folders,
  thumbnails,
  effectiveNow,
  currentDateKey,
  queueWarnings,
  whatsappPreference,
  notificationPrefs,
  onRegenerateQueue,
  onUpdateSchedule,
  onOpenShareModal,
  onUpdateItemStatus,
  onReplaceItem,
  onSimulateNextDay,
}) => {
  const [replacingQueueId, setReplacingQueueId] = useState<string | null>(null);
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mediaById = new Map(mediaItems.map((m) => [m.id, m]));
  const folderById = new Map(folders.map((f) => [f.id, f]));

  const isPaused = schedule.pausedUntil !== null && schedule.pausedUntil > effectiveNow;
  const isStoppedToday = schedule.stoppedDate === currentDateKey;

  const handlePauseOneHour = async () => {
    await onUpdateSchedule((prev) => ({
      ...prev,
      pausedUntil: effectiveNow + 60 * 60 * 1000,
    }));
  };

  const handlePauseUntilTomorrow = async () => {
    const tomorrow = new Date(effectiveNow);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    await onUpdateSchedule((prev) => ({
      ...prev,
      pausedUntil: tomorrow.getTime(),
    }));
  };

  const handleResume = async () => {
    await onUpdateSchedule((prev) => ({
      ...prev,
      isActive: true,
      pausedUntil: null,
      stoppedDate: null,
    }));
    await onRegenerateQueue();
  };

  const handleStopToday = async () => {
    await onUpdateSchedule((prev) => ({
      ...prev,
      stoppedDate: currentDateKey,
    }));
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      await onRegenerateQueue();
    } finally {
      setBusy(false);
    }
  };

  const confirmedCount = todayQueue.filter((q) => q.status === 'confirmed_published').length;

  const toggleSelectQueueItem = (id: string) => {
    setSelectedQueueIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleBatchShareToWhatsApp = async () => {
    if (selectedQueueIds.length === 0) return;
    setBusy(true);
    setBatchMessage(null);
    try {
      const selectedItems = todayQueue.filter((q) => selectedQueueIds.includes(q.id));
      const entries: Array<{ item: MediaItem; blob: Blob }> = [];
      const captions: string[] = [];

      for (const q of selectedItems) {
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
      setBatchMessage(res.message);
      if (res.launched) {
        for (const q of selectedItems) {
          await onUpdateItemStatus(q.id, 'opened_in_whatsapp');
        }
        setSelectedQueueIds([]);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <AutopilotBar
        todayQueue={todayQueue}
        mediaItems={mediaItems}
        thumbnails={thumbnails}
        whatsappPreference={whatsappPreference}
        notificationPrefs={notificationPrefs}
        simulatedOffsetDays={schedule.simulatedDateOffsetDays}
        onUpdateItemStatus={onUpdateItemStatus}
      />

      {/* Daily Publishing Controls */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-slate-500">
              {currentDateKey} · Limit {schedule.dailyLimit}/day · {confirmedCount} confirmed
              {schedule.simulatedDateOffsetDays !== 0 &&
                ` · Simulated Date (+${schedule.simulatedDateOffsetDays}d)`}
            </div>
            <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
              Rolling Publishing Queue
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRefresh}
              disabled={busy}
              className="px-3.5 py-2 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Generate / Replenish Queue</span>
            </button>

            {isPaused || isStoppedToday || !schedule.isActive ? (
              <button
                onClick={handleResume}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume Schedule</span>
              </button>
            ) : (
              <>
                <button
                  onClick={handlePauseOneHour}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause 1h</span>
                </button>
                <button
                  onClick={handlePauseUntilTomorrow}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium min-h-[40px]"
                >
                  Pause Until Tomorrow
                </button>
                <button
                  onClick={handleStopToday}
                  className="px-3 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop Today</span>
                </button>
              </>
            )}

            <button
              onClick={() => onSimulateNextDay(1)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
              title="Advance date by 1 day to verify queue rollover and cooldown rotation"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Simulate Next Day</span>
            </button>

            {schedule.simulatedDateOffsetDays !== 0 && (
              <button
                onClick={() => onSimulateNextDay(0)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-teal-700 hover:bg-teal-50 min-h-[40px]"
              >
                Reset Date
              </button>
            )}
          </div>
        </div>

        {(isPaused || isStoppedToday) && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {isStoppedToday
              ? "Today's publishing schedule is stopped. Your priority rules remain intact; click Resume Schedule when ready."
              : `Publishing paused until ${new Date(schedule.pausedUntil!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
          </div>
        )}

        {queueWarnings.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
            {queueWarnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {selectedQueueIds.length > 0 && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-teal-950">
              {selectedQueueIds.length} queued status(es) selected for multi-media sharing
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleBatchShareToWhatsApp}
                disabled={busy}
                className="px-3.5 py-1.5 rounded-lg bg-[#0B192C] text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Selected to WhatsApp</span>
              </button>
              <button
                onClick={() => setSelectedQueueIds([])}
                className="px-3 py-1.5 rounded-lg border border-teal-300 text-xs text-teal-900"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {batchMessage && (
          <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700">
            {batchMessage}
          </div>
        )}
      </section>

      {/* Queue List */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {todayQueue.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              No statuses are currently queued for {currentDateKey}.
            </p>
            <button
              onClick={handleRefresh}
              className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800"
            >
              Build Queue Now
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {todayQueue.map((qItem) => {
              const media = mediaById.get(qItem.mediaItemId);
              const folder = folderById.get(qItem.folderId);
              const thumb = media ? thumbnails[media.id] : undefined;
              const statusMeta = STATUS_DISPLAY[qItem.status] ?? {
                label: qItem.status,
                tone: 'text-slate-600',
              };

              if (!media) return null;

              const isTerminal =
                qItem.status === 'confirmed_published' ||
                qItem.status === 'skipped' ||
                qItem.status === 'cancelled';

              return (
                <div
                  key={qItem.id}
                  className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    qItem.status === 'ready' ? 'bg-teal-50/30' : ''
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    {!isTerminal && (
                      <input
                        type="checkbox"
                        checked={selectedQueueIds.includes(qItem.id)}
                        onChange={() => toggleSelectQueueItem(qItem.id)}
                        className="h-4 w-4 accent-teal-600 shrink-0"
                        aria-label={`Select ${media.name} for batch sharing`}
                      />
                    )}
                    <div className="font-mono text-xs font-semibold text-slate-400 w-6 text-center tabular-nums shrink-0">
                      #{qItem.sequenceNumber}
                    </div>

                    <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={media.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-400">
                          Media
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {media.name}
                        {media.price && (
                          <span className="font-mono text-teal-700 ml-2">{media.price}</span>
                        )}
                      </div>

                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{folder?.name ?? 'General'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(qItem.scheduledAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{qItem.reason}</span>
                      </div>

                      <div className={`text-xs ${statusMeta.tone}`}>
                        {statusMeta.label}
                      </div>
                    </div>
                  </div>

                  {/* Item Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-10 md:pl-0">
                    {!isTerminal && (
                      <>
                        <button
                          onClick={() => onOpenShareModal(qItem)}
                          className="px-3.5 py-2 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 min-h-[38px]"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>
                            {qItem.status === 'opened_in_whatsapp'
                              ? 'Confirm / Re-open'
                              : 'Open in WhatsApp'}
                          </span>
                        </button>

                        {qItem.status === 'opened_in_whatsapp' && (
                          <button
                            onClick={() => onUpdateItemStatus(qItem.id, 'confirmed_published')}
                            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 min-h-[38px]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirm Published</span>
                          </button>
                        )}

                        <button
                          onClick={() => setReplacingQueueId(qItem.id)}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1 min-h-[38px]"
                        >
                          <Repeat className="w-3.5 h-3.5" />
                          <span>Replace</span>
                        </button>

                        <button
                          onClick={() => onUpdateItemStatus(qItem.id, 'skipped', 'Skipped by user')}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1 min-h-[38px]"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                          <span>Skip</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Replace Queue Slot Modal */}
      {replacingQueueId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Replace Scheduled Product
              </h3>
              <button
                onClick={() => setReplacingQueueId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto divide-y divide-slate-100">
              {mediaItems
                .filter((m) => m.availabilityStatus !== 'discontinued')
                .map((m) => (
                  <button
                    key={m.id}
                    onClick={async () => {
                      await onReplaceItem(replacingQueueId, m.id);
                      setReplacingQueueId(null);
                    }}
                    className="w-full py-3 px-2 flex items-center gap-3 hover:bg-slate-50 text-left rounded-lg"
                  >
                    <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                      {thumbnails[m.id] && (
                        <img
                          src={thumbnails[m.id]}
                          alt={m.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900 truncate">{m.name}</div>
                      <div className="text-xs text-slate-500">
                        {m.price ? `${m.price} · ` : ''}
                        {m.availabilityStatus.replace('_', ' ')}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

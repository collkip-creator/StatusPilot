import React from 'react';
import {
  ArrowRight,
  Clock,
  FolderPlus,
  Layers,
  ListChecks,
  Play,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import {
  Folder,
  MediaFolderAssociation,
  MediaItem,
  NavSection,
  PublishingQueueItem,
  PublishingSchedule,
  UserProfile,
} from '../types/statuspilot';

interface DashboardViewProps {
  userProfile: UserProfile;
  folders: Folder[];
  mediaItems: MediaItem[];
  associations: MediaFolderAssociation[];
  schedule: PublishingSchedule;
  todayQueue: PublishingQueueItem[];
  thumbnails: Record<string, string>;
  effectiveNow: number;
  currentDateKey: string;
  queueWarnings: string[];
  onNavigate: (section: NavSection) => void;
  onOpenUpload: () => void;
  onOpenCreateFolder: () => void;
  onStartTodaySchedule: () => Promise<void>;
  onOpenShareModal: (queueItem: PublishingQueueItem) => void;
  onLoadSampleCatalog: () => Promise<void>;
}

const STATUS_LABELS: Record<string, string> = {
  waiting: 'Waiting',
  scheduled: 'Scheduled',
  ready: 'Ready to Publish',
  opened_in_whatsapp: 'Opened in WhatsApp',
  confirmed_published: 'Confirmed Published',
  skipped: 'Skipped',
  failed_to_launch: 'Failed to Launch',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  folders,
  mediaItems,
  associations,
  schedule,
  todayQueue,
  thumbnails,
  currentDateKey,
  queueWarnings,
  onNavigate,
  onOpenUpload,
  onOpenCreateFolder,
  onStartTodaySchedule,
  onOpenShareModal,
  onLoadSampleCatalog,
}) => {
  const confirmedCount = todayQueue.filter((q) => q.status === 'confirmed_published').length;
  const openedCount = todayQueue.filter((q) => q.status === 'opened_in_whatsapp').length;
  const pendingItems = todayQueue.filter(
    (q) =>
      q.status === 'ready' ||
      q.status === 'scheduled' ||
      q.status === 'waiting' ||
      q.status === 'opened_in_whatsapp',
  );
  const remainingAllocation = Math.max(0, schedule.dailyLimit - confirmedCount);
  const progressPct = Math.min(
    100,
    Math.round((confirmedCount / Math.max(1, schedule.dailyLimit)) * 100),
  );

  const nextThree = pendingItems.slice(0, 3);
  const nextScheduled = pendingItems[0];

  const activeFoldersCount = folders.filter((f) => f.isActive).length;
  const imageCount = mediaItems.filter((m) => m.mediaType === 'image').length;
  const videoCount = mediaItems.filter((m) => m.mediaType === 'video').length;

  const associatedIds = new Set(associations.map((a) => a.mediaItemId));
  const waitingPrioritizationCount = mediaItems.filter(
    (m) => !associatedIds.has(m.id) || (m.name === 'Untitled Product' && !m.caption),
  ).length;

  const mediaById = new Map(mediaItems.map((m) => [m.id, m]));
  const folderById = new Map(folders.map((f) => [f.id, f]));

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="space-y-8">
      {/* Empty Library Guidance */}
      {mediaItems.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 mt-4">
            Your advertising library is empty
          </h2>
          <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
            Upload your first products to start building your prioritized WhatsApp Status publishing schedule.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
            <button
              onClick={onOpenUpload}
              className="px-5 py-2.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-sm font-medium flex items-center justify-center gap-2 min-h-[44px]"
            >
              <Upload className="w-4 h-4" />
              <span>Upload First Products</span>
            </button>
            <button
              onClick={onLoadSampleCatalog}
              className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium flex items-center justify-center gap-2 min-h-[44px]"
            >
              <Sparkles className="w-4 h-4 text-teal-700" />
              <span>Load Sample Catalog</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Primary Overview Card + Progress */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b border-slate-200">
              <div>
                <div className="text-xs font-medium text-slate-500 font-mono">
                  {currentDateKey}
                  {schedule.simulatedDateOffsetDays !== 0 &&
                    ` · Simulated +${schedule.simulatedDateOffsetDays}d`}
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                  Today&apos;s Publishing Overview
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {nextScheduled ? (
                  <button
                    onClick={() => onOpenShareModal(nextScheduled)}
                    className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium flex items-center gap-2 min-h-[42px] whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    <span>Publish Next Status</span>
                  </button>
                ) : (
                  <button
                    onClick={onStartTodaySchedule}
                    className="px-4 py-2.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-sm font-medium flex items-center gap-2 min-h-[42px] whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Today&apos;s Schedule</span>
                  </button>
                )}

                <button
                  onClick={() => onNavigate('queue')}
                  className="px-4 py-2.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-sm font-medium flex items-center gap-2 min-h-[42px] whitespace-nowrap"
                >
                  <Zap className="w-4 h-4 text-teal-300" />
                  <span>Autopilot &amp; Batch Push</span>
                </button>
              </div>
            </div>

            {/* Daily Target Progress Bar */}
            <div className="py-5 border-b border-slate-200">
              <div className="flex items-baseline justify-between gap-4 mb-2">
                <div className="text-sm font-medium text-slate-700">
                  Daily Target Progress
                </div>
                <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {confirmedCount} / {schedule.dailyLimit} confirmed ({progressPct}%)
                </div>
              </div>
              <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-2.5">
                <span>Confirmed Published: <strong className="text-slate-900 font-mono tabular-nums">{confirmedCount}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Opened in WhatsApp: <strong className="text-amber-700 font-mono tabular-nums">{openedCount}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Remaining Allocation: <strong className="text-slate-900 font-mono tabular-nums">{remainingAllocation}</strong></span>
              </div>
            </div>

            {/* Clean Metric Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-5">
              <div>
                <div className="text-xs text-slate-500">Pending in Queue</div>
                <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {pendingItems.length}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {nextScheduled ? `Next at ${formatTime(nextScheduled.scheduledAt)}` : 'None queued'}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Active Folders</div>
                <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {activeFoldersCount}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {folders.length} total collections
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Media Library</div>
                <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {mediaItems.length}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {imageCount} img · {videoCount} vid
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Needs Prioritization</div>
                <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
                  {waitingPrioritizationCount}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Unassigned or unnamed
                </div>
              </div>
            </div>
          </section>

          {queueWarnings.length > 0 && (
            <section className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 space-y-1">
              {queueWarnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </section>
          )}

          {/* Split Section: Next 3 Scheduled Items + Quick Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Next 3 Scheduled */}
            <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Next Scheduled Publications
                </h3>
                <button
                  onClick={() => onNavigate('queue')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 flex items-center gap-1"
                >
                  <span>Full Queue</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {nextThree.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm text-slate-600">
                    No remaining items are queued for today.
                  </p>
                  <button
                    onClick={onStartTodaySchedule}
                    className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800"
                  >
                    Generate Today&apos;s Queue
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {nextThree.map((qItem) => {
                    const media = mediaById.get(qItem.mediaItemId);
                    const folder = folderById.get(qItem.folderId);
                    const thumb = media ? thumbnails[media.id] : undefined;
                    if (!media) return null;

                    return (
                      <div
                        key={qItem.id}
                        className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={media.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                                Media
                              </div>
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {media.name}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span>{folder?.name ?? 'General'}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatTime(qItem.scheduledAt)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  qItem.status === 'opened_in_whatsapp'
                                    ? 'text-amber-700 font-medium'
                                    : qItem.status === 'ready'
                                      ? 'text-teal-700 font-medium'
                                      : 'text-slate-600'
                                }
                              >
                                {STATUS_LABELS[qItem.status] ?? qItem.status}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={() => onOpenShareModal(qItem)}
                          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium whitespace-nowrap shrink-0 min-h-[40px]"
                        >
                          {qItem.status === 'opened_in_whatsapp' ? 'Confirm' : 'Publish'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quick Actions */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
              <h3 className="font-display text-base font-semibold text-slate-900 pb-2">
                Dashboard Actions
              </h3>

              <button
                onClick={onOpenUpload}
                className="w-full px-4 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left text-sm font-medium text-slate-800 flex items-center justify-between min-h-[44px]"
              >
                <span className="flex items-center gap-2.5">
                  <Upload className="w-4 h-4 text-teal-700" />
                  <span>Upload Media</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={onOpenCreateFolder}
                className="w-full px-4 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left text-sm font-medium text-slate-800 flex items-center justify-between min-h-[44px]"
              >
                <span className="flex items-center gap-2.5">
                  <FolderPlus className="w-4 h-4 text-teal-700" />
                  <span>Create Folder</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={onStartTodaySchedule}
                className="w-full px-4 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left text-sm font-medium text-slate-800 flex items-center justify-between min-h-[44px]"
              >
                <span className="flex items-center gap-2.5">
                  <Play className="w-4 h-4 text-teal-700" />
                  <span>Start / Refresh Today&apos;s Queue</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => onNavigate('queue')}
                className="w-full px-4 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left text-sm font-medium text-slate-800 flex items-center justify-between min-h-[44px]"
              >
                <span className="flex items-center gap-2.5">
                  <ListChecks className="w-4 h-4 text-teal-700" />
                  <span>View Publishing Queue</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => onNavigate('schedule')}
                className="w-full px-4 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-left text-sm font-medium text-slate-800 flex items-center justify-between min-h-[44px]"
              >
                <span className="flex items-center gap-2.5">
                  <SlidersHorizontal className="w-4 h-4 text-teal-700" />
                  <span>Manage Priorities</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
};

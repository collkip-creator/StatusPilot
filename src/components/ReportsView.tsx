import React, { useMemo, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import {
  Folder,
  MediaItem,
  PublicationHistory,
  PublishingQueueItem,
  QueueStatus,
} from '../types/statuspilot';

interface ReportsViewProps {
  mediaItems: MediaItem[];
  folders: Folder[];
  history: PublicationHistory[];
  todayQueue: PublishingQueueItem[];
  effectiveNow: number;
  onCorrectHistoryRecord: (
    historyId: string,
    status: QueueStatus,
    userConfirmed: boolean,
  ) => Promise<void>;
}

type RangeFilter = 'today' | 'week' | 'month' | 'all';

export const ReportsView: React.FC<ReportsViewProps> = ({
  mediaItems,
  folders,
  history,
  todayQueue,
  effectiveNow,
  onCorrectHistoryRecord,
}) => {
  const [range, setRange] = useState<RangeFilter>('week');

  const mediaById = new Map(mediaItems.map((m) => [m.id, m]));
  const folderById = new Map(folders.map((f) => [f.id, f]));

  const filteredHistory = useMemo(() => {
    const msMap: Record<RangeFilter, number> = {
      today: 24 * 60 * 60 * 1000,
      week: 7 * 24 * 60 * 60 * 1000,
      month: 30 * 24 * 60 * 60 * 1000,
      all: Infinity,
    };
    const cutoff = effectiveNow - msMap[range];
    return history.filter((h) => {
      const ts = h.publishedAt ?? h.openedAt ?? h.scheduledAt;
      return range === 'all' ? true : ts >= cutoff;
    });
  }, [history, range, effectiveNow]);

  const confirmedCount = filteredHistory.filter((h) => h.userConfirmed).length;
  const skippedCount = filteredHistory.filter(
    (h) => h.publicationStatus === 'skipped',
  ).length;
  const failedCount = filteredHistory.filter(
    (h) => h.publicationStatus === 'failed_to_launch',
  ).length;
  const upcomingCount = todayQueue.filter(
    (q) => q.status === 'ready' || q.status === 'scheduled' || q.status === 'waiting',
  ).length;

  // Folder Distribution Chart Data
  const folderDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const h of filteredHistory) {
      if (!h.userConfirmed) continue;
      const name = folderById.get(h.folderId)?.name ?? 'General';
      counts[name] = (counts[name] ?? 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [filteredHistory, folderById]);

  const maxFolderCount = Math.max(1, ...folderDistribution.map(([, c]) => c));

  // Daily Activity (last 7 days)
  const dailyActivity = useMemo(() => {
    const buckets: Array<{ label: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(effectiveNow - i * 86400000);
      const dayKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString([], { weekday: 'short' });
      const count = history.filter((h) => {
        if (!h.userConfirmed || !h.publishedAt) return false;
        return new Date(h.publishedAt).toISOString().slice(0, 10) === dayKey;
      }).length;
      buckets.push({ label, count });
    }
    return buckets;
  }, [history, effectiveNow]);

  const maxDailyCount = Math.max(1, ...dailyActivity.map((b) => b.count));

  // Most advertised products
  const topProducts = useMemo(() => {
    return [...mediaItems]
      .filter((m) => m.publicationCount > 0)
      .sort((a, b) => b.publicationCount - a.publicationCount)
      .slice(0, 6);
  }, [mediaItems]);

  return (
    <div className="space-y-6">
      {/* Scope & Honest Measurement Notice */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 text-xs text-slate-600">
          <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <span>
            Reports reflect your <strong className="text-slate-900">StatusPilot publication activity</strong> and confirmed posting cadence—not WhatsApp audience view counts or reach metrics.
          </span>
        </div>

        <div className="inline-flex p-1 bg-slate-100 rounded-xl shrink-0">
          {[
            { id: 'today', label: '24h' },
            { id: 'week', label: '7 Days' },
            { id: 'month', label: '30 Days' },
            { id: 'all', label: 'All Time' },
          ].map((opt) => (
            <button
              key={opt.id}
              onClick={() => setRange(opt.id as RangeFilter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                range === opt.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Content Uploaded</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1">
            {mediaItems.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Confirmed Published</div>
          <div className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
            {confirmedCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Upcoming Today</div>
          <div className="font-mono text-2xl font-semibold text-teal-700 tabular-nums mt-1">
            {upcomingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Skipped</div>
          <div className="font-mono text-2xl font-semibold text-slate-700 tabular-nums mt-1">
            {skippedCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Failed Attempts</div>
          <div className="font-mono text-2xl font-semibold text-red-700 tabular-nums mt-1">
            {failedCount}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            7-Day Confirmed Publication Activity
          </h3>
          <div className="h-44 flex items-end gap-3 pt-4">
            {dailyActivity.map((bar, i) => {
              const heightPct = Math.round((bar.count / maxDailyCount) * 100);
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    {bar.count}
                  </span>
                  <div className="w-full max-w-[36px] bg-slate-100 rounded-t-md h-28 flex items-end overflow-hidden">
                    <div
                      className="w-full bg-[#0B192C] rounded-t-md transition-all"
                      style={{ height: `${Math.max(bar.count > 0 ? 12 : 0, heightPct)}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-slate-500">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Folder-Level Publication Distribution
          </h3>
          {folderDistribution.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Confirm publications in your queue to see folder distribution.
            </p>
          ) : (
            <div className="space-y-3">
              {folderDistribution.map(([name, count]) => (
                <div key={name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-800">{name}</span>
                    <span className="font-mono text-slate-600 tabular-nums">{count}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600"
                      style={{ width: `${Math.round((count / maxFolderCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Most Advertised Products */}
      {topProducts.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Most Frequently Advertised Products
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {topProducts.map((p) => (
              <div key={p.id} className="px-6 py-3 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium text-slate-900">{p.name}</span>
                  <span className="text-xs text-slate-500 ml-2">
                    {p.lastPublishedAt
                      ? `Last posted ${new Date(p.lastPublishedAt).toLocaleDateString()}`
                      : ''}
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                  {p.publicationCount} posts
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Full Publication History Log with 24h Expiry & Manual Record Correction */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Publication History &amp; 24-Hour Status Expiry Log
          </h3>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No publication events recorded in this timeframe yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Folder</th>
                  <th className="py-3 px-4 font-medium">Event Time</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">24h Est. Expiry</th>
                  <th className="py-3 px-4 font-medium text-right">Correction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((rec) => {
                  const media = mediaById.get(rec.mediaItemId);
                  const folder = folderById.get(rec.folderId);
                  const isExpired =
                    rec.estimatedExpiryAt !== null && effectiveNow > rec.estimatedExpiryAt;

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {media?.name ?? 'Deleted Product'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{folder?.name ?? 'General'}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                        {new Date(
                          rec.publishedAt ?? rec.openedAt ?? rec.scheduledAt,
                        ).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            rec.userConfirmed
                              ? 'text-emerald-700 font-medium'
                              : rec.publicationStatus === 'opened_in_whatsapp'
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {rec.userConfirmed
                            ? 'Confirmed Published'
                            : rec.publicationStatus.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                        {rec.estimatedExpiryAt
                          ? isExpired
                            ? 'Expired (24h elapsed)'
                            : new Date(rec.estimatedExpiryAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {!rec.userConfirmed ? (
                          <button
                            onClick={() =>
                              onCorrectHistoryRecord(rec.id, 'confirmed_published', true)
                            }
                            className="text-teal-700 font-medium hover:underline inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark Confirmed</span>
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              onCorrectHistoryRecord(rec.id, 'skipped', false)
                            }
                            className="text-slate-500 hover:text-slate-800 hover:underline"
                          >
                            Unconfirm
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

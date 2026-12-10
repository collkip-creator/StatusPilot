import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Megaphone,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AICampaignSuggestion,
  Campaign,
  DistributionMode,
  Folder,
  MediaItem,
  PublishingSchedule,
  UserProfile,
} from '../types/statuspilot';

interface ScheduleAndRulesViewProps {
  userProfile: UserProfile;
  schedule: PublishingSchedule;
  folders: Folder[];
  mediaItems: MediaItem[];
  campaigns: Campaign[];
  currentDateKey: string;
  onUpdateUserProfile: (updater: (prev: UserProfile) => UserProfile) => Promise<void>;
  onUpdateSchedule: (updater: (prev: PublishingSchedule) => PublishingSchedule) => Promise<void>;
  onUpdateFolder: (folder: Folder) => Promise<void>;
  onReorderFolders: (orderedIds: string[]) => Promise<void>;
  onUpsertCampaign: (campaign: Campaign) => Promise<void>;
  onDeleteCampaign: (id: string) => Promise<void>;
  onRegenerateQueue: () => Promise<void>;
}

const WEEKDAYS = [
  { id: 0, label: 'Sun' },
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
];

export const ScheduleAndRulesView: React.FC<ScheduleAndRulesViewProps> = ({
  userProfile,
  schedule,
  folders,
  mediaItems,
  campaigns,
  currentDateKey,
  onUpdateUserProfile,
  onUpdateSchedule,
  onUpdateFolder,
  onReorderFolders,
  onUpsertCampaign,
  onDeleteCampaign,
  onRegenerateQueue,
}) => {
  const [activeTab, setActiveTab] = useState<'schedule' | 'priorities' | 'campaigns'>('schedule');
  const [customTimeInput, setCustomTimeInput] = useState('09:30');

  // Campaign Modal
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [campName, setCampName] = useState('');
  const [campStart, setCampStart] = useState(currentDateKey);
  const [campEnd, setCampEnd] = useState(currentDateKey);
  const [campPriority, setCampPriority] = useState(1);
  const [campAlloc, setCampAlloc] = useState(2);
  const [campCaption, setCampCaption] = useState('');
  const [campFolderIds, setCampFolderIds] = useState<string[]>([]);
  const [campMediaIds, setCampMediaIds] = useState<string[]>([]);

  // AI Campaign Suggestion
  const [aiCampLoading, setAiCampLoading] = useState(false);
  const [aiCampError, setAiCampError] = useState<string | null>(null);
  const [aiCampSuggestion, setAiCampSuggestion] = useState<AICampaignSuggestion | null>(null);

  const totalAllocation = folders
    .filter((f) => f.isActive)
    .reduce((sum, f) => sum + f.dailyAllocation, 0);

  const movePriority = async (folderId: string, dir: -1 | 1) => {
    const idx = folders.findIndex((f) => f.id === folderId);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= folders.length) return;
    const ids = folders.map((f) => f.id);
    const [removed] = ids.splice(idx, 1);
    ids.splice(swap, 0, removed);
    await onReorderFolders(ids);
  };

  const openNewCampaign = () => {
    setEditingCampaign(null);
    setCampName('');
    setCampStart(currentDateKey);
    const endDate = new Date(currentDateKey);
    endDate.setDate(endDate.getDate() + 5);
    setCampEnd(endDate.toISOString().slice(0, 10));
    setCampPriority(1);
    setCampAlloc(3);
    setCampCaption('');
    setCampFolderIds([]);
    setCampMediaIds([]);
    setCampaignModalOpen(true);
  };

  const openEditCampaign = (c: Campaign) => {
    setEditingCampaign(c);
    setCampName(c.name);
    setCampStart(c.startDate);
    setCampEnd(c.endDate);
    setCampPriority(c.priority);
    setCampAlloc(c.dailyAllocation);
    setCampCaption(c.promotionalCaption);
    setCampFolderIds(c.folderIds);
    setCampMediaIds(c.mediaIds);
    setCampaignModalOpen(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campName.trim()) return;
    const campaign: Campaign = {
      id: editingCampaign?.id ?? `camp-${Date.now()}`,
      name: campName.trim(),
      startDate: campStart,
      endDate: campEnd,
      priority: Math.max(1, campPriority),
      dailyAllocation: Math.max(1, campAlloc),
      promotionalCaption: campCaption.trim(),
      folderIds: campFolderIds,
      mediaIds: campMediaIds,
      isActive: editingCampaign?.isActive ?? true,
      createdAt: editingCampaign?.createdAt ?? Date.now(),
    };
    await onUpsertCampaign(campaign);
    setCampaignModalOpen(false);
    await onRegenerateQueue();
  };

  const handleRequestAICampaign = async () => {
    setAiCampLoading(true);
    setAiCampError(null);
    setAiCampSuggestion(null);
    try {
      const res = await fetch('/api/ai/suggest-campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: userProfile.businessName,
          businessCategory: userProfile.businessCategory,
          products: mediaItems.map((m) => ({
            id: m.id,
            name: m.name,
            price: m.price,
            publicationCount: m.publicationCount,
            lastPublishedAt: m.lastPublishedAt,
            availabilityStatus: m.availabilityStatus,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate campaign idea.');
      setAiCampSuggestion(data as AICampaignSuggestion);
    } catch (err) {
      setAiCampError(err instanceof Error ? err.message : 'AI Campaign service unavailable.');
    } finally {
      setAiCampLoading(false);
    }
  };

  const applyAISuggestionToNewCampaign = () => {
    if (!aiCampSuggestion) return;
    setEditingCampaign(null);
    setCampName(aiCampSuggestion.campaignName);
    setCampCaption(aiCampSuggestion.promotionalCaption);
    setCampStart(currentDateKey);
    const endDate = new Date(currentDateKey);
    endDate.setDate(endDate.getDate() + 4);
    setCampEnd(endDate.toISOString().slice(0, 10));
    setCampPriority(1);
    setCampAlloc(3);
    setCampFolderIds([]);
    setCampMediaIds(aiCampSuggestion.recommendedProductIds);
    setAiCampSuggestion(null);
    setCampaignModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Segmented Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
          {[
            { id: 'schedule', label: 'Daily Schedule & Cooldown' },
            { id: 'priorities', label: 'Priority & Allocation Matrix' },
            { id: 'campaigns', label: 'Campaigns' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as 'schedule' | 'priorities' | 'campaigns')}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          onClick={onRegenerateQueue}
          className="px-4 py-2 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-xs font-medium min-h-[40px]"
        >
          Apply &amp; Rebuild Queue
        </button>
      </div>

      {/* Tab 1: Schedule & Rotation Policy */}
      {activeTab === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daily Limits &amp; Time Window
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Maximum Statuses Per Day
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {[5, 10, 15, 20].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={async () => {
                      await onUpdateSchedule((s) => ({ ...s, dailyLimit: val }));
                    }}
                    className={`px-3.5 py-2 rounded-lg text-xs font-mono font-medium border ${
                      schedule.dailyLimit === val
                        ? 'bg-[#0B192C] text-white border-[#0B192C]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {val}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={schedule.dailyLimit}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({
                      ...s,
                      dailyLimit: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-20 px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={schedule.startTime}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({ ...s, startTime: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  value={schedule.endTime}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({ ...s, endTime: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Min Interval (m)
                </label>
                <input
                  type="number"
                  min={15}
                  max={360}
                  value={schedule.minimumIntervalMinutes}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({
                      ...s,
                      minimumIntervalMinutes: Math.max(15, Number(e.target.value) || 30),
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Distribution Mode
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'auto', label: 'Automatic' },
                  { id: 'equal', label: 'Equal Intervals' },
                  { id: 'custom', label: 'Custom Times' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      onUpdateSchedule((s) => ({
                        ...s,
                        distributionMode: m.id as DistributionMode,
                      }))
                    }
                    className={`py-2 px-3 rounded-lg text-xs font-medium border ${
                      schedule.distributionMode === m.id
                        ? 'bg-teal-50 border-teal-600 text-teal-900'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {schedule.distributionMode === 'custom' && (
              <div className="space-y-2 pt-1">
                <div className="flex gap-2">
                  <input
                    type="time"
                    value={customTimeInput}
                    onChange={(e) => setCustomTimeInput(e.target.value)}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSchedule((s) => ({
                        ...s,
                        customTimes: Array.from(new Set([...s.customTimes, customTimeInput])).sort(),
                      }))
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#0B192C] text-white text-xs font-medium"
                  >
                    Add Slot
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {schedule.customTimes.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        onUpdateSchedule((s) => ({
                          ...s,
                          customTimes: s.customTimes.filter((x) => x !== t),
                        }))
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 text-xs font-mono text-slate-700 hover:bg-red-50 hover:text-red-700"
                    >
                      {t} ×
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Publishing Days
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d) => {
                  const active = schedule.publishingDays.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        onUpdateSchedule((s) => ({
                          ...s,
                          publishingDays: active
                            ? s.publishingDays.filter((x) => x !== d.id)
                            : [...s.publishingDays, d.id].sort(),
                        }))
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                        active
                          ? 'bg-[#0B192C] text-white border-[#0B192C]'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Cooldown &amp; Rotation Rules
            </h2>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Standard Cooldown (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={schedule.defaultCooldownDays}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({
                      ...s,
                      defaultCooldownDays: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Wait period before repeating standard products.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Priority Cooldown (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={schedule.priorityCooldownDays}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({
                      ...s,
                      priorityCooldownDays: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Shorter wait for High / Urgent items.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userProfile.excludeOutOfStock}
                  onChange={(e) =>
                    onUpdateUserProfile((u) => ({
                      ...u,
                      excludeOutOfStock: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-teal-600"
                />
                <div>
                  <div className="text-sm font-medium text-slate-800">
                    Automatically exclude Out-of-Stock items
                  </div>
                  <div className="text-xs text-slate-500">
                    Out-of-stock and discontinued products are omitted from new queues.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userProfile.prioritizeNewArrivals}
                  onChange={(e) =>
                    onUpdateUserProfile((u) => ({
                      ...u,
                      prioritizeNewArrivals: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-teal-600"
                />
                <div>
                  <div className="text-sm font-medium text-slate-800">
                    Boost unpublished New Arrivals
                  </div>
                  <div className="text-xs text-slate-500">
                    Products with 0 publications receive preferential rotation scores.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={userProfile.allowCooldownReuseFallback}
                  onChange={(e) =>
                    onUpdateUserProfile((u) => ({
                      ...u,
                      allowCooldownReuseFallback: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-teal-600"
                />
                <div>
                  <div className="text-sm font-medium text-slate-800">
                    Allow reusing older items if fresh inventory runs low
                  </div>
                  <div className="text-xs text-slate-500">
                    Prevents empty daily slots when all products are inside cooldown windows.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={schedule.weekendPublishing}
                  onChange={(e) =>
                    onUpdateSchedule((s) => ({
                      ...s,
                      weekendPublishing: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-teal-600"
                />
                <div>
                  <div className="text-sm font-medium text-slate-800">
                    Enable weekend publishing
                  </div>
                  <div className="text-xs text-slate-500">
                    Allow Saturday and Sunday queue generation when selected above.
                  </div>
                </div>
              </label>
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Folder Priority & Daily Allocation Matrix */}
      {activeTab === 'priorities' && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Folder Priority &amp; Daily Allocation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                If a folder has fewer eligible products than its allocation, unused slots automatically redistribute to active folders below.
              </p>
            </div>
            <div className="font-mono text-xs text-slate-700 tabular-nums">
              Configured sum: <strong>{totalAllocation}</strong> / {schedule.dailyLimit} daily cap
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50">
                  <th className="py-3 px-4 font-medium">Priority</th>
                  <th className="py-3 px-4 font-medium">Folder Name</th>
                  <th className="py-3 px-4 font-medium">Daily Allocation</th>
                  <th className="py-3 px-4 font-medium">Always Eligible</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {folders.map((folder, index) => (
                  <tr key={folder.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      #{folder.priority}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{folder.name}</td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={folder.dailyAllocation}
                        onChange={(e) =>
                          onUpdateFolder({
                            ...folder,
                            dailyAllocation: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={folder.alwaysEligible}
                        onChange={(e) =>
                          onUpdateFolder({ ...folder, alwaysEligible: e.target.checked })
                        }
                        className="h-4 w-4 accent-teal-600"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <button
                        onClick={() =>
                          onUpdateFolder({ ...folder, isActive: !folder.isActive })
                        }
                        className={`text-xs font-medium ${
                          folder.isActive ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {folder.isActive ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1">
                      <button
                        onClick={() => movePriority(folder.id, -1)}
                        disabled={index === 0}
                        className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                        aria-label="Move priority up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => movePriority(folder.id, 1)}
                        disabled={index === folders.length - 1}
                        className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                        aria-label="Move priority down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 3: Campaigns */}
      {activeTab === 'campaigns' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Advertising Campaigns
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Active campaigns temporarily elevate priority and reserve daily slots. Normal folder priorities resume automatically when a campaign ends.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleRequestAICampaign}
                disabled={aiCampLoading}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
              >
                <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                <span>{aiCampLoading ? 'Thinking...' : 'Suggest Campaign Idea'}</span>
              </button>
              <button
                onClick={openNewCampaign}
                className="px-4 py-2 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Campaign</span>
              </button>
            </div>
          </div>

          {aiCampError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
              <span>{aiCampError}</span>
              <button
                type="button"
                disabled={aiCampLoading}
                onClick={handleRequestAICampaign}
                className="px-2.5 py-1 rounded bg-red-700 text-white font-medium hover:bg-red-800 shrink-0 disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          {aiCampSuggestion && (
            <div className="bg-white border border-teal-300 rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-semibold text-teal-800">
                AI Campaign Suggestion — Review Before Creating
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {aiCampSuggestion.campaignName}
              </div>
              <p className="text-xs text-slate-600">{aiCampSuggestion.rationale}</p>
              <div className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                Suggested Caption: &quot;{aiCampSuggestion.promotionalCaption}&quot;
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={applyAISuggestionToNewCampaign}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
                >
                  Use This Campaign
                </button>
                <button
                  onClick={() => setAiCampSuggestion(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-600"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {campaigns.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <Megaphone className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600">
                No promotional campaigns configured yet.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {campaigns.map((camp) => {
                const isRunningToday =
                  camp.isActive &&
                  camp.startDate <= currentDateKey &&
                  camp.endDate >= currentDateKey;
                return (
                  <div
                    key={camp.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {camp.name}
                        </h3>
                        <div className="text-xs text-slate-500 font-mono mt-0.5">
                          {camp.startDate} → {camp.endDate} · {camp.dailyAllocation}/day
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          onUpsertCampaign({ ...camp, isActive: !camp.isActive })
                        }
                        className={`text-xs font-medium ${
                          isRunningToday
                            ? 'text-emerald-700'
                            : camp.isActive
                              ? 'text-teal-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {isRunningToday
                          ? 'Active Today'
                          : camp.isActive
                            ? 'Scheduled'
                            : 'Paused'}
                      </button>
                    </div>

                    {camp.promotionalCaption && (
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {camp.promotionalCaption}
                      </p>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-500 font-mono">
                        {camp.folderIds.length} folder(s) · {camp.mediaIds.length} product(s)
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => openEditCampaign(camp)}
                          className="text-slate-700 font-medium hover:text-slate-900"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => onDeleteCampaign(camp.id)}
                          className="text-red-700 font-medium hover:text-red-800 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Campaign Modal */}
      {campaignModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCampaign}
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {editingCampaign ? 'Edit Campaign' : 'Create Advertising Campaign'}
              </h3>
              <button
                type="button"
                onClick={() => setCampaignModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Campaign Name
                </label>
                <input
                  type="text"
                  required
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  placeholder="e.g. Weekend Clearance Sale"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={campStart}
                    onChange={(e) => setCampStart(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={campEnd}
                    onChange={(e) => setCampEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Campaign Priority (1 highest)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={campPriority}
                    onChange={(e) => setCampPriority(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Daily Allocation
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={campAlloc}
                    onChange={(e) => setCampAlloc(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Promotional Caption
                </label>
                <textarea
                  rows={2}
                  value={campCaption}
                  onChange={(e) => setCampCaption(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Included Folders
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {folders.map((f) => {
                    const active = campFolderIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setCampFolderIds((prev) =>
                            active ? prev.filter((x) => x !== f.id) : [...prev, f.id],
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-[#0B192C] text-white border-[#0B192C]'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Specific Products ({campMediaIds.length} selected)
                </label>
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {mediaItems.map((m) => {
                    const checked = campMediaIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCampMediaIds((prev) =>
                              checked ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                            )
                          }
                          className="h-3.5 w-3.5 accent-teal-600"
                        />
                        <span className="truncate text-slate-800">{m.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCampaignModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 bg-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800"
              >
                Save Campaign
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

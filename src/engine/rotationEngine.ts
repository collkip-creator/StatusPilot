import {
  Campaign,
  Folder,
  MediaFolderAssociation,
  MediaItem,
  PublishingQueueItem,
  PublishingSchedule,
  QueueGenerationResult,
  UserProfile,
} from '../types/statuspilot';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getEffectiveNow(simulatedOffsetDays = 0): number {
  return Date.now() + simulatedOffsetDays * MS_PER_DAY;
}

export function getDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 8 * 60;
  return h * 60 + m;
}

export function isItemUnderCooldown(
  item: MediaItem,
  schedule: PublishingSchedule,
  effectiveNow: number,
): boolean {
  if (!item.lastPublishedAt) return false;
  const isPriorityBoosted =
    item.priority === 'high' ||
    item.priority === 'urgent' ||
    (item.temporaryPriorityUntil !== null && item.temporaryPriorityUntil > effectiveNow);

  const effectiveCooldownDays = isPriorityBoosted
    ? Math.min(item.cooldownDays, schedule.priorityCooldownDays)
    : item.cooldownDays || schedule.defaultCooldownDays;

  if (effectiveCooldownDays <= 0) return false;
  const elapsedMs = effectiveNow - item.lastPublishedAt;
  return elapsedMs < effectiveCooldownDays * MS_PER_DAY;
}

export function isItemAvailableForQueue(
  item: MediaItem,
  userProfile: UserProfile,
): boolean {
  if (item.missingFile) return false;
  if (item.availabilityStatus === 'discontinued') return false;
  if (userProfile.excludeOutOfStock && item.availabilityStatus === 'out_of_stock') {
    return false;
  }
  return true;
}

function computeTimeSlots(
  count: number,
  schedule: PublishingSchedule,
  effectiveNow: number,
): number[] {
  if (count <= 0) return [];
  const dayBase = new Date(effectiveNow);
  dayBase.setHours(0, 0, 0, 0);
  const baseMs = dayBase.getTime();

  if (schedule.distributionMode === 'custom' && schedule.customTimes.length > 0) {
    const sorted = [...schedule.customTimes].sort();
    const slots: number[] = [];
    for (let i = 0; i < count; i++) {
      const timeStr = sorted[i % sorted.length];
      const mins = parseTimeToMinutes(timeStr);
      slots.push(baseMs + mins * 60 * 1000 + Math.floor(i / sorted.length) * 15 * 60 * 1000);
    }
    return slots.sort((a, b) => a - b);
  }

  const startMins = parseTimeToMinutes(schedule.startTime);
  const endMins = Math.max(startMins + 60, parseTimeToMinutes(schedule.endTime));
  const windowMins = endMins - startMins;

  if (count === 1) {
    return [baseMs + startMins * 60 * 1000];
  }

  const minInterval = Math.max(15, schedule.minimumIntervalMinutes);
  const rawStep = Math.floor(windowMins / Math.max(1, count - 1));
  const stepMins =
    schedule.distributionMode === 'equal'
      ? Math.max(minInterval, Math.floor(windowMins / count))
      : Math.max(15, Math.min(rawStep, Math.max(minInterval, rawStep)));

  const slots: number[] = [];
  for (let i = 0; i < count; i++) {
    const mins = Math.min(endMins, startMins + i * stepMins);
    slots.push(baseMs + mins * 60 * 1000);
  }
  return slots;
}

function scoreMediaCandidate(
  item: MediaItem,
  folder: Folder,
  activeCampaign: Campaign | null,
  userProfile: UserProfile,
  effectiveNow: number,
  underCooldown: boolean,
): number {
  let score = 1000;

  // Folder priority (1 is highest)
  score += Math.max(0, 200 - folder.priority * 20);

  // Campaign boost
  if (activeCampaign) {
    score += 300 - activeCampaign.priority * 15;
  }

  // Individual product priority & temporary boost
  if (item.temporaryPriorityUntil && item.temporaryPriorityUntil > effectiveNow) {
    score += 220;
  }
  if (item.priority === 'urgent') score += 180;
  else if (item.priority === 'high') score += 110;

  // New arrival bonus (never published yet)
  if (userProfile.prioritizeNewArrivals && item.publicationCount === 0) {
    score += 140;
  }

  // Recency & frequency rotation (prefer less recently published and lower count)
  if (item.lastPublishedAt) {
    const daysSinceLast = Math.max(0, (effectiveNow - item.lastPublishedAt) / MS_PER_DAY);
    score += Math.min(160, daysSinceLast * 18);
  } else {
    score += 160;
  }

  score -= Math.min(120, item.publicationCount * 12);

  if (underCooldown) {
    score -= 600;
  }

  return score;
}

export function generateDailyQueue(params: {
  userProfile: UserProfile;
  folders: Folder[];
  mediaItems: MediaItem[];
  associations: MediaFolderAssociation[];
  schedule: PublishingSchedule;
  campaigns: Campaign[];
  existingQueue: PublishingQueueItem[];
}): QueueGenerationResult {
  const {
    userProfile,
    folders,
    mediaItems,
    associations,
    schedule,
    campaigns,
    existingQueue,
  } = params;

  const effectiveNow = getEffectiveNow(schedule.simulatedDateOffsetDays);
  const dateKey = getDateKey(effectiveNow);
  const warnings: string[] = [];

  // Preserve already completed/opened/skipped items for today
  const preservedToday = existingQueue.filter(
    (q) =>
      q.scheduledDateKey === dateKey &&
      (q.status === 'confirmed_published' ||
        q.status === 'opened_in_whatsapp' ||
        q.status === 'skipped' ||
        q.status === 'failed_to_launch'),
  );

  // Check if schedule is stopped for today or day of week disabled
  const dayOfWeek = new Date(effectiveNow).getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  if (schedule.stoppedDate === dateKey) {
    warnings.push("Today's schedule has been stopped. Resume schedule to generate new slots.");
    return {
      items: preservedToday,
      warnings,
      shortfallCount: 0,
      redistributedSlots: 0,
    };
  }

  if (!schedule.isActive) {
    warnings.push('Publishing schedule is currently inactive.');
    return { items: preservedToday, warnings, shortfallCount: 0, redistributedSlots: 0 };
  }

  if ((!schedule.weekendPublishing && isWeekend) || !schedule.publishingDays.includes(dayOfWeek)) {
    warnings.push('Publishing is disabled for this day of the week.');
    return { items: preservedToday, warnings, shortfallCount: 0, redistributedSlots: 0 };
  }

  const remainingDailyCapacity = Math.max(0, schedule.dailyLimit - preservedToday.length);
  if (remainingDailyCapacity === 0) {
    return {
      items: preservedToday,
      warnings,
      shortfallCount: 0,
      redistributedSlots: 0,
    };
  }

  const mediaById = new Map(mediaItems.map((m) => [m.id, m]));
  const folderById = new Map(folders.map((f) => [f.id, f]));

  // Build folder -> eligible media list
  const folderMediaMap = new Map<string, MediaItem[]>();
  for (const folder of folders) {
    folderMediaMap.set(folder.id, []);
  }
  for (const assoc of associations) {
    const item = mediaById.get(assoc.mediaItemId);
    if (item && folderMediaMap.has(assoc.folderId)) {
      folderMediaMap.get(assoc.folderId)!.push(item);
    }
  }

  // Prevent immediate repeat of the most recently published/preserved items
  const usedMediaIds = new Set<string>(preservedToday.map((q) => q.mediaItemId));

  // Find active campaigns for today
  const activeCampaigns = campaigns
    .filter((c) => c.isActive && c.startDate <= dateKey && c.endDate >= dateKey)
    .sort((a, b) => a.priority - b.priority);

  const selectedSelections: Array<{
    item: MediaItem;
    folderId: string;
    campaignId: string | null;
    score: number;
    reason: string;
  }> = [];

  let redistributedSlots = 0;

  // Step 1: Allocate active campaign slots first
  for (const campaign of activeCampaigns) {
    if (selectedSelections.length >= remainingDailyCapacity) break;
    let allocatedForCampaign = 0;
    const candidateIds = new Set<string>(campaign.mediaIds);
    for (const fId of campaign.folderIds) {
      for (const m of folderMediaMap.get(fId) ?? []) {
        candidateIds.add(m.id);
      }
    }

    const candidates = Array.from(candidateIds)
      .map((id) => mediaById.get(id))
      .filter((m): m is MediaItem => Boolean(m))
      .filter((m) => !usedMediaIds.has(m.id) && isItemAvailableForQueue(m, userProfile));

    const freshCandidates = candidates.filter(
      (m) => !isItemUnderCooldown(m, schedule, effectiveNow),
    );
    const pool =
      freshCandidates.length > 0
        ? freshCandidates
        : userProfile.allowCooldownReuseFallback
          ? candidates
          : [];

    pool.sort((a, b) => {
      const fA = folders[0];
      const sA = scoreMediaCandidate(a, fA, campaign, userProfile, effectiveNow, isItemUnderCooldown(a, schedule, effectiveNow));
      const sB = scoreMediaCandidate(b, fA, campaign, userProfile, effectiveNow, isItemUnderCooldown(b, schedule, effectiveNow));
      return sB - sA;
    });

    for (const candidate of pool) {
      if (
        allocatedForCampaign >= campaign.dailyAllocation ||
        selectedSelections.length >= remainingDailyCapacity
      ) {
        break;
      }
      const primaryFolder =
        associations.find((a) => a.mediaItemId === candidate.id)?.folderId ??
        campaign.folderIds[0] ??
        folders[0]?.id ??
        'general';

      usedMediaIds.add(candidate.id);
      allocatedForCampaign++;
      selectedSelections.push({
        item: candidate,
        folderId: primaryFolder,
        campaignId: campaign.id,
        score: 2000 - campaign.priority * 10,
        reason: `Campaign: ${campaign.name}`,
      });
    }
  }

  // Step 2: Folder priority allocation pass
  const activeFolders = folders
    .filter((f) => f.isActive)
    .sort((a, b) => a.priority - b.priority);

  let unfulfilledFromFolders = 0;

  for (const folder of activeFolders) {
    if (selectedSelections.length >= remainingDailyCapacity) break;
    const targetAllocation = Math.max(0, folder.dailyAllocation);
    if (targetAllocation === 0 && !folder.alwaysEligible) continue;

    const allFolderItems = (folderMediaMap.get(folder.id) ?? []).filter(
      (m) => !usedMediaIds.has(m.id) && isItemAvailableForQueue(m, userProfile),
    );

    const eligibleItems = allFolderItems.filter(
      (m) => !isItemUnderCooldown(m, schedule, effectiveNow),
    );

    if (eligibleItems.length === 0 && allFolderItems.length === 0 && targetAllocation > 0) {
      warnings.push(`Folder "${folder.name}" has no eligible products; unused slots redistributed.`);
    }

    const pool =
      eligibleItems.length > 0
        ? eligibleItems
        : userProfile.allowCooldownReuseFallback
          ? allFolderItems
          : [];

    pool.sort((a, b) => {
      const sA = scoreMediaCandidate(a, folder, null, userProfile, effectiveNow, isItemUnderCooldown(a, schedule, effectiveNow));
      const sB = scoreMediaCandidate(b, folder, null, userProfile, effectiveNow, isItemUnderCooldown(b, schedule, effectiveNow));
      return sB - sA;
    });

    let pickedForFolder = 0;
    for (const candidate of pool) {
      if (
        pickedForFolder >= targetAllocation ||
        selectedSelections.length >= remainingDailyCapacity
      ) {
        break;
      }
      usedMediaIds.add(candidate.id);
      pickedForFolder++;
      const cooldownReused = isItemUnderCooldown(candidate, schedule, effectiveNow);
      selectedSelections.push({
        item: candidate,
        folderId: folder.id,
        campaignId: null,
        score: scoreMediaCandidate(candidate, folder, null, userProfile, effectiveNow, cooldownReused),
        reason: cooldownReused
          ? `${folder.name} · Reused (cooldown fallback)`
          : `${folder.name} · Priority ${folder.priority}`,
      });
    }

    if (pickedForFolder < targetAllocation) {
      unfulfilledFromFolders += targetAllocation - pickedForFolder;
    }
  }

  // Step 3: Redistribution pass if capacity remains (from empty folders or dailyLimit > sum of allocations)
  if (selectedSelections.length < remainingDailyCapacity) {
    const remainingPool: Array<{
      item: MediaItem;
      folder: Folder;
      underCooldown: boolean;
      score: number;
    }> = [];

    for (const folder of activeFolders) {
      const items = (folderMediaMap.get(folder.id) ?? []).filter(
        (m) => !usedMediaIds.has(m.id) && isItemAvailableForQueue(m, userProfile),
      );
      for (const item of items) {
        const underCooldown = isItemUnderCooldown(item, schedule, effectiveNow);
        if (underCooldown && !userProfile.allowCooldownReuseFallback) continue;
        remainingPool.push({
          item,
          folder,
          underCooldown,
          score: scoreMediaCandidate(item, folder, null, userProfile, effectiveNow, underCooldown),
        });
      }
    }

    // Also include unassociated active items in fallback
    const defaultFolder = activeFolders[0] ?? folders[0];
    if (defaultFolder) {
      for (const item of mediaItems) {
        if (usedMediaIds.has(item.id) || !isItemAvailableForQueue(item, userProfile)) continue;
        const hasAssoc = associations.some((a) => a.mediaItemId === item.id);
        if (hasAssoc) continue;
        const underCooldown = isItemUnderCooldown(item, schedule, effectiveNow);
        if (underCooldown && !userProfile.allowCooldownReuseFallback) continue;
        remainingPool.push({
          item,
          folder: defaultFolder,
          underCooldown,
          score: scoreMediaCandidate(item, defaultFolder, null, userProfile, effectiveNow, underCooldown) - 100,
        });
      }
    }

    remainingPool.sort((a, b) => b.score - a.score);

    for (const cand of remainingPool) {
      if (selectedSelections.length >= remainingDailyCapacity) break;
      if (usedMediaIds.has(cand.item.id)) continue;
      usedMediaIds.add(cand.item.id);
      if (unfulfilledFromFolders > 0) {
        redistributedSlots++;
        unfulfilledFromFolders--;
      }
      selectedSelections.push({
        item: cand.item,
        folderId: cand.folder.id,
        campaignId: null,
        score: cand.score,
        reason: cand.underCooldown
          ? `${cand.folder.name} · Redistributed (cooldown fallback)`
          : `${cand.folder.name} · Redistributed slot`,
      });
    }
  }

  const shortfallCount = Math.max(0, remainingDailyCapacity - selectedSelections.length);
  if (shortfallCount > 0 && mediaItems.length > 0) {
    warnings.push(
      `${shortfallCount} daily slot(s) could not be filled because remaining products are on cooldown or unavailable.`,
    );
  }

  // Assign scheduled timestamps
  const totalSlots = preservedToday.length + selectedSelections.length;
  const allTimes = computeTimeSlots(totalSlots, schedule, effectiveNow);
  const newTimes = allTimes.slice(preservedToday.length);

  const generatedItems: PublishingQueueItem[] = selectedSelections.map((sel, idx) => {
    const scheduledAt = newTimes[idx] ?? effectiveNow + idx * 60 * 60 * 1000;
    const isFirstReady =
      idx === 0 &&
      !preservedToday.some((p) => p.status === 'ready' || p.status === 'opened_in_whatsapp');
    return {
      id: `q-${dateKey}-${sel.item.id}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      mediaItemId: sel.item.id,
      folderId: folderById.has(sel.folderId) ? sel.folderId : folders[0]?.id ?? 'general',
      campaignId: sel.campaignId,
      scheduledAt,
      scheduledDateKey: dateKey,
      status: isFirstReady ? 'ready' : 'scheduled',
      priorityScore: sel.score,
      sequenceNumber: preservedToday.length + idx + 1,
      reason: sel.reason,
    };
  });

  return {
    items: [...preservedToday, ...generatedItems].sort(
      (a, b) => a.sequenceNumber - b.sequenceNumber,
    ),
    warnings,
    shortfallCount,
    redistributedSlots,
  };
}

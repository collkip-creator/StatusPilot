import {
  AppSnapshot,
  Campaign,
  Folder,
  MediaBlobRecord,
  MediaFolderAssociation,
  MediaItem,
  PublicationHistory,
  PublishingQueueItem,
  PublishingSchedule,
  UserProfile,
} from '../types/statuspilot';

const DB_NAME = 'statuspilot_local_db';
const DB_VERSION = 1;

const STORES = {
  userProfile: 'userProfile',
  folders: 'folders',
  mediaItems: 'mediaItems',
  mediaBlobs: 'mediaBlobs',
  associations: 'associations',
  schedule: 'schedule',
  queue: 'queue',
  history: 'history',
  campaigns: 'campaigns',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.userProfile)) {
        db.createObjectStore(STORES.userProfile, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.folders)) {
        db.createObjectStore(STORES.folders, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.mediaItems)) {
        db.createObjectStore(STORES.mediaItems, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.mediaBlobs)) {
        db.createObjectStore(STORES.mediaBlobs, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.associations)) {
        db.createObjectStore(STORES.associations, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.schedule)) {
        db.createObjectStore(STORES.schedule, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.queue)) {
        db.createObjectStore(STORES.queue, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.history)) {
        db.createObjectStore(STORES.history, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.campaigns)) {
        db.createObjectStore(STORES.campaigns, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function getOne<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putOne<T>(storeName: string, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putMany<T>(storeName: string, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const val of values) {
      store.put(val);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteOne(storeName: string, key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function replaceStore<T>(storeName: string, values: T[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const val of values) {
      store.put(val);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createDefaultUserProfile(): UserProfile {
  return {
    id: 'primary-user',
    name: 'Business Owner',
    businessName: '',
    businessCategory: 'Fashion & Apparel',
    whatsappPreference: 'business',
    excludeOutOfStock: true,
    allowCooldownReuseFallback: true,
    prioritizeNewArrivals: true,
    notificationPrefs: {
      enabled: true,
      scheduleStarting: true,
      nextItemReady: true,
      remainingDailyReminder: true,
      emptyFolderAlert: true,
      campaignStarting: true,
      dailyTargetReached: true,
    },
    onboardingComplete: false,
    createdAt: Date.now(),
  };
}

export function createDefaultSchedule(): PublishingSchedule {
  return {
    id: 'primary-schedule',
    dailyLimit: 10,
    startTime: '08:00',
    endTime: '18:00',
    minimumIntervalMinutes: 60,
    distributionMode: 'auto',
    customTimes: [],
    publishingDays: [1, 2, 3, 4, 5, 6],
    weekendPublishing: true,
    isActive: true,
    pausedUntil: null,
    stoppedDate: null,
    defaultCooldownDays: 5,
    priorityCooldownDays: 2,
    simulatedDateOffsetDays: 0,
  };
}

export function createDefaultFolders(): Folder[] {
  const now = Date.now();
  return [
    {
      id: 'folder-priority',
      name: 'Priority Products',
      parentFolderId: null,
      priority: 1,
      dailyAllocation: 3,
      isActive: true,
      alwaysEligible: true,
      createdAt: now,
    },
    {
      id: 'folder-new-arrivals',
      name: 'New Arrivals',
      parentFolderId: null,
      priority: 2,
      dailyAllocation: 3,
      isActive: true,
      alwaysEligible: false,
      createdAt: now + 1,
    },
    {
      id: 'folder-bestsellers',
      name: 'Bestsellers',
      parentFolderId: null,
      priority: 3,
      dailyAllocation: 2,
      isActive: true,
      alwaysEligible: false,
      createdAt: now + 2,
    },
    {
      id: 'folder-discounts',
      name: 'Discounts and Offers',
      parentFolderId: null,
      priority: 4,
      dailyAllocation: 1,
      isActive: true,
      alwaysEligible: false,
      createdAt: now + 3,
    },
    {
      id: 'folder-general',
      name: 'General Products',
      parentFolderId: null,
      priority: 5,
      dailyAllocation: 1,
      isActive: true,
      alwaysEligible: false,
      createdAt: now + 4,
    },
  ];
}

export async function loadAppSnapshot(): Promise<AppSnapshot> {
  const [
    profiles,
    folders,
    mediaItems,
    associations,
    schedules,
    queue,
    history,
    campaigns,
  ] = await Promise.all([
    getAll<UserProfile>(STORES.userProfile),
    getAll<Folder>(STORES.folders),
    getAll<MediaItem>(STORES.mediaItems),
    getAll<MediaFolderAssociation>(STORES.associations),
    getAll<PublishingSchedule>(STORES.schedule),
    getAll<PublishingQueueItem>(STORES.queue),
    getAll<PublicationHistory>(STORES.history),
    getAll<Campaign>(STORES.campaigns),
  ]);

  let userProfile = profiles[0];
  if (!userProfile) {
    userProfile = createDefaultUserProfile();
    await putOne(STORES.userProfile, userProfile);
  }

  let schedule = schedules[0];
  if (!schedule) {
    schedule = createDefaultSchedule();
    await putOne(STORES.schedule, schedule);
  }

  let currentFolders = folders;
  if (currentFolders.length === 0 && !userProfile.onboardingComplete) {
    currentFolders = createDefaultFolders();
    await putMany(STORES.folders, currentFolders);
  }

  return {
    userProfile,
    folders: currentFolders.sort((a, b) => a.priority - b.priority),
    mediaItems: mediaItems.sort((a, b) => b.createdAt - a.createdAt),
    associations,
    schedule,
    queue: queue.sort((a, b) => a.sequenceNumber - b.sequenceNumber),
    history: history.sort(
      (a, b) => (b.publishedAt ?? b.scheduledAt) - (a.publishedAt ?? a.scheduledAt),
    ),
    campaigns: campaigns.sort((a, b) => a.priority - b.priority),
  };
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  await putOne(STORES.userProfile, profile);
}

export async function saveSchedule(schedule: PublishingSchedule): Promise<void> {
  await putOne(STORES.schedule, schedule);
}

export async function saveFolder(folder: Folder): Promise<void> {
  await putOne(STORES.folders, folder);
}

export async function saveFolders(folders: Folder[]): Promise<void> {
  await replaceStore(STORES.folders, folders);
}

export async function deleteFolderRecord(folderId: string): Promise<void> {
  await deleteOne(STORES.folders, folderId);
}

export async function saveMediaItem(item: MediaItem): Promise<void> {
  await putOne(STORES.mediaItems, item);
}

export async function deleteMediaItemRecord(itemId: string): Promise<void> {
  await deleteOne(STORES.mediaItems, itemId);
  await deleteOne(STORES.mediaBlobs, itemId);
}

export async function saveMediaBlob(record: MediaBlobRecord): Promise<void> {
  await putOne(STORES.mediaBlobs, record);
}

export async function getMediaBlob(id: string): Promise<MediaBlobRecord | undefined> {
  return getOne<MediaBlobRecord>(STORES.mediaBlobs, id);
}

export async function getAllMediaBlobs(): Promise<MediaBlobRecord[]> {
  return getAll<MediaBlobRecord>(STORES.mediaBlobs);
}

export async function saveAssociations(associations: MediaFolderAssociation[]): Promise<void> {
  await replaceStore(STORES.associations, associations);
}

export async function saveQueue(queue: PublishingQueueItem[]): Promise<void> {
  await replaceStore(STORES.queue, queue);
}

export async function saveHistoryRecord(record: PublicationHistory): Promise<void> {
  await putOne(STORES.history, record);
}

export async function saveAllHistory(history: PublicationHistory[]): Promise<void> {
  await replaceStore(STORES.history, history);
}

export async function saveCampaign(campaign: Campaign): Promise<void> {
  await putOne(STORES.campaigns, campaign);
}

export async function deleteCampaignRecord(campaignId: string): Promise<void> {
  await deleteOne(STORES.campaigns, campaignId);
}

export async function calculateStorageUsageBytes(): Promise<{
  totalBytes: number;
  blobBytes: number;
  thumbnailBytes: number;
  itemCount: number;
}> {
  const blobs = await getAll<MediaBlobRecord>(STORES.mediaBlobs);
  let blobBytes = 0;
  let thumbnailBytes = 0;
  for (const record of blobs) {
    blobBytes += record.blob?.size ?? 0;
    thumbnailBytes += record.thumbnailDataUrl?.length ?? 0;
  }
  return {
    totalBytes: blobBytes + thumbnailBytes,
    blobBytes,
    thumbnailBytes,
    itemCount: blobs.length,
  };
}

export async function clearAllBusinessData(): Promise<AppSnapshot> {
  await Promise.all([
    replaceStore(STORES.userProfile, [createDefaultUserProfile()]),
    replaceStore(STORES.folders, createDefaultFolders()),
    replaceStore(STORES.mediaItems, []),
    replaceStore(STORES.mediaBlobs, []),
    replaceStore(STORES.associations, []),
    replaceStore(STORES.schedule, [createDefaultSchedule()]),
    replaceStore(STORES.queue, []),
    replaceStore(STORES.history, []),
    replaceStore(STORES.campaigns, []),
  ]);
  return loadAppSnapshot();
}

export async function exportMetadataBackup(): Promise<string> {
  const snapshot = await loadAppSnapshot();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      snapshot,
    },
    null,
    2,
  );
}

export async function importMetadataBackup(jsonString: string): Promise<AppSnapshot> {
  const parsed = JSON.parse(jsonString) as { snapshot?: AppSnapshot };
  const s = parsed.snapshot;
  if (!s || !s.userProfile || !s.schedule) {
    throw new Error('Invalid StatusPilot backup file.');
  }
  await Promise.all([
    replaceStore(STORES.userProfile, [s.userProfile]),
    replaceStore(STORES.folders, s.folders ?? []),
    replaceStore(STORES.mediaItems, s.mediaItems ?? []),
    replaceStore(STORES.associations, s.associations ?? []),
    replaceStore(STORES.schedule, [s.schedule]),
    replaceStore(STORES.queue, s.queue ?? []),
    replaceStore(STORES.history, s.history ?? []),
    replaceStore(STORES.campaigns, s.campaigns ?? []),
  ]);
  return loadAppSnapshot();
}

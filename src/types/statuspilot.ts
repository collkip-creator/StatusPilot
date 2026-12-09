export type NavSection =
  | 'dashboard'
  | 'library'
  | 'queue'
  | 'schedule'
  | 'reports'
  | 'settings';

export type WhatsAppAppPreference = 'messenger' | 'business';

export type AvailabilityStatus =
  | 'available'
  | 'low_stock'
  | 'out_of_stock'
  | 'discontinued';

export type ProductPriority = 'normal' | 'high' | 'urgent';

export type QueueStatus =
  | 'waiting'
  | 'scheduled'
  | 'ready'
  | 'opened_in_whatsapp'
  | 'confirmed_published'
  | 'skipped'
  | 'failed_to_launch'
  | 'expired'
  | 'cancelled';

export type DistributionMode = 'auto' | 'equal' | 'custom';

export interface NotificationPreferences {
  enabled: boolean;
  scheduleStarting: boolean;
  nextItemReady: boolean;
  remainingDailyReminder: boolean;
  emptyFolderAlert: boolean;
  campaignStarting: boolean;
  dailyTargetReached: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  businessName: string;
  businessCategory: string;
  whatsappPreference: WhatsAppAppPreference;
  excludeOutOfStock: boolean;
  allowCooldownReuseFallback: boolean;
  prioritizeNewArrivals: boolean;
  notificationPrefs: NotificationPreferences;
  onboardingComplete: boolean;
  createdAt: number;
}

export interface Folder {
  id: string;
  name: string;
  parentFolderId: string | null;
  priority: number;
  dailyAllocation: number;
  isActive: boolean;
  alwaysEligible: boolean;
  createdAt: number;
}

export interface MediaItem {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  mediaType: 'image' | 'video';
  name: string;
  description: string;
  price: string;
  caption: string;
  tags: string[];
  priority: ProductPriority;
  temporaryPriorityUntil: number | null;
  availabilityStatus: AvailabilityStatus;
  lastPublishedAt: number | null;
  publicationCount: number;
  cooldownDays: number;
  isSample?: boolean;
  missingFile?: boolean;
  createdAt: number;
}

export interface MediaBlobRecord {
  id: string; // matches MediaItem.id
  blob: Blob;
  thumbnailDataUrl: string;
}

export interface MediaFolderAssociation {
  id: string;
  mediaItemId: string;
  folderId: string;
}

export interface PublishingSchedule {
  id: string;
  dailyLimit: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  minimumIntervalMinutes: number;
  distributionMode: DistributionMode;
  customTimes: string[]; // HH:mm[]
  publishingDays: number[]; // 0 (Sun) to 6 (Sat)
  weekendPublishing: boolean;
  isActive: boolean;
  pausedUntil: number | null;
  stoppedDate: string | null; // YYYY-MM-DD
  defaultCooldownDays: number;
  priorityCooldownDays: number;
  simulatedDateOffsetDays: number;
}

export interface PublishingQueueItem {
  id: string;
  mediaItemId: string;
  folderId: string;
  campaignId: string | null;
  scheduledAt: number;
  scheduledDateKey: string; // YYYY-MM-DD
  status: QueueStatus;
  priorityScore: number;
  sequenceNumber: number;
  reason: string;
}

export interface PublicationHistory {
  id: string;
  mediaItemId: string;
  folderId: string;
  campaignId: string | null;
  scheduledAt: number;
  openedAt: number | null;
  publishedAt: number | null;
  estimatedExpiryAt: number | null;
  publicationStatus: QueueStatus;
  userConfirmed: boolean;
  notes?: string;
}

export interface Campaign {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  folderIds: string[];
  mediaIds: string[];
  priority: number;
  dailyAllocation: number;
  promotionalCaption: string;
  isActive: boolean;
  createdAt: number;
}

export interface QueueGenerationResult {
  items: PublishingQueueItem[];
  warnings: string[];
  shortfallCount: number;
  redistributedSlots: number;
}

export interface AIAnalysisSuggestion {
  suggestedFolder: string;
  productName: string;
  description: string;
  suggestedCaption: string;
  tags: string[];
}

export interface AICampaignSuggestion {
  campaignName: string;
  promotionalCaption: string;
  rationale: string;
  recommendedProductIds: string[];
}

export interface AppSnapshot {
  userProfile: UserProfile;
  folders: Folder[];
  mediaItems: MediaItem[];
  associations: MediaFolderAssociation[];
  schedule: PublishingSchedule;
  queue: PublishingQueueItem[];
  history: PublicationHistory[];
  campaigns: Campaign[];
}

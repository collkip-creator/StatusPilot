import { getMediaBlob } from '../db/database';
import {
  MediaItem,
  NotificationPreferences,
  PublishingQueueItem,
  WhatsAppAppPreference,
} from '../types/statuspilot';
import { buildStatusCaption } from './media';

interface NativeDirectLaunchPlugin {
  checkStatus: () => Promise<{
    permissionGranted: boolean;
    exactAlarmsAllowed: boolean;
  }>;
  requestNotifPermission: () => Promise<{ granted: boolean }>;
  scheduleDirectNotifications: (options: {
    items: Array<{
      queueItemId: string;
      base64Data: string;
      fileName: string;
      mimeType: string;
      mediaName: string;
      caption: string;
      scheduledAt: number;
    }>;
    preference: WhatsAppAppPreference;
  }) => Promise<{ scheduledCount: number }>;
  showImmediateDirectNotification: (options: {
    queueItemId: string;
    base64Data: string;
    fileName: string;
    mimeType: string;
    mediaName: string;
    caption: string;
    preference: WhatsAppAppPreference;
  }) => Promise<{ posted: boolean; notifId: number }>;
  cancelAllDirectNotifications: () => Promise<{ cancelled: boolean }>;
  consumePendingLaunches: () => Promise<{ queueItemIds: string[] }>;
}

export interface DirectLaunchNotificationStatus {
  isNativeAndroid: boolean;
  permissionGranted: boolean;
  browserPermission: NotificationPermission | 'unsupported';
  exactAlarmsAllowed: boolean;
}

function getNativeDirectLaunchPlugin(): NativeDirectLaunchPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { DirectLaunchNotifications?: NativeDirectLaunchPlugin };
      };
    }
  ).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.DirectLaunchNotifications) {
    return cap.Plugins.DirectLaunchNotifications;
  }
  return null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode media blob.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Blob read failure.'));
    reader.readAsDataURL(blob);
  });
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  const nativePlugin = getNativeDirectLaunchPlugin();
  if (nativePlugin) {
    try {
      const res = await nativePlugin.requestNotifPermission();
      return res.granted ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function getDirectLaunchNotificationStatus(): Promise<DirectLaunchNotificationStatus> {
  const nativePlugin = getNativeDirectLaunchPlugin();
  const browserPermission: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';

  if (nativePlugin) {
    try {
      const s = await nativePlugin.checkStatus();
      return {
        isNativeAndroid: true,
        permissionGranted: s.permissionGranted,
        browserPermission,
        exactAlarmsAllowed: s.exactAlarmsAllowed,
      };
    } catch {
      return {
        isNativeAndroid: true,
        permissionGranted: false,
        browserPermission,
        exactAlarmsAllowed: false,
      };
    }
  }

  return {
    isNativeAndroid: false,
    permissionGranted: browserPermission === 'granted',
    browserPermission,
    exactAlarmsAllowed: false,
  };
}

export async function syncDirectLaunchNotifications(params: {
  queue: PublishingQueueItem[];
  mediaItems: MediaItem[];
  preference: WhatsAppAppPreference;
  prefs: NotificationPreferences;
}): Promise<{ mode: 'native_android' | 'web'; scheduledCount: number }> {
  const { queue, mediaItems, preference, prefs } = params;
  const nativePlugin = getNativeDirectLaunchPlugin();

  if (!prefs.enabled || !prefs.nextItemReady) {
    if (nativePlugin) {
      try {
        await nativePlugin.cancelAllDirectNotifications();
      } catch {
        // Non-fatal
      }
    }
    return { mode: nativePlugin ? 'native_android' : 'web', scheduledCount: 0 };
  }

  const upcoming = queue
    .filter(
      (q) =>
        q.status === 'ready' ||
        q.status === 'scheduled' ||
        q.status === 'waiting',
    )
    .sort((a, b) => a.scheduledAt - b.scheduledAt)
    .slice(0, 12);

  if (!nativePlugin) {
    return { mode: 'web', scheduledCount: upcoming.length };
  }

  const mediaById = new Map(mediaItems.map((m) => [m.id, m]));
  const stagedItems: Array<{
    queueItemId: string;
    base64Data: string;
    fileName: string;
    mimeType: string;
    mediaName: string;
    caption: string;
    scheduledAt: number;
  }> = [];

  for (const q of upcoming) {
    const media = mediaById.get(q.mediaItemId);
    if (!media) continue;
    const rec = await getMediaBlob(media.id);
    if (!rec?.blob) continue;

    // Skip staging excessively large videos over 18 MB to keep Intent/cache lean
    if (rec.blob.size > 18 * 1024 * 1024) continue;

    try {
      const base64Data = await blobToBase64(rec.blob);
      stagedItems.push({
        queueItemId: q.id,
        base64Data,
        fileName: media.fileName || `${media.id}.jpg`,
        mimeType: media.mimeType || 'image/jpeg',
        mediaName: media.name,
        caption: buildStatusCaption(media),
        scheduledAt: q.scheduledAt,
      });
    } catch {
      // Skip unreadable blob
    }
  }

  try {
    const res = await nativePlugin.scheduleDirectNotifications({
      items: stagedItems,
      preference,
    });
    return { mode: 'native_android', scheduledCount: res.scheduledCount };
  } catch {
    return { mode: 'native_android', scheduledCount: 0 };
  }
}

export async function sendDirectLaunchNotificationNow(params: {
  queueItem: PublishingQueueItem;
  mediaItem: MediaItem;
  blob: Blob | null;
  preference: WhatsAppAppPreference;
}): Promise<{ ok: boolean; message: string }> {
  const { queueItem, mediaItem, blob, preference } = params;
  const nativePlugin = getNativeDirectLaunchPlugin();
  const caption = buildStatusCaption(mediaItem);

  if (nativePlugin) {
    if (!blob) {
      return { ok: false, message: 'Media file missing for direct-launch notification.' };
    }
    try {
      const status = await nativePlugin.checkStatus();
      if (!status.permissionGranted) {
        const perm = await nativePlugin.requestNotifPermission();
        if (!perm.granted) {
          return {
            ok: false,
            message: 'Android notification permission denied. Enable notifications in app settings.',
          };
        }
      }
      const base64Data = await blobToBase64(blob);
      await nativePlugin.showImmediateDirectNotification({
        queueItemId: queueItem.id,
        base64Data,
        fileName: mediaItem.fileName || `${mediaItem.id}.jpg`,
        mimeType: mediaItem.mimeType || 'image/jpeg',
        mediaName: mediaItem.name,
        caption,
        preference,
      });
      return {
        ok: true,
        message: `Posted Android quick-launch alert for "${mediaItem.name}". Tap "Post Next Status" from your notification shade to launch WhatsApp directly.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Unable to post Android direct-launch notification.',
      };
    }
  }

  // Web / PWA Notification path
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      message: 'Notifications are not supported in this browser environment.',
    };
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      perm = 'denied';
    }
  }

  if (perm !== 'granted') {
    return {
      ok: false,
      message:
        'Browser notifications are blocked or awaiting permission. Enable notifications in browser/site settings (Android APK notifications work natively).',
    };
  }

  try {
    const notif = new Notification(`Ready to Post: ${mediaItem.name}`, {
      body: 'Tap this notification to jump straight to WhatsApp publish confirmation.',
      tag: `statuspilot-direct-${queueItem.id}`,
    });
    notif.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('statuspilot:direct-launch', {
          detail: { queueItemId: queueItem.id },
        }),
      );
      notif.close();
    };
    return {
      ok: true,
      message: `Sent quick-launch notification for "${mediaItem.name}". Clicking it focuses StatusPilot and triggers sharing.`,
    };
  } catch {
    return {
      ok: false,
      message:
        'Direct Notification constructor was blocked in this iframe context; install the PWA or Android APK for system shade notifications.',
    };
  }
}

export async function consumePendingAndroidLaunches(): Promise<string[]> {
  const nativePlugin = getNativeDirectLaunchPlugin();
  if (!nativePlugin) return [];
  try {
    const res = await nativePlugin.consumePendingLaunches();
    return Array.isArray(res.queueItemIds) ? res.queueItemIds : [];
  } catch {
    return [];
  }
}

export function triggerStatusPilotNotification(
  title: string,
  body: string,
  prefs: NotificationPreferences,
  category: keyof Omit<NotificationPreferences, 'enabled'>,
  onClickQueueItemId?: string,
): void {
  if (!prefs.enabled || !prefs[category]) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const n = new Notification(title, {
      body,
      tag: `statuspilot-${category}`,
    });
    if (onClickQueueItemId) {
      n.onclick = () => {
        window.focus();
        window.dispatchEvent(
          new CustomEvent('statuspilot:direct-launch', {
            detail: { queueItemId: onClickQueueItemId },
          }),
        );
        n.close();
      };
    }
  } catch {
    // Ignore environments blocking direct Notification constructor
  }
}

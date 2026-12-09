import { MediaItem, WhatsAppAppPreference } from '../types/statuspilot';
import { buildStatusCaption } from './media';

export interface ShareAttemptResult {
  launched: boolean;
  method:
    | 'native_android_intent'
    | 'web_share_files'
    | 'whatsapp_deep_link'
    | 'guided_fallback'
    | 'failed';
  packageUsed?: string;
  message: string;
}

export interface WhatsAppEnvironmentStatus {
  runtime: 'android_apk' | 'mobile_web' | 'desktop_web';
  nativePluginAvailable: boolean;
  messengerInstalled: boolean | null;
  businessInstalled: boolean | null;
  webShareFilesSupported: boolean;
  clipboardSupported: boolean;
}

interface NativeWhatsAppPlugin {
  checkInstalledApps: () => Promise<{
    messengerInstalled: boolean;
    businessInstalled: boolean;
  }>;
  shareMedia: (options: {
    base64Data: string;
    fileName: string;
    mimeType: string;
    caption: string;
    preference: WhatsAppAppPreference;
  }) => Promise<{ launched: boolean; packageUsed: string }>;
  shareMultipleMedia: (options: {
    files: Array<{ base64Data: string; fileName: string; mimeType: string }>;
    caption: string;
    preference: WhatsAppAppPreference;
  }) => Promise<{ launched: boolean; packageUsed: string }>;
}

function getNativeWhatsAppPlugin(): NativeWhatsAppPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { WhatsAppShare?: NativeWhatsAppPlugin };
      };
    }
  ).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.WhatsAppShare) {
    return cap.Plugins.WhatsAppShare;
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
        reject(new Error('Failed to encode media file.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error.'));
    reader.readAsDataURL(blob);
  });
}

export function canShareFilesNatively(file: File): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function detectWhatsAppCapabilities(): Promise<WhatsAppEnvironmentStatus> {
  const nativePlugin = getNativeWhatsAppPlugin();
  const isMobileUA =
    typeof navigator !== 'undefined' &&
    /android|iphone|ipad|ipod/i.test(navigator.userAgent);

  let webShareFilesSupported = false;
  if (typeof File !== 'undefined') {
    try {
      const dummy = new File(['x'], 'test.jpg', { type: 'image/jpeg' });
      webShareFilesSupported = canShareFilesNatively(dummy);
    } catch {
      webShareFilesSupported = false;
    }
  }

  const clipboardSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.writeText);

  if (nativePlugin) {
    try {
      const status = await nativePlugin.checkInstalledApps();
      return {
        runtime: 'android_apk',
        nativePluginAvailable: true,
        messengerInstalled: status.messengerInstalled,
        businessInstalled: status.businessInstalled,
        webShareFilesSupported,
        clipboardSupported,
      };
    } catch {
      return {
        runtime: 'android_apk',
        nativePluginAvailable: true,
        messengerInstalled: null,
        businessInstalled: null,
        webShareFilesSupported,
        clipboardSupported,
      };
    }
  }

  return {
    runtime: isMobileUA ? 'mobile_web' : 'desktop_web',
    nativePluginAvailable: false,
    messengerInstalled: null,
    businessInstalled: null,
    webShareFilesSupported,
    clipboardSupported,
  };
}

export async function shareToWhatsAppWorkflow(params: {
  item: MediaItem;
  blob: Blob | null;
  captionOverride?: string;
  preference: WhatsAppAppPreference;
}): Promise<ShareAttemptResult> {
  const { item, blob, captionOverride, preference } = params;
  const caption = captionOverride || buildStatusCaption(item);
  const ext = item.mimeType.split('/')[1] || (item.mediaType === 'video' ? 'mp4' : 'jpg');
  const safeName = item.fileName || `${item.name.replace(/[^a-z0-9]/gi, '_')}.${ext}`;
  const mimeType = item.mimeType || (item.mediaType === 'video' ? 'video/mp4' : 'image/jpeg');

  // Proactively copy caption so it's always ready to paste if stripped
  if (typeof navigator !== 'undefined' && navigator.clipboard && caption) {
    try {
      await navigator.clipboard.writeText(caption);
    } catch {
      // Non-fatal
    }
  }

  // 1. Native Android APK Path (Capacitor WhatsAppSharePlugin -> Intent.ACTION_SEND)
  const nativePlugin = getNativeWhatsAppPlugin();
  if (nativePlugin && blob) {
    try {
      const base64Data = await blobToBase64(blob);
      const res = await nativePlugin.shareMedia({
        base64Data,
        fileName: safeName,
        mimeType,
        caption,
        preference,
      });
      const pkgLabel =
        res.packageUsed === 'com.whatsapp.w4b'
          ? 'WhatsApp Business'
          : res.packageUsed === 'com.whatsapp'
            ? 'WhatsApp Messenger'
            : 'Android Share Chooser';
      return {
        launched: true,
        method: 'native_android_intent',
        packageUsed: res.packageUsed,
        message: `Opened ${pkgLabel} with media and caption via Android ACTION_SEND. Post to My Status, then return here and tap Confirm Published.`,
      };
    } catch (err) {
      return {
        launched: false,
        method: 'failed',
        message:
          err instanceof Error
            ? err.message
            : 'Native Android WhatsApp launch failed.',
      };
    }
  }

  // 2. Live Mobile / Browser Web Share Level 2 Path (shares actual File + caption)
  if (blob) {
    const file = new File([blob], safeName, { type: mimeType });
    if (canShareFilesNatively(file)) {
      try {
        await navigator.share({
          files: [file],
          title: item.name,
          text: caption,
        });
        return {
          launched: true,
          method: 'web_share_files',
          message:
            'Device share sheet opened with media and caption. Choose WhatsApp Status, publish it, then confirm below.',
        };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return {
            launched: false,
            method: 'failed',
            message: 'Share sheet was cancelled before opening WhatsApp.',
          };
        }
      }
    }
  }

  // 3. Desktop / Unsupported WebView Guided Live Fallback:
  // Download the media file so the user can attach it immediately, copy caption, and open WhatsApp.
  if (blob) {
    downloadBlobForManualShare(blob, safeName);
  }

  return {
    launched: true,
    method: 'guided_fallback',
    message:
      'Caption copied and media downloaded. Open WhatsApp (App or Web), select My Status, attach the downloaded file, paste caption, and tap Confirm Published.',
  };
}

export async function shareMultipleToWhatsAppWorkflow(params: {
  entries: Array<{ item: MediaItem; blob: Blob }>;
  caption: string;
  preference: WhatsAppAppPreference;
}): Promise<ShareAttemptResult> {
  const { entries, caption, preference } = params;
  if (entries.length === 0) {
    return {
      launched: false,
      method: 'failed',
      message: 'No media items selected.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard && caption) {
    try {
      await navigator.clipboard.writeText(caption);
    } catch {
      // ignore
    }
  }

  const nativePlugin = getNativeWhatsAppPlugin();
  if (nativePlugin) {
    try {
      const encoded = await Promise.all(
        entries.map(async ({ item, blob }) => ({
          base64Data: await blobToBase64(blob),
          fileName: item.fileName || `${item.id}.jpg`,
          mimeType: item.mimeType || 'image/jpeg',
        })),
      );
      const res = await nativePlugin.shareMultipleMedia({
        files: encoded,
        caption,
        preference,
      });
      return {
        launched: true,
        method: 'native_android_intent',
        packageUsed: res.packageUsed,
        message: `Opened WhatsApp (${entries.length} media files) via Android ACTION_SEND_MULTIPLE. Confirm each published item upon return.`,
      };
    } catch (err) {
      return {
        launched: false,
        method: 'failed',
        message: err instanceof Error ? err.message : 'Batch native share failed.',
      };
    }
  }

  const files = entries.map(
    ({ item, blob }) =>
      new File([blob], item.fileName || `${item.id}.jpg`, {
        type: item.mimeType || 'image/jpeg',
      }),
  );

  if (
    typeof navigator !== 'undefined' &&
    navigator.share &&
    navigator.canShare &&
    navigator.canShare({ files })
  ) {
    try {
      await navigator.share({ files, text: caption });
      return {
        launched: true,
        method: 'web_share_files',
        message: `Share sheet opened with ${files.length} files.`,
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return {
          launched: false,
          method: 'failed',
          message: 'Multi-file share cancelled.',
        };
      }
    }
  }

  for (const { item, blob } of entries) {
    downloadBlobForManualShare(blob, item.fileName || `${item.id}.jpg`);
  }

  return {
    launched: true,
    method: 'guided_fallback',
    message: `Downloaded ${entries.length} files and copied caption. Attach them to WhatsApp Status and confirm below.`,
  };
}

export function downloadBlobForManualShare(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

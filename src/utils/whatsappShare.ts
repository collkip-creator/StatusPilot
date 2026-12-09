import { MediaItem, WhatsAppAppPreference } from '../types/statuspilot';
import { buildStatusCaption } from './media';

export interface ShareAttemptResult {
  launched: boolean;
  method: 'web_share_files' | 'whatsapp_link_text' | 'guided_fallback' | 'failed';
  message: string;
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

export async function shareToWhatsAppWorkflow(params: {
  item: MediaItem;
  blob: Blob | null;
  captionOverride?: string;
  preference: WhatsAppAppPreference;
}): Promise<ShareAttemptResult> {
  const { item, blob, captionOverride } = params;
  const caption = captionOverride || buildStatusCaption(item);

  // Copy caption to clipboard proactively so user can paste cleanly if WhatsApp strips text on media share
  if (typeof navigator !== 'undefined' && navigator.clipboard && caption) {
    try {
      await navigator.clipboard.writeText(caption);
    } catch {
      // Clipboard write may fail without focus; non-fatal
    }
  }

  if (blob) {
    const ext = item.mimeType.split('/')[1] || (item.mediaType === 'video' ? 'mp4' : 'jpg');
    const safeName = item.fileName || `${item.name.replace(/[^a-z0-9]/gi, '_')}.${ext}`;
    const file = new File([blob], safeName, { type: item.mimeType || 'image/jpeg' });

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
            'System share sheet opened with media and caption. Choose WhatsApp Status, post it, then return to confirm publication.',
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

  // Fallback: WhatsApp does not expose a direct web Status composer API.
  // Download media + copy caption + provide guided launch / wa.me link.
  return {
    launched: true,
    method: 'guided_fallback',
    message:
      'Caption copied to clipboard. On desktop/browsers without native file share, download the media file and upload it to WhatsApp Status, then confirm below.',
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

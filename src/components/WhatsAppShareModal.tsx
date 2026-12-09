import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share2,
  SkipForward,
  Smartphone,
  X,
} from 'lucide-react';
import { getMediaBlob } from '../db/database';
import {
  Folder,
  MediaItem,
  PublishingQueueItem,
  QueueStatus,
  WhatsAppAppPreference,
} from '../types/statuspilot';
import { buildStatusCaption } from '../utils/media';
import {
  detectWhatsAppCapabilities,
  downloadBlobForManualShare,
  shareToWhatsAppWorkflow,
  WhatsAppEnvironmentStatus,
} from '../utils/whatsappShare';

interface WhatsAppShareModalProps {
  queueItem: PublishingQueueItem | null;
  mediaItem: MediaItem | null;
  folder: Folder | null;
  thumbnail: string | undefined;
  whatsappPreference: WhatsAppAppPreference;
  onClose: () => void;
  onUpdateStatus: (queueItemId: string, status: QueueStatus, notes?: string) => Promise<void>;
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  queueItem,
  mediaItem,
  folder,
  thumbnail,
  whatsappPreference,
  onClose,
  onUpdateStatus,
}) => {
  const [caption, setCaption] = useState('');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [envStatus, setEnvStatus] = useState<WhatsAppEnvironmentStatus | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mediaItem || !queueItem) {
      setBlob(null);
      setPreviewUrl(null);
      setLaunchNotice(null);
      return;
    }

    setCaption(buildStatusCaption(mediaItem));
    setLaunchNotice(null);
    detectWhatsAppCapabilities().then(setEnvStatus).catch(() => {});

    let revokedUrl: string | null = null;
    getMediaBlob(mediaItem.id).then((rec) => {
      if (rec?.blob) {
        setBlob(rec.blob);
        revokedUrl = URL.createObjectURL(rec.blob);
        setPreviewUrl(revokedUrl);
      } else {
        setBlob(null);
        setPreviewUrl(thumbnail ?? null);
      }
    });

    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [mediaItem, queueItem, thumbnail]);

  if (!queueItem || !mediaItem) return null;

  const isOpened = queueItem.status === 'opened_in_whatsapp';
  const appLabel =
    whatsappPreference === 'business' ? 'WhatsApp Business' : 'WhatsApp Messenger';

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleLaunchShare = async () => {
    setBusy(true);
    try {
      const result = await shareToWhatsAppWorkflow({
        item: mediaItem,
        blob,
        captionOverride: caption,
        preference: whatsappPreference,
      });

      setLaunchNotice(result.message);
      if (result.launched) {
        // Strictly record as 'opened_in_whatsapp', NEVER 'confirmed_published'
        await onUpdateStatus(queueItem.id, 'opened_in_whatsapp');
      } else {
        await onUpdateStatus(queueItem.id, 'failed_to_launch', result.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenAppDeepLink = async () => {
    if (blob) {
      downloadBlobForManualShare(blob, mediaItem.fileName);
    }
    await handleCopyCaption();
    await onUpdateStatus(queueItem.id, 'opened_in_whatsapp');
    window.location.href = `whatsapp://send?text=${encodeURIComponent(caption)}`;
  };

  const handleDownloadFile = () => {
    if (!blob) return;
    downloadBlobForManualShare(blob, mediaItem.fileName);
    setLaunchNotice(
      `Saved "${mediaItem.fileName}". Upload it to ${appLabel} Status, then click "Confirm Published" below.`,
    );
  };

  const handleConfirmPublished = async () => {
    setBusy(true);
    try {
      await onUpdateStatus(queueItem.id, 'confirmed_published');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    setBusy(true);
    try {
      await onUpdateStatus(queueItem.id, 'skipped', 'Skipped during publishing step');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Publish to {appLabel}
            </h2>
            <div className="text-xs text-slate-500 mt-0.5">
              {folder?.name ?? 'Library'} · Slot #{queueItem.sequenceNumber}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close share dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Live Environment Detection Banner */}
          {envStatus && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-teal-700 shrink-0" />
                {envStatus.runtime === 'android_apk' ? (
                  <span>
                    Native Android Share Ready
                    {envStatus.businessInstalled ? ' · WA Business detected' : ''}
                    {envStatus.messengerInstalled ? ' · WA Messenger detected' : ''}
                  </span>
                ) : envStatus.webShareFilesSupported ? (
                  <span>Live Mobile Share Sheet Ready (Media + Caption)</span>
                ) : (
                  <span>Desktop Guided Mode (Auto-Download + Caption Copy + WhatsApp Link)</span>
                )}
              </span>
            </div>
          )}

          {/* Media Preview */}
          <div className="flex items-start gap-4">
            <div className="w-24 h-24 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
              {previewUrl ? (
                mediaItem.mediaType === 'video' ? (
                  <video src={previewUrl} className="w-full h-full object-cover" muted controls />
                ) : (
                  <img
                    src={previewUrl}
                    alt={mediaItem.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                )
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                  No Preview
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900">{mediaItem.name}</div>
              {mediaItem.price && (
                <div className="font-mono text-sm font-semibold text-teal-700 mt-0.5">
                  {mediaItem.price}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-1">
                Status:{' '}
                <strong className="text-slate-800">
                  {isOpened ? 'Opened in WhatsApp (Awaiting confirmation)' : 'Prepared & Ready'}
                </strong>
              </div>
            </div>
          </div>

          {/* Caption Editor */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                WhatsApp Status Caption (auto-copied on launch)
              </label>
              <button
                type="button"
                onClick={handleCopyCaption}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {/* Step 1: Launch WhatsApp Share */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">
              Step 1 — Open Media in {appLabel}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleLaunchShare}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-sm font-medium flex items-center justify-center gap-2 min-h-[44px]"
              >
                <Share2 className="w-4 h-4" />
                <span>Share to {appLabel}</span>
              </button>

              {blob && (
                <button
                  type="button"
                  onClick={handleDownloadFile}
                  className="py-2.5 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 min-h-[44px]"
                >
                  <Download className="w-4 h-4" />
                  <span>Save File</span>
                </button>
              )}
            </div>

            {envStatus?.runtime !== 'android_apk' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleOpenAppDeepLink}
                  className="flex-1 py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open WhatsApp App</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(caption)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onUpdateStatus(queueItem.id, 'opened_in_whatsapp')}
                  className="flex-1 py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open WhatsApp Web</span>
                </a>
              </div>
            )}
          </div>

          {launchNotice && (
            <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>{launchNotice}</span>
            </div>
          )}

          {/* Step 2: Explicit User Confirmation */}
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">
              Step 2 — Confirm Status Publication
            </div>
            <p className="text-xs text-slate-500">
              WhatsApp does not report Status confirmations back to third-party apps. Confirm only after tapping Send inside WhatsApp.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmPublished}
                className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium flex items-center justify-center gap-2 min-h-[44px]"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm Published</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSkip}
                className="py-2.5 px-4 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                <SkipForward className="w-4 h-4" />
                <span>Skip Item</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
